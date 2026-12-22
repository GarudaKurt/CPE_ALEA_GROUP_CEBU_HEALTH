import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("migrations, authorization, receipts, applicant history and atomic corrections", async () => {
  const pg = new PGlite();
  try {
    // Minimal Supabase-owned objects for a disposable PostgreSQL test database.
    await pg.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated;`);
    for (const file of readdirSync("supabase/migrations").sort()) {
      await pg.exec(readFileSync("supabase/migrations/" + file, "utf8"));
      if (file === "20261222000300_reference_data.sql") {
        await pg.exec(`insert into public.applicants
          (id,"firstName","lastName","contactNumber",birthdate,gender,address,"barangayId")
          values ('legacy-test','Test','Resident','09000000000','1990-01-01','Other','Example address','BRG-0025')`);
      }
    }
    const existingAddress = await pg.query(`select b.name from public.applicants a
      join public.barangays b on b.id=a."barangayId" where a.id='legacy-test'`);
    assert.equal(existingAddress.rows[0].name,"Quiot Pardo");
    const admin = "11111111-1111-4111-8111-111111111111";
    const city = "22222222-2222-4222-8222-222222222222";
    const health = "33333333-3333-4333-8333-333333333333";
    for (const [id,role] of [[admin,"City Health Worker"],[city,"Cebu City Worker"],[health,"City Health Worker"]])
      await pg.query("insert into auth.users values($1,$2,now(),$3)", [id,id+"@example.com",JSON.stringify({ fullName:"Test Worker", role, is_admin:true,status:"Active" })]);
    async function login(id) {
      await pg.exec("reset role; set role authenticated");
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    }
    async function snapshot() {
      return (await pg.query("select public.workspace_snapshot() as db")).rows[0].db;
    }
    async function command(c, revision) {
      const expected = revision ?? (await snapshot()).revision;
      return (await pg.query("select workspace_command($1,$2) as id",[JSON.stringify(c),expected])).rows[0].id;
    }
    await pg.exec("set role anon");
    await assert.rejects(pg.query("select workspace_snapshot()"), /permission denied/);
    await login(health);
    assert.equal(await snapshot(),null);
    await pg.exec("reset role");
    await pg.query("update personnel set status='Active',is_admin=(auth_id=$1)",[admin]);
    await login(city);
    assert.equal((await snapshot()).permissions.health,false);
    await assert.rejects(command({kind:"stock",id:"MED-0004",delta:1,note:"Delivery"}),/Health worker/);
    await assert.rejects(pg.query("update personnel set is_admin=true"),/permission denied/);
    await login(health);
    const initial = await snapshot();
    assert.equal(initial.medicines.length,12);
    assert.equal(initial.barangays.length,80);
    assert.equal(new Set(initial.barangays.map(b=>b.id)).size,80);
    const barangays = new Map(initial.barangays.map(b=>[b.id,b.name]));
    assert.equal(barangays.get("BRG-0014"),"Hippodromo");
    assert.equal(barangays.get("BRG-0025"),"Quiot Pardo");
    assert.ok(initial.barangays.some(b=>b.name==="Sto. Niño"));
    const med="MED-0004";
    await command({kind:"receive-medicine",input:{medicineId:med,quantity:12,lowStockThreshold:4}});
    await assert.rejects(command({kind:"stock",id:med,delta:1,note:"Another receipt"}, initial.revision),/Refresh/);
    const input={firstName:"Test",middleName:"",lastName:"Recipient",contactNumber:"09000001234",birthdate:"1990-07-05",gender:"Female",barangayId:"BRG-0001",address:"Fictional street address"};
    const applicantId=await command({kind:"save-applicant",input});
    await assert.rejects(command({kind:"save-applicant",input}),/duplicate/);
    await command({kind:"save-applicant",id:applicantId,input:{...input,address:"Updated fictional address"}});
    const distributedAt=(await pg.query("select now() as t")).rows[0].t.toISOString();
    const supply={medicineId:med,applicantId,supplyNeeded:15,quantity:5,distributedAt,consumedAt:null,notes:""};
    const id=await command({kind:"save-distribution",input:supply});
    const before=await snapshot();
    await assert.rejects(command({kind:"save-distribution",id,input:{...supply,quantity:15}}),/Insufficient/);
    assert.deepEqual(await snapshot(), before);
    await assert.rejects(command({kind:"delete-medicine",id:med}),/history/);
    await command({kind:"save-distribution",id,input:{...supply,quantity:4,consumedAt:distributedAt}});
    assert.equal((await snapshot()).medicines.find(m=>m.id===med).stock,8);
    await login(city);
    assert.equal((await snapshot()).applicants.length,0);
    assert.equal((await snapshot()).distributions.length,0);
    await login(health);
    await command({kind:"delete-distribution",id});
    assert.equal((await snapshot()).medicines.find(m=>m.id===med).stock,12);
    await command({kind:"delete-medicine",id:med});
    assert.equal((await snapshot()).archivedMedicines.length,1);
    await command({kind:"receive-medicine",input:{medicineId:med,quantity:3,lowStockThreshold:5}});
    await command({kind:"stock",id:med,delta:-1,note:"Count adjustment"});
    await command({kind:"save-medicine",id:med,input:{...(await snapshot()).medicines.find(m=>m.id===med),lowStockThreshold:8}});
    await assert.rejects(command({kind:"delete-user",id:admin}),/Administrator/);
    await login(admin);
    const user={fullName:"New Test Worker",email:"preapproved@example.com",role:"Cebu City Worker",status:"Active"};
    const staffId=await command({kind:"save-user",input:user});
    await command({kind:"save-user",id:staffId,input:{...user,status:"Inactive"}});
    await command({kind:"delete-user",id:staffId});
    await command({kind:"preferences",input:{displayName:"My desk",email:"desk@example.com",defaultPageSize:"30",compactRows:true}});
    assert.equal((await snapshot()).preferences.defaultPageSize,"30");
    const person=(await snapshot()).users.find(s=>s.email===city+"@example.com");
    await command({kind:"save-user",id:person.id,input:{...person,status:"Inactive"}});
    await login(city);
    assert.equal(await snapshot(),null);
    assert.equal((await pg.query("select * from public.medicines")).rows.length,0);
  } finally { await pg.close(); }
});

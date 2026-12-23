import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("migrations, authorization, receipts, applicant history and atomic corrections", async () => {
  const pg = new PGlite();
  try {
    // Minimal Supabase-owned objects for a disposable PostgreSQL test database.
    await pg.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb, raw_app_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated;`);
    for (const file of readdirSync("supabase/migrations").sort()) {
      if (file === "20261224000200_registration_roles.sql") {
        // Reproduce a database that ran both versions of the registration workflow.
        await pg.exec(`create function cebu_private.legacy_test_signup() returns trigger
          language plpgsql as $$begin
            insert into public.personnel(auth_id,email,"fullName",role,status)
            values(new.id,new.email,new.email,'Cebu City Worker','Active') on conflict do nothing;
            return new;
          end $$;
          create trigger cebu_password_staff after insert on auth.users
            for each row execute function cebu_private.legacy_test_signup();
          insert into cebu_private.registration_permits(ticket,email,full_name,role)
            values('12345678-1234-4123-8123-123456789abc','legacy-role@example.test','Test Health Worker','City Health Worker');
          insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
            values(gen_random_uuid(),'legacy-role@example.test',now(),'{"registration_ticket":"12345678-1234-4123-8123-123456789abc"}');`);
        assert.equal((await pg.query("select role from personnel where email='legacy-role@example.test'")).rows[0].role,"Cebu City Worker");
      }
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
    async function rerunSeeds() {
      for (const file of ["20261222000300_reference_data.sql","20261222000400_complete_cebu_barangays.sql"]) {
        await pg.exec(readFileSync("supabase/migrations/" + file, "utf8"));
      }
    }
    await pg.exec("delete from public.barangays where id='BRG-0080'");
    await rerunSeeds();
    await pg.exec("update public.barangays set name='Different area' where id='BRG-0001'");
    await assert.rejects(rerunSeeds(), /already assigned/);
    await pg.exec("update public.barangays set name='Apas' where id='BRG-0001'");
    const admin = "11111111-1111-4111-8111-111111111111";
    const city = "22222222-2222-4222-8222-222222222222";
    const health = "33333333-3333-4333-8333-333333333333";
    const permitSql = "select public.registration_attempt($1,$2,$3,'Test Worker',$4) as result";
    const emailFor = id => id + "@example.com";
    const insertUser = (id,email,ticket) => pg.query("insert into auth.users values($1,$2,now(),$3)",
      [id,email,JSON.stringify({registration_ticket:ticket,role:"City Health Worker",is_admin:true})]);
    await assert.rejects(insertUser(health,emailFor(health),null),/Registration must start/);
    await pg.exec("set role anon");
    await assert.rejects(pg.query(permitSql,["0".repeat(64),true,emailFor(health),"City Health Worker"]),/permission denied/);
    await pg.exec("reset role; set role service_role");
    for (let i=0;i<6;i++) {
      const {rows} = await pg.query(permitSql,["a".repeat(64),false,emailFor(health),"City Health Worker"]);
      assert.equal(rows[0].result.status,i===5?"limited":"invalid");
    }
    await pg.exec("reset role");
    async function ticketFor(id,role,email=emailFor(id)) {
      const {rows} = await pg.query(permitSql,["b".repeat(64),true,email,role]);
      return rows[0].result.ticket;
    }
    for (const [id,role] of [[admin,"City Health Worker"],[city,"Cebu City Worker"],[health,"City Health Worker"]]) {
      const ticket = await ticketFor(id,role);
      if (id===admin) {
        await pg.query("update cebu_private.registration_permits set expires_at=now() where ticket=$1",[ticket]);
        await assert.rejects(insertUser(id,emailFor(id),ticket),/Registration must start/);
        await pg.query("update cebu_private.registration_permits set expires_at=now()+interval '1 minute' where ticket=$1",[ticket]);
      }
      await assert.rejects(insertUser(id,"different@example.com",ticket),/Registration must start/);
      await insertUser(id,emailFor(id),ticket);
      assert.equal((await pg.query("select raw_app_meta_data->>'registration_role' as role from auth.users where id=$1",[id])).rows[0].role,role);
      assert.deepEqual((await pg.query('select "fullName",role,status,is_admin from personnel where auth_id=$1',[id])).rows[0],
        {fullName:"Test Worker",role,status:"Active",is_admin:false});
      assert.ok(!("registration_ticket" in (await pg.query("select raw_user_meta_data from auth.users where id=$1",[id])).rows[0].raw_user_meta_data));
      assert.equal((await pg.query("select ticket from cebu_private.registration_permits where ticket=$1",[ticket])).rows.length,0);
    }
    const reserved = "44444444-4444-4444-8444-444444444444";
    await pg.exec(`insert into personnel(email,"fullName",role,status,is_admin)
      values('reserved@example.com','Existing Worker','City Health Worker','Inactive',true)`);
    await insertUser(reserved,"reserved@example.com",await ticketFor(reserved,"Cebu City Worker","reserved@example.com"));
    assert.deepEqual((await pg.query("select auth_id,status from personnel where email='reserved@example.com'")).rows[0],
      {auth_id:null,status:"Inactive"});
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
    assert.equal((await snapshot()).permissions.health,true);
    await pg.exec("reset role");
    await pg.query("update personnel set is_admin=true where auth_id=$1",[admin]);
    await login(city);
    assert.equal((await snapshot()).permissions.health,false);
    for (const kind of ["receive-medicine","stock","save-medicine","delete-medicine"]) {
      await assert.rejects(command({kind,id:"MED-0004"}),/Health worker/);
    }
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
    assert.ok(initial.medicines.find(m=>m.id===med).outOfStockAt);
    await assert.rejects(pg.query("update public.medicines set stock=1"),/permission denied/);
    await assert.rejects(pg.query("delete from public.inventory_activity"),/permission denied/);
    for (const quantity of [-1,0,1.5,10000001]) {
      await assert.rejects(command({kind:"receive-medicine",input:{medicineId:med,quantity,lowStockThreshold:4}}));
    }
    assert.equal((await snapshot()).revision,initial.revision);
    await command({kind:"receive-medicine",input:{medicineId:med,quantity:12,lowStockThreshold:4}});
    const received = await snapshot();
    const receipt = received.activities.at(-1);
    assert.equal(receipt.delta,12);
    assert.equal(receipt.balance-receipt.delta,0);
    assert.equal(receipt.balance,12);
    assert.equal(receipt.actorName,"Test Worker");
    assert.ok(Number.isFinite(Date.parse(receipt.occurredAt)));
    assert.equal(received.medicines.find(m=>m.id===med).outOfStockAt,null);
    for (const delta of [-13,10000000]) {
      await assert.rejects(command({kind:"stock",id:med,delta,note:"Invalid count"}),/Insufficient stock/);
    }
    assert.deepEqual(await snapshot(),received);
    await pg.exec("reset role");
    await rerunSeeds();
    await login(health);
    assert.equal((await snapshot()).medicines.find(m=>m.id===med).stock,12);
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
    await command({kind:"delete-medicine",id:med});
    const archived = await snapshot();
    assert.ok(!archived.medicines.some(m=>m.id===med));
    assert.equal(archived.archivedMedicines.find(m=>m.id===med).stock,7);
    assert.ok(archived.distributions.some(d=>d.id===id && d.medicineId===med));
    assert.ok(archived.activities.some(a=>a.id===receipt.id));
    await assert.rejects(command({kind:"save-distribution",input:supply}),/Check registration/);
    await assert.rejects(command({kind:"save-distribution",id,input:{...supply,quantity:6}}),/Check registration/);
    await command({kind:"save-distribution",id,input:{...supply,quantity:4,consumedAt:distributedAt}});
    assert.equal((await snapshot()).archivedMedicines.find(m=>m.id===med).stock,8);
    await login(city);
    const cityWorkspace = await snapshot();
    assert.equal(cityWorkspace.permissions.applicants,true);
    assert.equal(cityWorkspace.barangays.length,80);
    assert.ok(cityWorkspace.applicants.some(a=>a.id===applicantId));
    const history = person => pg.query("select * from public.applicant_medicine_history($1)",[person]);
    assert.equal((await history(applicantId)).rows[0].quantity,4);
    assert.equal((await history("other-person")).rows.length,0);
    const cityInput = {...input,firstName:"Second",contactNumber:"09000001235"};
    const second = await command({kind:"save-applicant",input:cityInput});
    await command({kind:"save-applicant",id:second,input:{...cityInput,barangayId:"BRG-0080"}});
    assert.equal((await snapshot()).applicants.find(a=>a.id===second).barangayId,"BRG-0080");
    await command({kind:"delete-applicant",id:second});
    assert.equal((await pg.query("select id from applicants where id=$1",[second])).rows.length,0);
    await assert.rejects(command({kind:"delete-distribution",id}),/Health worker/);
    await assert.rejects(command({kind:"delete-user",id:admin}),/Administrator/);
    await assert.rejects(pg.query("delete from public.applicants"),/permission denied/);
    await command({kind:"delete-applicant",id:applicantId});
    assert.ok(!(await snapshot()).applicants.some(a=>a.id===applicantId));
    assert.equal((await snapshot()).archivedApplicants.length,0);
    assert.equal((await history(applicantId)).rows.length,0);
    await assert.rejects(command({kind:"save-applicant",id:applicantId,input}),/Applicant unavailable/);
    assert.equal((await snapshot()).distributions.length,0);
    assert.equal((await snapshot()).activities.length,0);
    await login(health);
    assert.ok((await snapshot()).archivedApplicants.some(a=>a.id===applicantId));
    assert.ok((await snapshot()).distributions.some(d=>d.applicantId===applicantId));
    assert.equal((await history(applicantId)).rows.length,1);
    await assert.rejects(command({kind:"save-distribution",input:{...supply,medicineId:"MED-0005"}}),/Check registration/);
    await command({kind:"delete-distribution",id});
    assert.equal((await snapshot()).archivedMedicines.find(m=>m.id===med).stock,12);
    assert.equal((await snapshot()).archivedMedicines.length,1);
    await command({kind:"receive-medicine",input:{medicineId:med,quantity:3,lowStockThreshold:5}});
    assert.equal((await snapshot()).medicines.find(m=>m.id===med).stock,15);
    await command({kind:"stock",id:med,delta:-1,note:"Count adjustment"});
    await command({kind:"save-medicine",id:med,input:{...(await snapshot()).medicines.find(m=>m.id===med),lowStockThreshold:8}});
    await assert.rejects(command({kind:"delete-user",id:admin}),/Administrator/);
    await login(admin);
    await command({kind:"stock",id:med,delta:-14,note:"Count adjustment"});
    assert.ok((await snapshot()).medicines.find(m=>m.id===med).outOfStockAt);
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
    assert.equal((await pg.query("select * from public.applicants")).rows.length,0);
    await assert.rejects(command({kind:"delete-applicant",id:applicantId},0),/Active department access/);
    assert.equal((await pg.query("select * from public.medicines")).rows.length,0);
  } finally { await pg.close(); }
});

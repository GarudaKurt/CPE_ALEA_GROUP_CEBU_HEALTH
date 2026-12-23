import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Deliberately binds this test to the disposable CLI project and its local mail catcher.
const api = "http://127.0.0.1:15421";
const mail = "http://127.0.0.1:15424/api/v1";
const key = process.env.LOCAL_SUPABASE_PUBLIC_KEY;
if (!key) throw Error("Set LOCAL_SUPABASE_PUBLIC_KEY from the local CLI status.");
const client = createClient(api, key, { auth: { flowType:"pkce", autoRefreshToken:false, detectSessionInUrl:false } });
const email = "worker-" + randomUUID() + "@example.test";
const password = randomUUID() + "aA1!";
async function ok(promise) {
  const {data,error} = await promise;
  if(error) throw Error(error.message);
  return data;
}
async function emailCode(kind) {
  for(let attempt=0;attempt<40;attempt++) {
    const inbox = await (await fetch(mail + "/messages")).json();
    for(const message of inbox.messages.filter(m=>m.To.some(to=>to.Address===email))) {
      const content=await (await fetch(mail+"/message/"+message.ID)).json();
      const links=content.HTML.match(/https?:\/\/[^\s"<>]+/g) ?? [];
      const link=links.map(s=>new URL(s.replaceAll("&amp;","&"))).find(u=>u.pathname.endsWith("/verify") && u.searchParams.get("type")===kind);
      if(!link) continue;
      assert.ok(["localhost","127.0.0.1"].includes(link.hostname));
      const response=await fetch(link,{redirect:"manual"});
      const redirect=new URL(response.headers.get("location"));
      assert.ok(redirect.searchParams.get("code"),"Expected a PKCE recovery code");
      return redirect.searchParams.get("code");
    }
    await new Promise(r=>setTimeout(r,250));
  }
  throw Error("Local recovery email timed out");
}
const signup = createClient(api,key,{auth:{flowType:"implicit",storageKey:"local-signup",persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const registrationSecret = process.env.LOCAL_TEST_REGISTRATION_KEY;
if (!registrationSecret) throw Error("Set LOCAL_TEST_REGISTRATION_KEY for the disposable local app.");
const endpoint = (process.env.LOCAL_TEST_APP_PORT ? "http://127.0.0.1:" + Number(process.env.LOCAL_TEST_APP_PORT) : "http://127.0.0.1:3000") + "/api/register";
async function register(secretKey, role = "City Health Worker", address = email) {
  return fetch(endpoint,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({email:address,fullName:"Local Test Operator",role,password,secretKey})});
}
assert.equal((await register(randomUUID())).status,403);
assert.ok((await signup.auth.signUp({email,password})).error);
const created = await register(registrationSecret);
assert.equal(created.status,201);
assert.deepEqual(await created.json(),{created:true});
async function verifyRole(expected) {
  const {user} = await ok(client.auth.getUser());
  assert.equal(user.app_metadata.registration_role,expected);
  const profile = await ok(client.from("personnel").select("role").eq("auth_id",user.id).single());
  assert.equal(profile.role,expected);
  const {permissions} = await ok(client.rpc("workspace_snapshot"));
  assert.equal(permissions.health,expected==="City Health Worker");
  assert.equal(permissions.applicants,true);
}
const cityEmail = "city-" + randomUUID() + "@example.test";
assert.equal((await register(registrationSecret,"Cebu City Worker",cityEmail)).status,201);
for (let login=0;login<2;login++) {
  await ok(client.auth.signInWithPassword({email:cityEmail,password}));
  await verifyRole("Cebu City Worker");
  await ok(client.auth.signOut());
}
const {session} = await ok(client.auth.signInWithPassword({email,password}));
await verifyRole("City Health Worker");
assert.ok(session, "Newly registered staff can sign in immediately.");
const user=(await ok(client.auth.getUser())).user;
assert.match(user.id,/^[a-f0-9-]{36}$/);
assert.equal((await ok(client.rpc("workspace_snapshot"))).permissions.health,true);
assert.equal((await register(registrationSecret)).status,409);
await signup.auth.dispose();
assert.equal((await client.auth.signInWithPassword({email,password:randomUUID()})).error?.code,"invalid_credentials");
await ok(client.auth.signOut());
await ok(client.auth.signInWithPassword({email,password}));
await ok(client.auth.refreshSession());
await verifyRole("City Health Worker");
let db=await ok(client.rpc("workspace_snapshot"));
assert.equal(db.permissions.health,true);
assert.equal(db.medicineCatalog.length,12);
assert.equal(db.barangays.length,80);
const before=db.medicines.find(m=>m.id==="MED-0004").stock;
await ok(client.rpc("workspace_command",{command:{kind:"receive-medicine",input:{medicineId:"MED-0004",quantity:3,lowStockThreshold:4}},expected_revision:db.revision}));
db=await ok(client.rpc("workspace_snapshot"));
assert.equal(db.medicines.find(m=>m.id==="MED-0004").stock,before+3);
async function save(command) {
  const id = await ok(client.rpc("workspace_command", {command, expected_revision:db.revision}));
  db = await ok(client.rpc("workspace_snapshot"));
  return id;
}
// Use the same authenticated HTTP endpoints as the forms. Scope test writes to the local project.
const applicant = {
  firstName:"Test", middleName:"", lastName:"Recipient " + randomUUID().slice(0,8),
  contactNumber:"09" + Date.now().toString().slice(-9), birthdate:"1990-01-01",
  gender:"Female", barangayId:"BRG-0025", address:"Integration test address",
};
const applicantId = await save({kind:"save-applicant",input:applicant});
await save({kind:"save-applicant",id:applicantId,input:{...applicant,barangayId:"BRG-0080"}});
assert.equal(db.applicants.find(row=>row.id===applicantId).barangayId,"BRG-0080");
const supply = {applicantId,medicineId:"MED-0004",supplyNeeded:2,quantity:2,
  distributedAt:new Date().toISOString(),consumedAt:null,notes:"Local integration test"};
const distributionId = await save({kind:"save-distribution",input:supply});
assert.equal(db.medicines.find(m=>m.id==="MED-0004").stock,before+1);
await save({kind:"save-distribution",id:distributionId,input:{...supply,quantity:1,consumedAt:new Date().toISOString()}});
assert.ok(db.distributions.find(d=>d.id===distributionId).consumedAt);
assert.equal(db.medicines.find(m=>m.id==="MED-0004").stock,before+2);
await save({kind:"delete-distribution",id:distributionId});
assert.ok(!db.distributions.some(d=>d.id===distributionId));
assert.equal(db.medicines.find(m=>m.id==="MED-0004").stock,before+3);
await save({kind:"preferences",input:{...db.preferences,defaultPageSize:"20"}});
assert.equal(db.preferences.defaultPageSize,"20");
const denied = await client.rpc("workspace_command", {command:{kind:"delete-user",id:user.id},expected_revision:db.revision});
assert.equal(denied.error?.code,"42501");
await ok(client.auth.signOut());
await ok(client.auth.resetPasswordForEmail(email,{redirectTo:"http://localhost:3000/reset-password"}));
await ok(client.auth.exchangeCodeForSession(await emailCode("recovery")));
const replacement=randomUUID()+"aA1!";
await ok(client.auth.updateUser({password:replacement}));
await ok(client.auth.signOut());
assert.ok((await client.auth.signInWithPassword({email,password})).error);
await ok(client.auth.signInWithPassword({email,password:replacement}));
await ok(client.auth.signOut());
assert.ok((await client.rpc("workspace_snapshot")).error);
console.log("Verified Auth, stock receipts, applicant edits, distribution corrections and deletion, preferences and permission checks on local Supabase.");

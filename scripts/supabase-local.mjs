import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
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
      assert.ok(redirect.searchParams.get("code"),"Expected a PKCE confirmation code");
      return redirect.searchParams.get("code");
    }
    await new Promise(r=>setTimeout(r,250));
  }
  throw Error("Local confirmation email timed out");
}
await ok(client.auth.signUp({email,password,options:{data:{fullName:"Local Test Operator",role:"City Health Worker"}}}));
await ok(client.auth.exchangeCodeForSession(await emailCode("signup")));
assert.equal(await ok(client.rpc("workspace_snapshot")),null);
const user=(await ok(client.auth.getUser())).user;
assert.match(user.id,/^[a-f0-9-]{36}$/);
execFileSync("docker",["exec","supabase_db_cebu-health-backend","psql","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-c",
  "update public.personnel set status='Active' where auth_id='"+user.id+"'"],{stdio:"ignore"});
await ok(client.auth.signOut());
await ok(client.auth.signInWithPassword({email,password}));
await ok(client.auth.refreshSession());
let db=await ok(client.rpc("workspace_snapshot"));
assert.equal(db.permissions.health,true);
assert.equal(db.medicineCatalog.length,12);
const before=db.medicines.find(m=>m.id==="MED-0004").stock;
await ok(client.rpc("workspace_command",{command:{kind:"receive-medicine",input:{medicineId:"MED-0004",quantity:3,lowStockThreshold:4}},expected_revision:db.revision}));
db=await ok(client.rpc("workspace_snapshot"));
assert.equal(db.medicines.find(m=>m.id==="MED-0004").stock,before+3);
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
console.log("Confirmed signup, approval, login, refresh, PostgREST stock receipt, email recovery and logout on local Supabase.");

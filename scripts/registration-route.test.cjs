/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};
const { POST } = require("../app/api/register/route.ts");
const input = { email: "worker@example.test", fullName: "Test Worker", role: "City Health Worker", secretKey: "test-only", password: "local-example-password" };
function submit(body, contentType = "application/json") {
  return POST(new Request("http://localhost/api/register", {
    method: "POST", headers: { "Content-Type": contentType }, body: JSON.stringify(body),
  }));
}

test("registration validates form data before requesting a permit", async () => {
  assert.equal((await submit(input, "text/plain")).status, 415);
  assert.equal((await submit({ ...input, role: "Administrator" })).status, 400);
  assert.equal((await submit({ ...input, email: "invalid" })).status, 400);
  assert.equal((await submit({ ...input, password: "short" })).status, 400);
});

test("only authorized registrations create a confirmed account and duplicate emails keep the original account", async t => {
  process.env.REGISTRATION_SECRET_KEY = input.secretKey;
  process.env.SUPABASE_SECRET_KEY = "local-test-only";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "local-public";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:15421";
  const ticket = "10000000-0000-4000-8000-000000000001";
  let limited = false;
  let signupsDisabled = false;
  let creates = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).endsWith("/auth/v1/settings"))
      return Response.json({disable_signup:signupsDisabled, external:{email:true}, mailer_autoconfirm:false});
    if (String(url).endsWith("/auth/v1/admin/users")) {
      creates++;
      assert.equal(init.method,"POST");
      assert.deepEqual(JSON.parse(init.body), {email:input.email,password:input.password,email_confirm:true,user_metadata:{registration_ticket:ticket}});
      if (creates > 1) return Response.json({code:"email_exists",message:"Email already registered"},{
        status:422,headers:{"X-Supabase-Api-Version":"2024-01-01"},
      });
      return Response.json({id:ticket,email:input.email,email_confirmed_at:new Date().toISOString()});
    }
    assert.ok(String(url).endsWith("/rpc/registration_attempt"));
    const rpc = JSON.parse(init.body);
    assert.equal(rpc.staff_role, input.role);
    assert.equal(rpc.staff_name, input.fullName);
    assert.equal(rpc.staff_email, input.email);
    const outcome = limited ? { status: "limited", retryAfter: 120 } :
      rpc.key_valid ? { status: "authorized", ticket } : { status: "invalid" };
    return Response.json(outcome);
  });
  const wrong = await submit({ ...input, secretKey: "incorrect" });
  assert.equal(wrong.status, 403);
  assert.deepEqual(await wrong.json(), { code: "invalid_registration_key", error: "Invalid secret key. Please try again." });
  const success = await submit(input);
  assert.equal(creates, 1);
  assert.equal(success.status, 201);
  assert.deepEqual(await success.json(), { created: true });
  assert.equal((await submit(input)).status, 409);
  signupsDisabled = true;
  assert.equal((await submit(input)).status, 403);
  limited = true;
  const retry = await submit(input);
  assert.equal(creates, 2);
  assert.equal(retry.status, 429);
  assert.equal(retry.headers.get("Retry-After"), "120");
});

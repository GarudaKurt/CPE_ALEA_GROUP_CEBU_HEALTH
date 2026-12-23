import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { USER_ROLES } from "../../../types/domain";

const registration = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(8).max(4096),
  fullName: z.string().trim().min(2).max(100),
  role: z.enum(USER_ROLES),
  secretKey: z.string().max(512),
});

function digest(text: string) {
  return createHash("sha256").update(text, "utf8").digest();
}

function reply(body: object, status: number, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

// Only pass operator instructions here. Request data and upstream errors can contain secrets.
function unavailable(instruction: string) {
  console.error("[registration]", instruction);
  const error = process.env.NODE_ENV === "development"
    ? instruction
    : "Registration is temporarily unavailable. Please try again later.";
  return reply({ error }, 503);
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return reply({ error: "Submit the registration form as JSON." }, 415);
  }
  if (Number(request.headers.get("content-length")) > 8192) {
    return reply({ error: "Registration form is too large." }, 413);
  }
  const input = registration.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply({ error: "Check your registration details and use a password with at least 8 characters." }, 400);

  const secret = process.env.REGISTRATION_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const credential = process.env.SUPABASE_SECRET_KEY;
  if (!credential) return unavailable("Set SUPABASE_SECRET_KEY in the server environment for this Supabase project.");
  if (!secret) return unavailable("Set REGISTRATION_SECRET_KEY in the server environment.");
  if (!url) return unavailable("Set NEXT_PUBLIC_SUPABASE_URL to the project URL.");

  const { email, password, fullName, role, secretKey } = input.data;
  // Only trust the platform-managed address on Vercel. Other hosts share a bucket.
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : "";
  const bucket = digest(ip && isIP(ip) ? ip : "shared").toString("hex");
  try {
    const server = createClient(url, credential, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error, status } = await server.rpc("registration_attempt", {
      client_bucket: bucket, key_valid: timingSafeEqual(digest(secretKey), digest(secret)),
      staff_email: email, staff_name: fullName, staff_role: role,
    });
    if (error) {
      if (error.code === "PGRST202") return unavailable("Check the keyed registration migration on the configured Supabase project.");
      if (status === 401 || status === 403) return unavailable("Verify that SUPABASE_SECRET_KEY is a server key for the configured project and can execute registration_attempt.");
      return unavailable("Check Supabase connectivity and database logs for registration_attempt.");
    }
    if (data?.status === "limited") return reply(
      { error: "Too many registration attempts. Please try again later." }, 429,
      { "Retry-After": String(data.retryAfter) },
    );
    if (data?.status === "invalid") return reply({ code: "invalid_registration_key", error: "Invalid secret key. Please try again." }, 403);
    if (data?.status !== "authorized" || !z.uuid().safeParse(data.ticket).success) return unavailable("Verify that the deployed registration migration matches this app.");
    // Admin provisioning can create users even when the operator has paused
    // signups. Honor that setting and the email provider's enabled flag.
    const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!publicKey) return unavailable("Configure the Supabase publishable key.");
    const settings = await fetch(new URL("/auth/v1/settings", url), {
      headers: { apikey: publicKey }, cache: "no-store", redirect: "error",
    });
    if (!settings.ok) return unavailable("Unable to read Supabase Auth registration settings.");
    const auth = await settings.json();
    if (auth.disable_signup !== false || auth.external?.email !== true)
      return reply({ error: "Email registration is currently closed. Contact the department administrator." }, 403);
    // Only confirm a newly created account with a valid department permit.
    // Its name and role come from the permit consumed by the Auth insert trigger.
    const created = await server.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { registration_ticket: data.ticket },
    });
    if (created.error) {
      switch (created.error.code) {
        case "user_already_exists":
        case "email_exists":
          return reply({ error: "An account already uses this email. Sign in, or use the confirmation link if you registered earlier." }, 409);
        case "weak_password":
          return reply({ error: "Choose a stronger password and try again." }, 400);
        case "email_address_invalid":
        case "validation_failed":
          return reply({ error: "Supabase could not accept these registration details. Check your email and password." }, 400);
        default:
          return unavailable("Check the Supabase Auth logs and staff registration triggers for the failed account creation.");
      }
    }
    if (!created.data.user?.email_confirmed_at) return unavailable("Check the confirmation status of the new staff account in Supabase Auth.");
    return reply({ created: true }, 201);
  } catch {
    return unavailable("Check the Supabase URL, server credential and network connection.");
  }
}

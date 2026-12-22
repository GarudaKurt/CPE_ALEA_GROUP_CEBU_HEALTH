"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Verifying the reset link…");
  useEffect(() => {
    async function verify() {
      try {
        const { data, error } = await supabase().auth.getSession();
        if (error || !data.session) throw new Error("Open a fresh reset link in the same browser that requested it.");
        setReady(true);
        setMessage("");
      } catch (cause) { setMessage((cause as Error).message); }
    }
    void verify();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password"));
    if (password !== fields.get("confirmation")) { setMessage("The passwords must match."); return; }
    setBusy(true);
    try {
      const { error } = await supabase().auth.updateUser({ password });
      if (error) throw error;
      await supabase().auth.signOut({ scope: "local" });
      setReady(false);
      setMessage("Password updated. Sign in with your new password.");
    } catch (cause) { setMessage((cause as Error).message); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-md space-y-6 p-8">
    <h1 className="text-2xl font-semibold">Reset password</h1>
    {ready && <form className="space-y-3" onSubmit={submit}>
      <Label htmlFor="password">New password</Label>
      <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      <Label htmlFor="confirmation">Confirm password</Label>
      <Input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={8} required />
      <Button disabled={busy}>{busy ? "Updating…" : "Update password"}</Button>
    </form>}
    <p role="status">{message}</p><Link href="/login">Return to sign in</Link>
  </main>;
}

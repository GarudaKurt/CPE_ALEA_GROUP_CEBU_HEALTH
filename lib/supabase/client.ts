import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let instance: SupabaseClient | undefined;
const preference = "cebu-health-remember";

export function rememberLogin(remember: boolean) {
  localStorage.setItem(preference, remember ? "yes" : "no");
}

// Keep an unchecked login in the current tab for its entire refresh-token lifecycle.
const storage = {
  getItem(key: string) { return sessionStorage.getItem(key) ?? localStorage.getItem(key); },
  setItem(key: string, value: string) {
    const memory = localStorage.getItem(preference) === "no" ? sessionStorage : localStorage;
    (memory === localStorage ? sessionStorage : localStorage).removeItem(key);
    memory.setItem(key, value);
  },
  removeItem(key: string) { sessionStorage.removeItem(key); localStorage.removeItem(key); },
};

export function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Configure the Supabase project URL and publishable key.");
  return instance ??= createClient(url, key, { auth: { storage, flowType: "pkce" } });
}

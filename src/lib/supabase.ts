"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Supabase env vars are missing (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).");
    client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
  }
  return client;
}

/** Where every sign-in, confirmation and reset link lands: /auth/callback finishes the sign-in
 *  on this site, then goes to `next`. The URL must be in Supabase Auth's Redirect URLs list. */
export function authRedirect(next = "/projects") {
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/projects";
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safe)}`;
}

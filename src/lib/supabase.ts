"use client";
import { createClient } from "@supabase/supabase-js";
import { safeAuthPath } from "./auth-redirect";

export const cloudConfigured = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export const CLOUD_UNAVAILABLE = "Cloud services are not configured. You can still design and save locally in Studio.";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = ReturnType<typeof createClient<any, any, any>>;

// Schema is per-environment: public (prod) | nightingale_demo | nightingale_dev
const DB_SCHEMA = (process.env.NEXT_PUBLIC_DB_SCHEMA ?? "public") as string;

let client: AnyClient | null = null;
export function supabase(): AnyClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Supabase env vars are missing (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).");
    client = createClient(url, key, {
      db: { schema: DB_SCHEMA },
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    });
  }
  return client;
}

export const appEnv = (process.env.NEXT_PUBLIC_APP_ENV ?? "production") as "production" | "demo" | "development";
export const isProduction = appEnv === "production";

/** Where every sign-in, confirmation and reset link lands: /auth/callback finishes the sign-in
 *  on this site, then goes to `next`. The URL must be in Supabase Auth's Redirect URLs list. */
export function authRedirect(next = "/projects") {
  const safe = safeAuthPath(next);
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safe)}`;
}

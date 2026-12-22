// Server-only helpers. The service-role key is optional and never shipped to the browser.
// Payments run in the ng-razorpay Supabase function, not here.
import "server-only";
import { createClient } from "@supabase/supabase-js";

const schema = process.env.NEXT_PUBLIC_DB_SCHEMA ?? "public";
export function admin() {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return k && url ? createClient(url, k, { db: { schema }, auth: { persistSession: false } }) : null;
}

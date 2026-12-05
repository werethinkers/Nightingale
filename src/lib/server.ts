// Server-only helpers. The service-role key is optional and never shipped to the browser.
// Payments run in the ng-razorpay Supabase function, not here.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
export function admin(): SupabaseClient | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return k ? createClient(URL_(), k, { auth: { persistSession: false } }) : null;
}

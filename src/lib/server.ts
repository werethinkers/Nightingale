// Server-only helpers. The service-role key is optional: without it, plan upgrades are recorded
// by the webhook only when the key is configured on the server (never shipped to the browser).
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
export function admin(): SupabaseClient | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return k ? createClient(URL_(), k, { auth: { persistSession: false } }) : null;
}
/** The signed-in user behind a request (browser sends its Supabase access token). */
export async function userFrom(req: Request) {
  const tok = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!tok) return null;
  const c = createClient(URL_(), process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data } = await c.auth.getUser(tok);
  return data.user ?? null;
}
export function hmacOk(payload: string, signature: string | null, secret: string) {
  if (!signature) return false;
  const exp = createHmac("sha256", secret).update(payload).digest("hex");
  const a = Buffer.from(exp), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

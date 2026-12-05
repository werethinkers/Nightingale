// Nightingale plans (Pro / Firm) paid through Razorpay, with the same RAZORPAY_KEY_ID /
// RAZORPAY_KEY_SECRET secrets ezyourlife.com already uses. Keys never leave this function.
// Deployed to Supabase as `ng-razorpay` (verify_jwt on).
// POST {action:"order", tier, cycle}  -> creates an order and an ng_payments row
// POST {action:"verify", razorpay_order_id, razorpay_payment_id, razorpay_signature}
//   -> checks the signature, confirms the captured amount with Razorpay, then sets the plan.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Prices in rupees. Keep in step with src/lib/tiers.ts.
const PRICES: Record<string, Record<string, number>> = {
  pro: { monthly: 799, yearly: 7990 },
  firm: { monthly: 3999, yearly: 39990 },
};

const enc = new TextEncoder();
async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const keyId = Deno.env.get("RAZORPAY_KEY_ID"), keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!keyId || !keySecret) return json({ error: "Payments are not configured." }, 501);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: ud } = await db.auth.getUser(token);
    const user = ud?.user;
    if (!user) return json({ error: "Sign in first." }, 401);
    const auth = "Basic " + btoa(`${keyId}:${keySecret}`);
    const body = await req.json().catch(() => ({}));

    if (body.action === "order") {
      const inr = PRICES[body.tier]?.[body.cycle];
      if (!inr) return json({ error: "Unknown plan." }, 400);
      const r = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: auth },
        body: JSON.stringify({ amount: inr * 100, currency: "INR", receipt: `ng_${user.id.slice(0, 6)}_${Date.now()}`, notes: { app: "nightingale", user_id: user.id, tier: body.tier, cycle: body.cycle } }),
      });
      if (!r.ok) { console.error("razorpay order", r.status, await r.text()); return json({ error: `Razorpay error ${r.status}` }, 502); }
      const o = await r.json();
      const { error } = await db.from("ng_payments").insert({ user_id: user.id, tier: body.tier, cycle: body.cycle, inr_amount: inr, razorpay_order_id: o.id });
      if (error) throw new Error(error.message);
      return json({ orderId: o.id, amount: o.amount, currency: o.currency, keyId, email: user.email });
    }

    if (body.action === "verify") {
      const { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig } = body;
      if (typeof oid !== "string" || typeof pid !== "string" || typeof sig !== "string") return json({ error: "Missing parameters." }, 400);
      if (!same(await hmacHex(keySecret, `${oid}|${pid}`), sig.toLowerCase())) return json({ error: "Signature mismatch." }, 400);
      const { data: pay } = await db.from("ng_payments").select("*").eq("razorpay_order_id", oid).maybeSingle();
      if (!pay || pay.user_id !== user.id) return json({ error: "Order not found." }, 404);
      if (pay.status === "paid") return json({ ok: true, tier: pay.tier, noop: true });
      // Confirm with Razorpay: right order, right amount, captured (capture if only authorized).
      let p = await (await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(pid)}`, { headers: { Authorization: auth } })).json();
      if (p.order_id !== oid || p.amount !== pay.inr_amount * 100 || p.currency !== "INR") return json({ error: "Payment does not match the order." }, 400);
      if (p.status === "authorized") {
        const c = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(pid)}/capture`, { method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ amount: p.amount, currency: "INR" }) });
        p = c.ok ? await c.json() : await (await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(pid)}`, { headers: { Authorization: auth } })).json();
      }
      if (p.status !== "captured") return json({ error: `Payment is ${p.status}.` }, 400);
      const now = new Date();
      const { data: prof } = await db.from("ng_profiles").select("plan,plan_expires_at").eq("id", user.id).maybeSingle();
      // Renewing the same plan early adds to the time left.
      const base = prof?.plan === pay.tier && prof?.plan_expires_at && new Date(prof.plan_expires_at) > now ? new Date(prof.plan_expires_at) : now;
      const end = new Date(base.getTime() + (pay.cycle === "yearly" ? 365 : 31) * 864e5).toISOString();
      const { data: claimed } = await db.from("ng_payments").update({ status: "paid", razorpay_payment_id: pid, paid_at: now.toISOString() }).eq("id", pay.id).eq("status", "created").select("id");
      if (!claimed?.length) return json({ ok: true, tier: pay.tier, noop: true });
      await db.from("ng_profiles").upsert({ id: user.id, plan: pay.tier, plan_expires_at: end });
      await db.from("ng_subscriptions").insert({ user_id: user.id, plan: pay.tier, cycle: pay.cycle, razorpay_subscription_id: oid, status: "active", current_end: end });
      return json({ ok: true, tier: pay.tier, until: end });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("ng-razorpay", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

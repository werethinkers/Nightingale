// Adds money to a person's Arqzen wallet through Razorpay. Keys never leave this function.
// POST {action:"order", inr}  -> creates a Razorpay order
// POST {action:"check"}       -> asks Razorpay about this person's unpaid orders and adds any money that arrived.
// The browser is never believed: money is added only when Razorpay itself says the full amount was captured.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: ud } = await db.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "")), user = ud?.user;
    if (!user) return json({ error: "Sign in first." }, 401);
    const keyId = Deno.env.get("RAZORPAY_KEY_ID"), secret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!keyId || !secret) return json({ error: "Adding money isn’t switched on yet." }, 501);
    const auth = { Authorization: "Basic " + btoa(`${keyId}:${secret}`), "Content-Type": "application/json" }, api = "https://api.razorpay.com/v1", body = await req.json().catch(() => ({}));

    if (body.action === "order") {
      const inr = body.inr; if (!Number.isInteger(inr) || inr < 100 || inr > 10000) return json({ error: "Choose an amount from ₹100 to ₹10,000." }, 400);
      const r = await fetch(`${api}/orders`, { method: "POST", headers: auth, body: JSON.stringify({ amount: inr * 100, currency: "INR", receipt: `wal_${user.id.slice(0, 6)}_${Date.now()}`, notes: { app: "arqzen-wallet", user_id: user.id } }) });
      if (!r.ok) { console.error("razorpay order", r.status); return json({ error: "Razorpay couldn’t start the payment. Try again." }, 502); }
      const o = await r.json(), { error } = await db.from("ng_topups").insert({ user_id: user.id, inr_amount: inr, razorpay_order_id: o.id }); if (error) throw new Error(error.message);
      return json({ orderId: o.id, amount: o.amount, currency: o.currency, keyId, email: user.email });
    }
    if (body.action === "check") {
      const { data: waiting, error } = await db.from("ng_topups").select("inr_amount,razorpay_order_id").eq("user_id", user.id).eq("status", "created").gt("created_at", new Date(Date.now() - 7 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(10); if (error) throw new Error(error.message);
      let added = 0;
      for (const w of waiting ?? []) {
        const r = await fetch(`${api}/orders/${encodeURIComponent(w.razorpay_order_id)}/payments`, { headers: auth }); if (!r.ok) continue;
        for (let p of (await r.json()).items ?? []) {
          if (p.order_id !== w.razorpay_order_id || p.amount !== w.inr_amount * 100 || p.currency !== "INR") continue;
          if (p.status === "authorized") { const c = await fetch(`${api}/payments/${encodeURIComponent(p.id)}/capture`, { method: "POST", headers: auth, body: JSON.stringify({ amount: p.amount, currency: "INR" }) }); if (c.ok) p = await c.json(); }
          if (p.status !== "captured") continue;
          const { data: done, error: bad } = await db.rpc("ng_topup_paid", { p_order: w.razorpay_order_id, p_payment: p.id }); if (bad) throw new Error(bad.message); if (done) added += w.inr_amount; break;
        }
      }
      return json({ added });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) { console.error("ng-wallet", e); return json({ error: "Something went wrong. If you paid, your money is safe and will be added when you reopen this page." }, 500); }
});

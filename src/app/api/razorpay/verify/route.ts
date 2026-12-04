// Checkout callback: HMAC-SHA256(order_id|payment_id) must match. The webhook is the source of
// truth for the plan; this route gives the browser an immediate, verified answer.
import { z } from "zod";
import { admin, hmacOk, userFrom } from "@/lib/server";

const Body = z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string(), tier: z.enum(["pro", "firm"]), cycle: z.enum(["monthly", "yearly"]) });

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return Response.json({ error: "Payments are not configured." }, { status: 501 });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s, tier, cycle } = b.data;
  if (!hmacOk(`${o}|${p}`, s, secret)) return Response.json({ error: "Signature mismatch" }, { status: 400 });
  const user = await userFrom(req);
  const db = admin();
  if (user && db) {
    const end = new Date(Date.now() + (cycle === "yearly" ? 365 : 31) * 864e5).toISOString();
    await db.from("ng_profiles").upsert({ id: user.id, plan: tier, plan_expires_at: end });
    await db.from("ng_subscriptions").insert({ user_id: user.id, plan: tier, cycle, razorpay_subscription_id: o, status: "active", current_end: end });
  }
  return Response.json({ ok: true, tier, persisted: !!(user && db) });
}

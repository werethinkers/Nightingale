// Razorpay webhook. Verifies X-Razorpay-Signature (HMAC-SHA256 of the raw body with
// RAZORPAY_WEBHOOK_SECRET) before touching anything, then records the plan.
import { admin, hmacOk } from "@/lib/server";

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook secret not set", { status: 501 });
  const raw = await req.text();
  if (!hmacOk(raw, req.headers.get("x-razorpay-signature"), secret)) return new Response("bad signature", { status: 400 });
  const ev = JSON.parse(raw);
  const pay = ev.payload?.payment?.entity, sub = ev.payload?.subscription?.entity;
  const notes = pay?.notes ?? sub?.notes ?? {};
  const db = admin();
  if (!db || !notes.user_id || !["pro", "firm"].includes(notes.tier)) return Response.json({ ok: true, ignored: true });
  if (ev.event === "payment.captured" || ev.event === "order.paid" || ev.event === "subscription.charged") {
    const end = new Date(Date.now() + (notes.cycle === "yearly" ? 365 : 31) * 864e5).toISOString();
    await db.from("ng_profiles").upsert({ id: notes.user_id, plan: notes.tier, plan_expires_at: end });
    await db.from("ng_subscriptions").upsert({ user_id: notes.user_id, plan: notes.tier, cycle: notes.cycle ?? "monthly", razorpay_subscription_id: sub?.id ?? pay?.order_id, status: "active", extra_seats: Number(notes.extra_seats ?? 0), current_end: end }, { onConflict: "razorpay_subscription_id" });
  }
  if (ev.event === "subscription.cancelled" || ev.event === "subscription.halted") {
    await db.from("ng_subscriptions").update({ status: ev.event.split(".")[1] }).eq("razorpay_subscription_id", sub?.id);
    await db.from("ng_profiles").update({ plan: "free" }).eq("id", notes.user_id);
  }
  return Response.json({ ok: true });
}

// Creates a Razorpay order for Pro/Firm. Keys stay on the server (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).
import { z } from "zod";
import { TIERS } from "@/lib/tiers";
import { userFrom } from "@/lib/server";

const Body = z.object({ tier: z.enum(["pro", "firm"]), cycle: z.enum(["monthly", "yearly"]), extraSeats: z.number().int().min(0).max(200).default(0) });

export async function POST(req: Request) {
  const id = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) return Response.json({ error: "Payments are not switched on yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server." }, { status: 501 });
  const user = await userFrom(req);
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const t = TIERS[b.data.tier];
  const months = b.data.cycle === "yearly" ? 12 : 1;
  const rupees = (b.data.cycle === "yearly" ? t.yearly : t.monthly) + (b.data.tier === "firm" ? b.data.extraSeats * 499 * months : 0);
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64") },
    body: JSON.stringify({ amount: rupees * 100, currency: "INR", receipt: `ng_${Date.now()}`, notes: { user_id: user.id, tier: b.data.tier, cycle: b.data.cycle, extra_seats: String(b.data.extraSeats) } }),
  });
  if (!res.ok) return Response.json({ error: `Razorpay error ${res.status}` }, { status: 502 });
  const o = await res.json();
  return Response.json({ orderId: o.id, amount: o.amount, currency: o.currency, keyId: id });
}

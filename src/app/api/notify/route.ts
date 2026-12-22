// Email the designer when a client comments or approves. Needs RESEND_API_KEY and the
// Supabase service-role key on the server; without them it does nothing (and says so).
import { z } from "zod";
import { admin } from "@/lib/server";

const Body = z.object({ token: z.string().min(8).max(64), kind: z.enum(["comment", "approval"]), on: z.string().max(80).nullable().optional() });

export async function POST(req: Request) {
  const key = process.env.RESEND_API_KEY, db = admin();
  if (!key || !db) return Response.json({ sent: false, reason: "email not configured" });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "bad request" }, { status: 400 });
  const { data: share } = await db.from("ng_shares").select("name, created_by").eq("token", b.data.token).maybeSingle();
  if (!share?.created_by) return Response.json({ sent: false, reason: "no owner" });
  const { data: u } = await db.auth.admin.getUserById(share.created_by);
  const to = u.user?.email;
  if (!to) return Response.json({ sent: false });
  const link = `${new URL(req.url).origin}/share/${b.data.token}`;
  const subject = b.data.kind === "approval" ? `Approved: ${share.name}` : `New comment on ${share.name}${b.data.on ? ` (${b.data.on})` : ""}`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.NOTIFY_FROM ?? "Nightingale <onboarding@resend.dev>", to, subject, text: `${subject}\n\nOpen it: ${link}` }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  return Response.json({ sent: r?.ok ?? false });
}

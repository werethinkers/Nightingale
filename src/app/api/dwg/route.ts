// Turns a drawing Arqzen just made into a DWG with AutoCAD in Autodesk's cloud. Signed-in people only, with daily limits.
import { connection } from "next/server";
import { person } from "@/lib/maker/ai-server";
import { dwgOn, ours, toDwg } from "@/lib/maker/dwg";

const EACH = 30, ALL = Number(process.env.ARQZEN_DWG_DAILY ?? 150), MAX = 8_000_000, made = new Map<string, number>(); let day = "", total = 0;
const no = (error: string, status: number) => Response.json({ error }, { status });
export async function GET() { await connection(); return Response.json({ on: dwgOn() }, { headers: { "Cache-Control": "no-store" } }); }
export async function POST(req: Request) {
  if (!dwgOn()) return no("DWG isn’t switched on yet. The DXF opens in AutoCAD.", 503); const id = await person(req); if (!id) return no("Sign in to download the DWG.", 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return no("This drawing is too large.", 413); const dxf = await req.text(); if (dxf.length > MAX) return no("This drawing is too large.", 413); if (!ours(dxf)) return no("This isn’t a checked Arqzen drawing.", 400);
  const today = new Date().toISOString().slice(0, 10); if (today !== day) { day = today; total = 0; made.clear(); } const mine = made.get(id) ?? 0; if (mine >= EACH || total >= ALL) return no("Today’s DWG limit is reached. Use the DXF for now.", 429); made.set(id, mine + 1); total++;
  const r = await toDwg(dxf); return r.ok ? new Response(r.data as BodyInit, { headers: { "Content-Type": "application/acad", "Cache-Control": "no-store" } }) : no(r.why, r.status);
}

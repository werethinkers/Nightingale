// Turns a drawing Arqzen just made into a DWG with AutoCAD in Autodesk's cloud. Signed-in people only, with daily limits.
// The person must have agreed to the price (`agreed`), or nothing is made. The time AutoCAD takes is charged to the wallet like an AI request. A drawing made in the last day is free to fetch again.
import { connection } from "next/server";
import { z } from "zod";
import { person } from "../../../lib/maker/ai-server";
import { DWG_HOLD, DWG_MODEL, dwgOn, madeBefore, ours, toDwg } from "../../../lib/maker/dwg";
import { LONGEST } from "../../../lib/maker/dwg-price";
import { billed, ledgerOn } from "../../../lib/maker/ledger";

const EACH = 30, ALL = Number(process.env.ARQZEN_DWG_DAILY ?? 150), MAX = 8_000_000, made = new Map<string, number>(); let day = "", total = 0;
const Body = z.object({ design: z.uuid().optional(), name: z.string().max(160), agreed: z.boolean().optional(), dxf: z.string().min(1).max(MAX) }), on = () => dwgOn() && ledgerOn();
const no = (error: string, status: number) => Response.json({ error }, { status }), file = (b: Uint8Array) => new Response(b as BodyInit, { headers: { "Content-Type": "application/acad", "Cache-Control": "no-store" } });
export async function GET() { await connection(); return Response.json({ on: on() }, { headers: { "Cache-Control": "no-store" } }); }
export async function POST(req: Request) {
  if (!on()) return no("DWG isn’t switched on yet. The DXF opens in AutoCAD.", 503); const id = await person(req); if (!id) return no("Sign in to download the DWG.", 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX * 1.2) return no("This drawing is too large.", 413); const got = Body.safeParse(await req.json().catch(() => null)); if (!got.success) return no("Bad request", 400);
  const { design, name, dxf } = got.data; if (!ours(dxf)) return no("This isn’t a checked Arqzen drawing.", 400); const have = await madeBefore(dxf); if (have) return file(have);
  if (!got.data.agreed) return no("Agree to the price first, and then the DWG will be made.", 428);
  const today = new Date().toISOString().slice(0, 10); if (today !== day) { day = today; total = 0; made.clear(); } const mine = made.get(id) ?? 0; if (mine >= EACH || total >= ALL) return no("Today’s DWG limit is reached. Use the DXF for now.", 429);
  return billed({ user: id, kind: "dwg", design, name, holdUsd: DWG_HOLD }, async (bill) => {
    made.set(id, mine + 1); total++; const t0 = Date.now(), r = await toDwg(dxf);
    if (r.seconds) bill.push({ provider: "Autodesk", model: DWG_MODEL, ok: r.ok, input: 0, cached: 0, output: 0, image: 0, seconds: Math.min(r.seconds, LONGEST), ms: Date.now() - t0 });
    return r.ok ? { res: file(r.data), good: true, name } : { res: no(r.why, r.status), good: false };
  });
}

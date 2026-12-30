// Records what every AI call cost and charges the person's wallet. The prices, margin and balance live in the database;
// this only reports tokens. If it can't be reached the AI stays off, so nothing is ever used without being recorded.
export type Use = { provider: string; model: string; ok: boolean; input: number; cached: number; output: number; image: number; /** Processing time, for services that charge by time. */ seconds?: number; ms: number };
export type Kind = "look" | "fix" | "ask" | "picture" | "voice" | "dwg";
const env = process.env;
/** A developer's own machine has no wallets. */
const local = () => env.NODE_ENV !== "production";
export const ledgerOn = () => local() || !!env.ARQZEN_LEDGER_SECRET;
async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: { "Content-Type": "application/json", apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", "Content-Profile": env.NEXT_PUBLIC_DB_SCHEMA ?? "public" }, body: JSON.stringify({ p_secret: env.ARQZEN_LEDGER_SECRET, ...body }), cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`${name} ${r.status}`); return (await r.json()) as T;
}
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
/** Runs one AI request inside the ledger. `work` says whether the person got something for it; if not, they aren't charged. */
export async function billed(o: { user: string; kind: Kind; design?: string; name?: string; holdUsd: number }, work: (bill: Use[]) => Promise<{ res: Response; good: boolean; name?: string }>): Promise<Response> {
  const bill: Use[] = [], dwg = o.kind === "dwg"; if (local()) return (await work(bill)).res;
  const id = crypto.randomUUID(); let ready: { ok: boolean; balance?: number; need?: number };
  try { ready = await rpc("ng_ai_begin", { p_request: id, p_user: o.user, p_kind: o.kind, p_design: o.design ?? null, p_name: o.name ?? null, p_hold_usd: o.holdUsd }); } catch (e) { console.error("ledger", (e as Error).message); return Response.json({ error: dwg ? "The DWG can’t be made right now. Try again in a minute, or use the DXF." : "The AI can’t be used right now. Try again in a minute." }, { status: 503 }); }
  if (!ready.ok) return Response.json({ error: `Your wallet has ${rupees(ready.balance ?? 0)}, and this needs up to ${rupees(ready.need ?? 0)}. ${dwg ? "Add money for the DWG, or use the DXF for free." : "Add money to use the AI."}`, wallet: true }, { status: 402 });
  let done: { res: Response; good: boolean; name?: string };
  try { done = await work(bill); } catch (e) { console.error("maker ai", (e as Error).message); done = { res: Response.json({ error: dwg ? "The DWG couldn’t be made. You weren’t charged." : "The AI couldn’t answer. You weren’t charged." }, { status: 502 }), good: false }; }
  const end = { p_request: id, p_good: done.good, p_name: done.name ?? null, p_calls: bill };
  for (let i = 0; ; i++) { try { await rpc("ng_ai_end", end); break; } catch (e) { if (i === 2) { console.error("ledger: not recorded", (e as Error).message, JSON.stringify(end)); break; } await new Promise((k) => setTimeout(k, 400 * (i + 1))); } }
  return done.res;
}

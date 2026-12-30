// The AI services behind the product maker: Gemini, OpenAI and Claude read photos and requests, Nano Banana makes the
// realistic picture. Server only. Each one is used only if its key is set, and nothing here is ever sent to the browser.
import Anthropic from "@anthropic-ai/sdk";
import { ledgerOn, type Use } from "./ledger";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Name = "Gemini" | "OpenAI" | "Claude";
export type Outcome<T> = { ok: true; data: T } | { ok: false; status: number; why: string };
export type Ask = { system: string; text: string; images?: string[]; schema: Record<string, unknown>; effort: "low" | "medium" | "high"; /** What a photo request is for, which decides the model. */ job?: "look" | "fix"; tokens: number; ms: number; /** Every call adds its tokens here, whether or not its answer could be used. */ bill: Use[] };
const env = process.env, off = () => env.ARQZEN_AI === "off" || !ledgerOn();
const claudeOn = () => !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || existsSync(join(env.ANTHROPIC_CONFIG_DIR ?? join(homedir(), ".config", "anthropic"), "configs", "default.json")));
/** Quickest and cheapest first. */
export const services = (): Name[] => (off() ? [] : ([["Gemini", !!env.GEMINI_API_KEY], ["OpenAI", !!env.OPENAI_API_KEY], ["Claude", claudeOn()]] as [Name, boolean][]).filter((q) => q[1]).map((q) => q[0]));
export const pictureOn = () => !off() && !!env.GEMINI_API_KEY;

// Each person and the whole site have a limit. Counts restart with the server.
const LIMIT = 20, DAY = Number(env.ARQZEN_AI_DAILY ?? 400), seen = new Map<string, number[]>(); let day = "", used = 0;
/** The signed-in person behind a request, or null. Checked with the sign-in service, then remembered for a minute. Off only on a developer's machine. */
const known = new Map<string, { id: string; until: number }>();
export async function person(req: Request): Promise<string | null> {
  if (env.NODE_ENV !== "production") return "local"; const token = /^Bearer (\S{20,4000})$/.exec(req.headers.get("authorization") ?? "")?.[1]; if (!token) return null;
  const now = Date.now(), have = known.get(token); if (have && have.until > now) return have.id;
  try {
    const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(8000) }), u = r.ok ? ((await r.json()) as { id?: string }) : null;
    if (!u?.id) return null; if (known.size > 2000) known.clear(); known.set(token, { id: u.id, until: now + 60_000 }); return u.id;
  } catch { return null; }
}
export function allowed(req: Request, id: string): boolean {
  const now = Date.now(), today = new Date(now).toISOString().slice(0, 10), who = id !== "local" ? id : req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local"; if (today !== day) { day = today; used = 0; seen.clear(); }
  const mine = (seen.get(who) ?? []).filter((t) => now - t < 60_000); if (used >= DAY || mine.length >= LIMIT) return false;
  if (seen.size > 5000) seen.clear(); mine.push(now); seen.set(who, mine); used++; return true;
}

const fail = (who: string, status: number): Outcome<never> => { console.error("maker ai", who, status); return { ok: false, status: status === 429 ? 429 : 502, why: status === 401 || status === 403 ? `The ${who} key isn’t working.` : status === 429 ? `${who} is over its limit for now.` : `${who} couldn’t answer.` }; };
const parse = <T,>(who: string, text: string | undefined): Outcome<T> => { try { return text ? { ok: true, data: JSON.parse(text) as T } : fail(who, 502); } catch { return fail(who, 502); } };
async function post(url: string, headers: Record<string, string>, body: unknown, ms: number): Promise<{ status: number; json: unknown }> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return { status: r.status, json: r.ok ? await r.json() : null };
}

type Step = { type?: string; content?: { type?: string; text?: string; data?: string; mime_type?: string }[] };
const n = (v: unknown) => (typeof v === "number" && v > 0 ? Math.round(v) : 0);
type GoogleUse = { total_input_tokens?: number; total_cached_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number; total_tool_use_tokens?: number; output_tokens_by_modality?: { modality?: string; tokens?: number }[] };
/** Tokens as each service reports them. Thinking is billed as output, and pictures have their own price. */
export const googleUse = (j: unknown) => { const u = (j as { usage?: GoogleUse } | null)?.usage ?? {}, image = (u.output_tokens_by_modality ?? []).filter((m) => m.modality === "image").reduce((k, m) => k + n(m.tokens), 0); return { input: n(u.total_input_tokens) + n(u.total_tool_use_tokens), cached: n(u.total_cached_tokens), output: Math.max(0, n(u.total_output_tokens) - image) + n(u.total_thought_tokens), image }; };
export const openaiUse = (j: unknown) => { const u = (j as { usage?: { input_tokens?: number; input_tokens_details?: { cached_tokens?: number }; output_tokens?: number } } | null)?.usage ?? {}; return { input: n(u.input_tokens), cached: n(u.input_tokens_details?.cached_tokens), output: n(u.output_tokens), image: 0 }; };
const google = (body: Record<string, unknown>, ms: number) => post(`${env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com"}/v1beta/interactions`, { "x-goog-api-key": env.GEMINI_API_KEY!, "Api-Revision": "2026-05-20" }, { ...body, store: false }, ms);
const said = (j: unknown) => ((j as { steps?: Step[] } | null)?.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []);
/** Photos go to the stronger model. If it fails or takes too long, the quick one answers instead. */
async function gemini<T>(o: Ask): Promise<Outcome<T>> {
  const quick = env.GEMINI_MODEL || "gemini-3.8-flash", strong = o.job === "look" ? env.GEMINI_PHOTO_MODEL || "gemini-4-neon" : o.job === "fix" ? env.GEMINI_FIX_MODEL || quick : quick;
  if (strong === quick) return geminiWith<T>(quick, o);
  const mark = o.bill.length, r = await geminiWith<T>(strong, o).catch(() => fail(`Gemini ${strong}`, 502)); if (r.ok) return r; for (const u of o.bill.slice(mark)) u.ok = false;
  return geminiWith<T>(quick, { ...o, ms: 100_000 });
}
async function geminiWith<T>(model: string, o: Ask): Promise<Outcome<T>> {
  const t0 = Date.now(), r = await google({ model, system_instruction: o.system, input: [...(o.images ?? []).map((data) => ({ type: "image", mime_type: "image/jpeg", data })), { type: "text", text: o.text }], generation_config: { thinking_level: o.effort }, response_format: { type: "text", mime_type: "application/json", schema: o.schema } }, o.ms);
  if (r.json) o.bill.push({ provider: "Gemini", model, ok: true, ...googleUse(r.json), ms: Date.now() - t0 });
  return r.json ? parse<T>("Gemini", said(r.json).filter((c) => c.type === "text").map((c) => c.text ?? "").join("")) : fail("Gemini", r.status);
}
async function openai<T>(o: Ask): Promise<Outcome<T>> {
  const model = o.images?.length ? env.OPENAI_PHOTO_MODEL || "gpt-6.1-terra" : env.OPENAI_MODEL || "gpt-6-luna", t0 = Date.now(), r = await post(`${env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/responses`, { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, { model, store: false, max_output_tokens: o.tokens, reasoning: { effort: o.effort }, instructions: o.system, input: [{ role: "user", content: [...(o.images ?? []).map((q) => ({ type: "input_image", image_url: `data:image/jpeg;base64,${q}`, detail: "high" })), { type: "input_text", text: o.text }] }], text: { format: { type: "json_schema", name: "answer", strict: true, schema: o.schema } } }, o.ms);
  if (!r.json) return fail("OpenAI", r.status); o.bill.push({ provider: "OpenAI", model, ok: true, ...openaiUse(r.json), ms: Date.now() - t0 }); const j = r.json as { status?: string; output?: { type?: string; content?: { type?: string; text?: string }[] }[] }; if (j.status !== "completed") return fail("OpenAI", 502);
  return parse<T>("OpenAI", (j.output ?? []).filter((q) => q.type === "message").flatMap((q) => q.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join(""));
}
async function claude<T>(o: Ask): Promise<Outcome<T>> {
  const t0 = Date.now();
  try {
    const r = await new Anthropic({ timeout: o.ms, maxRetries: o.images?.length ? 0 : 1 }).beta.messages.stream({ model: "claude-opus-5-6", max_tokens: o.tokens, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: o.effort, format: { type: "json_schema", schema: o.schema } }, system: o.system, messages: [{ role: "user", content: [...(o.images ?? []).map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } })), { type: "text", text: o.text }] }] }).finalMessage();
    o.bill.push({ provider: "Claude", model: r.model, ok: true, input: r.usage.input_tokens + n(r.usage.cache_read_input_tokens) + n(r.usage.cache_creation_input_tokens), cached: n(r.usage.cache_read_input_tokens), output: r.usage.output_tokens, image: 0, ms: Date.now() - t0 });
    if (r.stop_reason !== "end_turn") return fail("Claude", 502); return parse<T>("Claude", r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).pop());
  } catch (e) { return fail("Claude", e instanceof Anthropic.APIError ? e.status ?? 502 : 502); }
}
/** An answer that came back but couldn't be read still cost money, so it stays on the bill, marked as failed. */
const call = async <T,>(who: Name, o: Ask): Promise<Outcome<T>> => { const r = await ({ Gemini: gemini, OpenAI: openai, Claude: claude })[who]<T>(o).catch(() => fail(who, 502)); if (!r.ok) for (const u of o.bill) if (u.provider === who) u.ok = false; return r; };
/** Roughly the most each request costs in dollars, which the wallet must cover before it starts. */
const TOP: Record<Name, { look: number; fix: number; ask: number }> = { Gemini: { look: 0.3, fix: 0.06, ask: 0.02 }, OpenAI: { look: 0.06, fix: 0.05, ask: 0.01 }, Claude: { look: 0.25, fix: 0.2, ask: 0.06 } };
export const holdFor = (kind: "look" | "fix" | "ask" | "picture"): number => { const s = services(); return kind === "picture" ? 0.05 : kind === "look" ? s.reduce((k, q) => k + TOP[q].look, 0) : s.length ? TOP[kind === "fix" ? s.at(-1)! : s[0]][kind] : 0; };
/** Everyone answers at once, for photos, where the best reading wins. */
export const askAll = async <T,>(o: Ask) => Promise.all(services().map(async (by) => ({ by, ...(await call<T>(by, o)) })));
/** One answer. Speech asks the quickest service first; comparing pictures asks the most capable first. If one fails the next takes over. */
export async function askOne<T>(o: Ask, best = false): Promise<Outcome<T>> { let last: Outcome<T> = { ok: false, status: 503, why: "AI is off" }; for (const by of best ? services().reverse() : services()) { last = await call<T>(by, o); if (last.ok) return last; } return last; }
/** Nano Banana: a realistic picture from the 3D model, with the photo as the guide for fabric and finish. */
export async function picture(o: { text: string; images: string[]; bill: Use[] }): Promise<Outcome<string>> {
  try { const model = env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3", t0 = Date.now(), r = await google({ model, input: [{ type: "text", text: o.text }, ...o.images.map((data) => ({ type: "image", mime_type: "image/jpeg", data }))] }, 90_000); if (!r.json) { const f = fail("Nano Banana", r.status); return [400, 403, 429].includes(r.status) ? { ...f, why: "Google didn’t make the picture. Nano Banana has no free plan, so check that billing is on for the Gemini key." } as Outcome<string> : f; } const use: Use = { provider: "Nano Banana", model, ok: true, ...googleUse(r.json), ms: Date.now() - t0 }; o.bill.push(use); const c = said(r.json).find((q) => q.type === "image" && q.data); return c && /^image\/(png|jpeg|webp)$/.test(c.mime_type ?? "image/png") ? { ok: true, data: `data:${c.mime_type ?? "image/png"};base64,${c.data}` } : ((use.ok = false), fail("Nano Banana", 502)); }
  catch { return fail("Nano Banana", 502); }
}

// The AI services behind the product maker: Gemini, OpenAI and Claude read photos and requests, Nano Banana makes the
// realistic picture. Server only. Each one is used only if its key is set, and nothing here is ever sent to the browser.
import Anthropic from "@anthropic-ai/sdk";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Name = "Gemini" | "OpenAI" | "Claude";
export type Outcome<T> = { ok: true; data: T } | { ok: false; status: number; why: string };
export type Ask = { system: string; text: string; images?: string[]; schema: Record<string, unknown>; effort: "low" | "medium" | "high"; tokens: number; ms: number; signal?: AbortSignal };
const env = process.env, off = () => env.ARQZEN_AI === "off";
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
async function post(url: string, headers: Record<string, string>, body: unknown, ms: number, signal?: AbortSignal): Promise<{ status: number; json: unknown }> {
  const stop = AbortSignal.timeout(ms), r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, stop]) : stop }); return { status: r.status, json: r.ok ? await r.json() : null };
}

type Step = { type?: string; content?: { type?: string; text?: string; data?: string; mime_type?: string }[] };
const google = (body: Record<string, unknown>, ms: number, signal?: AbortSignal) => post(`${env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com"}/v1beta/interactions`, { "x-goog-api-key": env.GEMINI_API_KEY!, "Api-Revision": "2026-05-20" }, { ...body, store: false }, ms, signal);
const said = (j: unknown) => ((j as { steps?: Step[] } | null)?.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []);
async function gemini<T>(o: Ask): Promise<Outcome<T>> {
  const r = await google({ model: env.GEMINI_MODEL || "gemini-3.8-flash", system_instruction: o.system, input: [...(o.images ?? []).map((data) => ({ type: "image", mime_type: "image/jpeg", data })), { type: "text", text: o.text }], generation_config: { thinking_level: o.effort }, response_format: { type: "text", mime_type: "application/json", schema: o.schema } }, o.ms, o.signal);
  return r.json ? parse<T>("Gemini", said(r.json).filter((c) => c.type === "text").map((c) => c.text ?? "").join("")) : fail("Gemini", r.status);
}
async function openai<T>(o: Ask): Promise<Outcome<T>> {
  const r = await post(`${env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/responses`, { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, { model: o.images?.length ? env.OPENAI_PHOTO_MODEL || "gpt-6.1-terra" : env.OPENAI_MODEL || "gpt-6-luna", store: false, max_output_tokens: o.tokens, reasoning: { effort: o.effort }, instructions: o.system, input: [{ role: "user", content: [...(o.images ?? []).map((q) => ({ type: "input_image", image_url: `data:image/jpeg;base64,${q}`, detail: "high" })), { type: "input_text", text: o.text }] }], text: { format: { type: "json_schema", name: "answer", strict: true, schema: o.schema } } }, o.ms, o.signal);
  if (!r.json) return fail("OpenAI", r.status); const j = r.json as { status?: string; output?: { type?: string; content?: { type?: string; text?: string }[] }[] }; if (j.status !== "completed") return fail("OpenAI", 502);
  return parse<T>("OpenAI", (j.output ?? []).filter((q) => q.type === "message").flatMap((q) => q.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join(""));
}
async function claude<T>(o: Ask): Promise<Outcome<T>> {
  try {
    const r = await new Anthropic({ timeout: o.ms, maxRetries: o.images?.length ? 0 : 1 }).beta.messages.stream({ model: "claude-opus-5-6", max_tokens: o.tokens, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: o.effort, format: { type: "json_schema", schema: o.schema } }, system: o.system, messages: [{ role: "user", content: [...(o.images ?? []).map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } })), { type: "text", text: o.text }] }] }, { signal: o.signal }).finalMessage();
    if (r.stop_reason !== "end_turn") return fail("Claude", 502); return parse<T>("Claude", r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).pop());
  } catch (e) { return fail("Claude", e instanceof Anthropic.APIError ? e.status ?? 502 : 502); }
}
const call = <T,>(who: Name, o: Ask): Promise<Outcome<T>> => ({ Gemini: gemini, OpenAI: openai, Claude: claude })[who]<T>(o).catch(() => fail(who, 502));
/** Everyone answers at once, for photos, where the best reading wins. */
export const askAll = async <T,>(o: Ask) => Promise.all(services().map(async (by) => ({ by, ...(await call<T>(by, o)) })));
/** One answer. Speech asks the quickest service first; comparing pictures asks the most capable first. If one fails the next takes over. */
export async function askOne<T>(o: Ask, best = false): Promise<Outcome<T>> { let last: Outcome<T> = { ok: false, status: 503, why: "AI is off" }; for (const by of best ? services().reverse() : services()) { last = await call<T>(by, o); if (last.ok || o.signal?.aborted) return last; } return last; }
/** Nano Banana: a realistic picture from the 3D model, with the photo as the guide for fabric and finish. */
export async function picture(o: { text: string; images: string[]; signal?: AbortSignal }): Promise<Outcome<string>> {
  try { const r = await google({ model: env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3", input: [{ type: "text", text: o.text }, ...o.images.map((data) => ({ type: "image", mime_type: "image/jpeg", data }))] }, 90_000, o.signal); if (!r.json) { const f = fail("Nano Banana", r.status); return [400, 403, 429].includes(r.status) ? { ...f, why: "Google didn’t make the picture. Nano Banana has no free plan, so check that billing is on for the Gemini key." } as Outcome<string> : f; } const c = said(r.json).find((q) => q.type === "image" && q.data); return c && /^image\/(png|jpeg|webp)$/.test(c.mime_type ?? "image/png") ? { ok: true, data: `data:${c.mime_type ?? "image/png"};base64,${c.data}` } : fail("Nano Banana", 502); }
  catch { return fail("Nano Banana", 502); }
}

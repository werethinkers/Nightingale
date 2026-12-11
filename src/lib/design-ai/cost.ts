// What each Gemini call cost, from its own usage numbers and the configured prices. Gemini reports thinking
// tokens apart from the answer (candidates) and counts cached tokens inside the prompt, so nothing is counted twice.
import { MODELS, type Task } from "./contract";

/** Rupees per US dollar, an assumption kept in one place (NEXT_PUBLIC_NG_USD_INR overrides it). */
export const USD_INR = Number(process.env.NEXT_PUBLIC_NG_USD_INR) || 88;

export type Usage = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number; totalTokenCount?: number };
export type CallCost = { input: number; output: number; thinking: number; cached: number; usd: number; inr: number };

export function costOf(u: Usage | undefined, modelId: string, usdInr = USD_INR): CallCost {
  const m = MODELS.find((x) => x.id === modelId) ?? MODELS[0];
  const input = u?.promptTokenCount ?? 0, output = u?.candidatesTokenCount ?? 0, thinking = u?.thoughtsTokenCount ?? 0, cached = Math.min(u?.cachedContentTokenCount ?? 0, input);
  const usd = ((input - cached) * m.input + cached * m.cached + (output + thinking) * m.output) / 1e6;
  return { input, output, thinking, cached, usd, inr: usd * usdInr };
}

/** One call as it goes in the ledger. */
export type CallRecord = CallCost & {
  at: string; project: string; task: Task; model: string; scope: string;
  retries: number; latencyMs: number; status: string; valid: boolean; errors: number;
};

const KEY = "nightingale:ai-ledger";
export function readLedger(): CallRecord[] {
  if (typeof localStorage === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as CallRecord[]; } catch { return []; }
}
export function addToLedger(r: CallRecord) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify([...readLedger(), r].slice(-500)));
}

export type Totals = { calls: number; failed: number; usd: number; inr: number; input: number; output: number; thinking: number };
export function totals(rs: CallRecord[]): Totals {
  return rs.reduce((t, r) => ({ calls: t.calls + 1, failed: t.failed + (r.valid ? 0 : 1), usd: t.usd + r.usd, inr: t.inr + r.inr, input: t.input + r.input, output: t.output + r.output, thinking: t.thinking + r.thinking }),
    { calls: 0, failed: 0, usd: 0, inr: 0, input: 0, output: 0, thinking: 0 });
}
export const byTask = (rs: CallRecord[]) => Object.fromEntries((["planning", "interior", "elevation", "repair"] as Task[]).map((t) => [t, totals(rs.filter((r) => r.task === t))])) as Record<Task, Totals>;
export const formatInr = (v: number) => `₹${v < 1 ? v.toFixed(3) : v.toFixed(2)}`;

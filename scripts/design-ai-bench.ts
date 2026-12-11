// Benchmark for the Gemini design layer: runs the spec's scenarios against the deployed ng-design-ai
// function for each model and prints tokens, cost in ₹, latency and how much of each answer passed the checks.
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... NG_BENCH_TOKEN=<a signed-in user's access token> \
//   NEXT_PUBLIC_DB_SCHEMA=nightingale_dev npx tsx scripts/design-ai-bench.ts [model ...]
// Without those variables it runs offline against a stand-in answer, which only checks the plumbing and input sizes.
import { generateHome, DEFAULT_BRIEF, type HomeBrief } from "../src/lib/generator";
import { MODELS, DEFAULT_MODEL } from "../src/lib/design-ai/contract";
import { designFacade, designInteriors, planRooms, type Caller } from "../src/lib/design-ai/client";
import { interiorInput } from "../src/lib/design-ai/input";
import { totals, type CallRecord } from "../src/lib/design-ai/cost";

const ft = (n: number) => Math.round(n * 304.8);
const SCENARIOS: { name: string; target: number; brief: HomeBrief }[] = [
  { name: "2BHK apartment", target: 2, brief: { ...DEFAULT_BRIEF, floors: 1, bedrooms: 2, bathrooms: 2, plotW: ft(30), plotD: ft(40) } as HomeBrief },
  { name: "3BHK independent house", target: 5, brief: { ...DEFAULT_BRIEF } },
  { name: "G+2 family home", target: 5, brief: { ...DEFAULT_BRIEF, floors: 3, bedrooms: 5, bathrooms: 5, plotW: ft(40), plotD: ft(60) } as HomeBrief },
  { name: "G+4 house with basement parking", target: 15, brief: { ...DEFAULT_BRIEF, floors: 5, bedrooms: 8, bathrooms: 8, plotW: ft(50), plotD: ft(80), parkingAt: "basement", parking: "two-cars" } as HomeBrief },
];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, token = process.env.NG_BENCH_TOKEN;
const live: Caller | null = url && key && token ? async (body) => {
  const r = await fetch(`${url}/functions/v1/ng-design-ai`, { method: "POST", headers: { "content-type": "application/json", apikey: key, authorization: `Bearer ${token}` }, body: JSON.stringify({ ...body, env: process.env.NEXT_PUBLIC_DB_SCHEMA ?? "public" }) });
  return r.ok ? r.json() : { ok: false, error: `${r.status} ${await r.text()}` };
} : null;
const offline: Caller = async (body) => ({ ok: true, json: { status: "partial", task: body.task, result: {} }, usage: { promptTokenCount: JSON.stringify(body.input).length / 3.5, candidatesTokenCount: 0 } });

async function main() {
  const models = process.argv.slice(2).length ? process.argv.slice(2) : live ? MODELS.map((m) => m.id) : [DEFAULT_MODEL];
  console.log(live ? "Live run against ng-design-ai" : "Offline run (no live credentials): input sizes and plumbing only");
  for (const s of SCENARIOS) {
    const g = generateHome(s.brief);
    const chars = g.plans.reduce((n, p, i) => n + JSON.stringify(interiorInput(p, { level: i })).length, 0);
    for (const model of models) {
      const recs: CallRecord[] = [];
      const o = { call: live ?? offline, model, project: `bench-${s.name}`, ledger: (r: CallRecord) => recs.push(r) };
      const t0 = Date.now();
      const p = await planRooms(s.brief, g.plans, g.report, o);
      const levels = p.generated?.plans ?? g.plans;
      const i = await designInteriors(levels, { ...o, brief: s.brief });
      const f = await designFacade(i.levels, { ...o, palette: i.palette ?? undefined });
      const t = totals(recs);
      const placed = i.floors.reduce((n, x) => n + (x.log ? x.log.placed.length + x.log.resized.length + x.log.fallback.length : 0), 0);
      const failed = i.floors.reduce((n, x) => n + (x.log?.failed.length ?? 0), 0);
      console.log([s.name, model, `${t.calls} calls`, `${t.failed} invalid`, `${(t.input / 1000).toFixed(1)}k in`, `${(t.output / 1000).toFixed(1)}k out`, `${(t.thinking / 1000).toFixed(1)}k thinking`,
        `₹${t.inr.toFixed(3)} (target ₹${s.target})`, t.inr <= s.target ? "within" : "OVER", `${((Date.now() - t0) / 1000).toFixed(1)} s`,
        `${placed} placed, ${failed} left out`, `facade ${f.levels ? "applied" : "not applied"}`, `input ${(chars / 1000).toFixed(1)}k chars`].join(" | "));
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });

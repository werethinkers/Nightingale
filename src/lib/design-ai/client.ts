// Runs the three design stages against the ng-design-ai edge function. Every answer is checked before the
// engine sees it; a broken answer is asked for once more, and only the rooms the engine could not solve go
// back for a targeted repair, at most twice. Each call's tokens and cost go into the ledger.
import { supabase } from "../supabase";
import type { Plan } from "../plan";
import { generateHome, type GenReport, type HomeBrief } from "../generator";
import { DEFAULT_MODEL, SCHEMA_VERSION, type Task } from "./contract";
import type { Conflict, Recommendation, ElevationResult, Envelope, InteriorResult, PaletteItem, PlanningResult, RepairResult, ObjectItem } from "./contract";
import { addToLedger, costOf, type CallRecord, type Usage } from "./cost";
import { designable, elevationInput, frontOpenings, interiorInput, planningInput, repairInput } from "./input";
import { validate, type Ctx } from "./validate";
import { applyElevation, applyInterior, applyRepair, planningToBrief, type InteriorLog, type Match, type PlaceLog } from "./apply";

export type FnReply = {
  ok: boolean; error?: string; json?: unknown; raw?: string; parse_error?: string; usage?: Usage;
  model?: string; model_version?: string; finish_reason?: string; latency_ms?: number; attempts?: number;
};
/** The transport. Tests pass their own; the app calls the edge function as the signed-in user. */
export type Caller = (body: Record<string, unknown>) => Promise<FnReply>;
export const edgeCaller: Caller = async (body) => {
  const { data, error } = await supabase().functions.invoke("ng-design-ai", { body: { ...body, env: process.env.NEXT_PUBLIC_DB_SCHEMA ?? "public" } });
  if (error) return { ok: false, error: error.message };
  return data as FnReply;
};

export type Opts = { call?: Caller; model?: string; project?: string; ledger?: (r: CallRecord) => void; maxRetries?: number };
export type Outcome<T> = { env: Envelope<T> | null; errors: string[]; records: CallRecord[]; error?: string };

/** One task: call, check, and ask once more if the answer was unusable. */
export async function runTask<T>(task: Task, input: unknown, ctx: Ctx, scope: string, o: Opts = {}): Promise<Outcome<T>> {
  const call = o.call ?? edgeCaller, model = o.model ?? DEFAULT_MODEL, records: CallRecord[] = [];
  const maxRetries = Math.max(0, Math.min(o.maxRetries ?? 1, 2));
  let last: Outcome<T> = { env: null, errors: [], records };
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const note = attempt && last.errors.length ? { previous_answer_problems: last.errors.slice(0, 8) } : {};
    const r = await call({ action: "generate", task, model, project_id: o.project ?? null, input: { ...(input as object), ...note } });
    const usage = r.usage, cost = costOf(usage, r.model ?? model);
    const checked = r.ok && r.json !== undefined ? validate<T>(task, r.json, ctx) : null;
    const rec: CallRecord = {
      ...cost, at: new Date().toISOString(), project: o.project ?? "", task, model: r.model ?? model, scope,
      retries: attempt + Math.max(0, (r.attempts ?? 1) - 1), latencyMs: r.latency_ms ?? 0,
      status: checked?.status ?? (r.ok ? "invalid" : "failed"), valid: !!checked?.ok, errors: checked?.errors.length ?? 1,
    };
    records.push(rec); (o.ledger ?? addToLedger)(rec);
    if (!r.ok) return { env: null, errors: [r.error ?? "the design service did not answer"], records, error: r.error };
    last = { env: checked?.env ?? null, errors: checked ? checked.errors : [r.parse_error ?? "the answer was not JSON"], records };
    // usable: keep it, with its listed problems; unusable: ask again with the problems named
    if (last.env && last.env.status !== "infeasible" && (last.errors.length <= 6 || attempt === maxRetries)) return last;
    if (last.env && last.env.status === "infeasible") return last;
  }
  return last;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ---------------------------------------------------------------------------
// Stage 1: room sizes and relationships, then the engine lays the floors out again
// ---------------------------------------------------------------------------
export async function planRooms(brief: HomeBrief, levels: Plan[], report: GenReport | null, o: Opts = {}) {
  const names = new Set(levels.flatMap((p) => p.rooms.map((r) => norm(r.name))));
  const floors = levels.map((_, i) => i);
  if (brief.parkingAt === "basement") floors.push(-1);
  const out = await runTask<PlanningResult>("planning", planningInput(brief, levels, report), { roomNames: names, floors }, "house", o);
  if (!out.env) return { ...out, brief: null, generated: null };
  const next = planningToBrief(brief, out.env.result, names);
  const generated = generateHome(next);
  return { ...out, brief: next, generated };
}

// ---------------------------------------------------------------------------
// Stage 2: interiors floor by floor, one palette for the whole house
// ---------------------------------------------------------------------------
export type FloorRun = { level: number; name: string; log: InteriorLog | null; repairs: PlaceLog[]; errors: string[] };
export async function designInteriors(levels: Plan[], opts: { style?: string; city?: string; brief?: Partial<HomeBrief> | null; palette?: PaletteItem[]; only?: number[] } & Opts = {}) {
  let palette = opts.palette ?? null;
  const out: Plan[] = [...levels], floors: FloorRun[] = [], records: CallRecord[] = [];
  const recs: Recommendation[] = [], conflicts: Conflict[] = [];
  let status: string = "success";
  for (let li = 0; li < levels.length; li++) {
    if (opts.only && !opts.only.includes(li)) continue;
    let plan = out[li];
    const rooms = plan.rooms.filter(designable);
    if (!rooms.length) continue;
    const input = interiorInput(plan, { level: li, style: opts.style, city: opts.city, palette: palette ?? undefined, brief: opts.brief });
    const ctx: Ctx = { roomIds: new Set(rooms.map((r) => r.id)), openingIds: new Set(plan.openings.map((x) => x.id)), palette: palette ?? undefined };
    const res = await runTask<InteriorResult>("interior", input, ctx, plan.name ?? `level ${li}`, opts);
    records.push(...res.records);
    if (!res.env) { floors.push({ level: li, name: plan.name, log: null, repairs: [], errors: res.errors }); status = "partial"; continue; }
    recs.push(...(res.env.recommendations ?? [])); conflicts.push(...(res.env.conflicts ?? []));
    if (res.env.status !== "success") status = res.env.status === "infeasible" ? "partial" : res.env.status;
    palette = res.env.result.palette;
    const applied = applyInterior(plan, res.env.result);
    plan = applied.plan;
    // targeted repair, only for rooms with objects the engine could not place
    const repairs: PlaceLog[] = [];
    let failed = applied.log.failed;
    for (let round = 0; round < 2 && failed.length; round++) {
      const next: typeof failed = [];
      for (const roomId of Array.from(new Set(failed.map((f) => f.room)))) {
        const room = plan.rooms.find((r) => r.id === roomId)!;
        const these = failed.filter((f) => f.room === roomId);
        const fix = await runTask<RepairResult>("repair", repairInput(plan, room, these, palette), { roomIds: new Set([roomId]), openingIds: ctx.openingIds, palette }, room.name, { ...opts, maxRetries: 0 });
        records.push(...fix.records);
        const objs = (fix.env?.result.objects ?? []).filter((x: ObjectItem) => these.some((t) => t.id === x.id));
        if (!objs.length) { next.push(...these); continue; }
        const r = applyRepair(plan, objs, palette);
        plan = r.plan; repairs.push(r.log); next.push(...r.log.failed);
      }
      failed = next;
    }
    applied.log.failed = failed;
    out[li] = plan;
    floors.push({ level: li, name: plan.name, log: applied.log, repairs, errors: res.errors });
  }
  return { levels: out, palette, floors, records, status, recommendations: recs, conflicts };
}

// ---------------------------------------------------------------------------
// Stage 3: the road-facing elevation
// ---------------------------------------------------------------------------
export async function designFacade(levels: Plan[], opts: { style?: string; palette?: PaletteItem[] } & Opts = {}) {
  const facing = levels[0]?.facing ?? "s";
  const ops = frontOpenings(levels, facing);
  const res = await runTask<ElevationResult>("elevation", elevationInput(levels, { facing, style: opts.style, palette: opts.palette }), { openingIds: new Set(ops.map((x) => x.id)) }, "facade", opts);
  if (!res.env) return { ...res, levels: null as Plan[] | null, matches: [] as Match[] };
  const a = applyElevation(levels, res.env.result);
  return { ...res, levels: a.levels, matches: a.matches };
}

export { SCHEMA_VERSION };

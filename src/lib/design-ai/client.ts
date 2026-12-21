// Runs the three design stages against the ng-design-ai edge function. Every answer is checked before the
// engine sees it; a broken answer is asked for once more, and only the rooms the engine could not solve go
// back for a targeted repair, at most twice. Each call's tokens and cost go into the ledger.
import { supabase } from "../supabase";
import type { Plan } from "../plan";
import { DEFAULT_BRIEF, furnishOptsOf, generateHome, hasBasement, reportFor, roomProgramme, type GenReport, type HomeBrief } from "../generator";
import { furnishRoom } from "../furnish";
import { DEFAULT_MODEL, QUALITY_MODEL, SCHEMA_VERSION, TASKS, type Task } from "./contract";
import type { Conflict, Recommendation, ElevationResult, Envelope, InteriorResult, LayoutResult, PaletteItem, PlanningResult, RepairResult, ObjectItem } from "./contract";
import { buildFromGrid, gridProblems, spaceProblems } from "./grid";
import { journeyProblems } from "../journeys";
import { addToLedger, costOf, formatInr, type CallRecord, type Usage } from "./cost";
import { logError } from "../error-log";
import { designable, elevationInput, frontOpenings, interiorInput, layoutInput, planningInput, repairInput } from "./input";
import { validate, type Ctx } from "./validate";
import { applyElevation, applyInterior, applyRepair, planningToBrief, type InteriorLog, type Match, type PlaceLog } from "./apply";

export type FnReply = {
  ok: boolean; error?: string; detail?: string; json?: unknown; raw?: string; parse_error?: string; usage?: Usage;
  model?: string; model_version?: string; finish_reason?: string; latency_ms?: number; attempts?: number;
};
/** The transport. Tests pass their own; the app calls the edge function as the signed-in user. */
export type Caller = (body: Record<string, unknown>) => Promise<FnReply>;
export const edgeCaller: Caller = async (body) => {
  const { data, error } = await supabase().functions.invoke("ng-design-ai", { body: { ...body, env: process.env.NEXT_PUBLIC_DB_SCHEMA ?? "public" } });
  if (error) {
    // a 4xx/5xx from the function carries its own message ("Sign in first.", the daily limit…) in the response body
    const ctx = (error as { context?: Response }).context;
    let msg = error.message, detail = "";
    try {
      const j = ctx && typeof ctx.json === "function" ? await ctx.clone().json() : null;
      if (j?.error) msg = String(j.error);
      // the reason Google gave (its status and message), so the note and the error log say what actually went wrong
      if (j?.detail) detail = String(j.detail);
    } catch { /* keep the generic message */ }
    logError("gemini", `${String(body.task ?? body.action ?? "call")}: ${msg}`, [ctx?.status ? `HTTP ${ctx.status}` : "", detail].filter(Boolean).join(" · ") || undefined);
    return { ok: false, error: detail ? `${msg} ${googleReason(detail)}` : msg, detail };
  }
  return data as FnReply;
};

/** Google's own words for a failed call, in a short sentence: "Google said: API key not valid (400)." */
export function googleReason(detail: string): string {
  const m = detail.match(/^(\d{3})\s*([\s\S]*)$/);
  const status = m?.[1], body = (m?.[2] ?? detail).trim();
  let text = body;
  try { const j = JSON.parse(body); text = j?.error?.message ?? j?.message ?? body; } catch {
    const mm = body.match(/"message"\s*:\s*"([^"]+)/); if (mm) text = mm[1];
  }
  text = text.replace(/\s+/g, " ").replace(/[.\s]+$/, "").slice(0, 160);
  return text ? `Google said: ${text}${status ? ` (${status})` : ""}.` : status ? `Google answered ${status}.` : "";
}

export type Opts = {
  economy?: boolean;
  call?: Caller; model?: string; project?: string; ledger?: (r: CallRecord) => void; maxRetries?: number;
  /** A model for a particular stage, so the thinking can be paid for only where it changes the design. */
  models?: Partial<Record<Task, string>>;
};

/** How hard the design layer should think. "fast" is the cheap model everywhere; "best" is the quality
 *  tier, which costs several times as much per house and is there to be compared against it. */
export type Quality = "fast" | "best";
export const QUALITIES: { id: Quality; label: string; note: string }[] = [
  { id: "fast", label: "Fast", note: "Flash-Lite on every stage. A few rupees a house." },
  { id: "best", label: "Best", note: "The quality model on every stage, thinking hard. Slower, and several times the cost." },
];
export const modelsFor = (q: Quality): Partial<Record<Task, string>> =>
  q === "best" ? Object.fromEntries(TASKS.map((t) => [t, QUALITY_MODEL])) : {};
export type Outcome<T> = { env: Envelope<T> | null; errors: string[]; records: CallRecord[]; error?: string };

/** One task: call, check, and ask once more if the answer was unusable. */
export async function runTask<T>(task: Task, input: unknown, ctx: Ctx, scope: string, o: Opts = {}): Promise<Outcome<T>> {
  const call = o.call ?? edgeCaller, model = o.models?.[task] ?? o.model ?? DEFAULT_MODEL, records: CallRecord[] = [];
  const maxRetries = o.economy ? 0 : Math.max(0, Math.min(o.maxRetries ?? 1, 2));
  let last: Outcome<T> = { env: null, errors: [], records };
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const note = attempt && last.errors.length ? { previous_answer_problems: last.errors.slice(0, 8) } : {};
    const r = await call({ action: "generate", economy: o.economy === true, task, model, project_id: o.project ?? null, input: { ...(input as object), ...note } });
    const usage = r.usage, cost = costOf(usage, r.model ?? model);
    const checked = r.ok && r.json !== undefined ? validate<T>(task, r.json, ctx) : null;
    const rec: CallRecord = {
      ...cost, at: new Date().toISOString(), project: o.project ?? "", task, model: r.model ?? model, scope,
      retries: attempt + Math.max(0, (r.attempts ?? 1) - 1), latencyMs: r.latency_ms ?? 0,
      status: checked?.status ?? (r.ok ? "invalid" : "failed"), valid: !!checked?.ok, errors: checked?.errors.length ?? 1,
    };
    records.push(rec); (o.ledger ?? addToLedger)(rec);
    if (!r.ok) return { env: null, errors: [r.error ?? "the design service did not answer"], records, error: r.error };
    if (!checked?.ok && attempt === maxRetries) logError("gemini", `${task}: the answer did not pass the checks`, (checked?.errors ?? [r.parse_error ?? "not JSON"]).slice(0, 5).join(" · "));
    if (o.economy && (!checked?.ok || !(["success","partial"].includes(checked.status) || (task==="refine_brief" && checked.status==="clarification_required")))) return {env:null,errors:checked?.errors ?? ["Invalid response"],records};
    last = { env: checked?.env ?? null, errors: checked ? checked.errors : [r.parse_error ?? "the answer was not JSON"], records };
    // usable: keep it, with its listed problems; unusable: ask again with the problems named
    if (last.env && last.env.status !== "infeasible" && (last.errors.length <= 6 || attempt === maxRetries)) return last;
    if (last.env && last.env.status === "infeasible") return last;
  }
  return last;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ---------------------------------------------------------------------------
// Stage 0: the design layer lays the whole house out on one structural grid
// ---------------------------------------------------------------------------
export type LayoutRun = {
  plans: Plan[] | null; report: GenReport | null; records: CallRecord[];
  concept: string; problems: string[]; error?: string;
  /** The service itself could not be reached, so the later stages will fail the same way. */
  down?: boolean;
  missing?: number;
  recommendations: Recommendation[]; conflicts: Conflict[];
};

/** What a missed Vastu rule is worth, by how strictly the family asked for it. */
const vastuWeight = (b: HomeBrief) => (!b.vastu ? 0 : b.vastuLevel === "strict" ? 2 : b.vastuLevel === "basic" ? 0.5 : 1);
/** Failed checks that matter, as short lines the next attempt is told about. */
const hardProblems = (r: GenReport, b: HomeBrief) => [
  ...r.checks.filter((c) => !c.ok && !c.soft).map((c) => `${c.label}: ${c.detail}`),
  ...(vastuWeight(b) >= 1 ? r.vastu.filter((v) => !v.ok).map((v) => `Vastu: ${v.label.toLowerCase()} — the family asked for Vastu ${b.vastuLevel ?? "with flexibility"}`) : []),
];
/** How bad a set of floors is: a failed check counts once, a Vastu miss by how much they care, a room
 *  the brief asked for and never got counts five. */
const penalty = (r: GenReport, b: HomeBrief, missing = 0, plans: Plan[] = []) =>
  r.checks.filter((c) => !c.ok && !c.soft).length + missing * 5 + r.vastu.filter((v) => !v.ok).length * vastuWeight(b)
  // a plan you cannot live in comfortably costs more than one that is merely plain: a journey that
  // goes through a bedroom is worth two failed checks, because the family meets it every day
  + spaceProblems(plans).length + journeyProblems(plans, b).length * 2;

/**
 * Ask for the whole building as a grid, build it, and if the answer does not hold up, say exactly what
 * was wrong and ask once more. Returns null plans when nothing usable came back, so the caller can fall
 * back to the engine's own layout.
 */
export async function layoutHouse(brief: HomeBrief, o: Opts = {}): Promise<LayoutRun> {
  const floors = roomProgramme(brief).map((p) => p.floor);
  const records: CallRecord[] = [];
  const out: LayoutRun = { plans: null, report: null, records, concept: "", problems: [], recommendations: [], conflicts: [] };
  let problems: string[] = [];
  for (let attempt = 0; attempt < (o.economy ? 1 : 2); attempt++) {
    const res = await runTask<LayoutResult>("layout", layoutInput(brief, { retry: problems }), { floors }, "house", { ...o, maxRetries: 0 });
    records.push(...res.records);
    if (!res.env) { out.error = res.error ?? res.errors[0] ?? "the design service did not answer"; out.down = !!res.error; return out; }
    out.recommendations = res.env.recommendations ?? [];
    out.conflicts = res.env.conflicts ?? [];
    out.concept = res.env.result.concept ?? "";
    const g = buildFromGrid(brief, res.env.result);
    if (!g.plans.length) { problems = gridProblems(g); if (attempt) { out.error = problems[0] ?? "the grid could not be built"; out.problems = problems; } continue; }
    const report = reportFor(g.plans, brief);
    const found = [...gridProblems(g), ...spaceProblems(g.plans), ...journeyProblems(g.plans, brief).map((j) => j.text), ...hardProblems(report, brief)];
    // a second answer is not automatically a better one: keep whichever has less wrong with it
    if (!out.plans || g.missing.length < (out.missing ?? Infinity) ||
        (g.missing.length === out.missing && found.length < out.problems.length)) { out.missing = g.missing.length; out.plans = g.plans; out.report = report; out.problems = found; }
    // good enough on the first go, or out of attempts: keep it and let the caller weigh it against the engine
    if (!found.length || attempt) return out;
    problems = found;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stage 1: room sizes and relationships, then the engine lays the floors out again
// ---------------------------------------------------------------------------
export async function planRooms(brief: HomeBrief, levels: Plan[], report: GenReport | null, o: Opts = {}) {
  const names = new Set(levels.flatMap((p) => p.rooms.map((r) => norm(r.name))));
  const floors = [...new Set(levels.map((p, i) => p.level ?? i))];
  if (hasBasement(brief) && !floors.includes(-1)) floors.push(-1);
  const out = await runTask<PlanningResult>("planning", planningInput(brief, levels, report), { roomNames: names, floors }, "house", o);
  if (!out.env) return { ...out, brief: null, generated: null };
  const next = planningToBrief(brief, out.env.result, names);
  const generated = generateHome(next);
  if(o.economy && (!generated.report.ok || !generated.plans.length || (report &&
      penalty(generated.report,next,0,generated.plans)>penalty(report,brief,0,levels)))) {
    return {...out,brief:null,generated:null,error:"The new room sizes did not improve the checked plan. Your current plan is unchanged."};
  }
  return { ...out, brief: next, generated };
}

// ---------------------------------------------------------------------------
// Stage 2: interiors floor by floor, one palette for the whole house
// ---------------------------------------------------------------------------
export type FloorRun = { level: number; name: string; log: InteriorLog | null; repairs: PlaceLog[]; errors: string[] };
export async function designInteriors(levels: Plan[], opts: { style?: string; city?: string; brief?: Partial<HomeBrief> | null; palette?: PaletteItem[]; only?: number[]; roomIds?: string[] } & Opts = {}) {
  let palette = opts.palette ?? null;
  const out: Plan[] = [...levels], floors: FloorRun[] = [], records: CallRecord[] = [];
  const recs: Recommendation[] = [], conflicts: Conflict[] = [];
  let status: string = "success";
  for (let li = 0; li < levels.length; li++) {
    if (opts.only && !opts.only.includes(li)) continue;
    let plan = out[li];
    const rooms = plan.rooms.filter(r=>designable(r) && (!opts.roomIds || opts.roomIds.includes(r.id)));
    if (!rooms.length) continue;
    if (opts.economy && records.length) break;
    const input = interiorInput(plan, { roomIds:opts.roomIds, level: plan.level ?? li, style: opts.style, city: opts.city, palette: palette ?? undefined, brief: opts.brief });
    const ctx: Ctx = { roomIds: new Set(rooms.map((r) => r.id)), openingIds: new Set(input.o.map(x => String(x[0]))), palette: palette ?? undefined };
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
    for (let round = 0; !opts.economy && round < 2 && failed.length; round++) {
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
    // whatever it still left out — an empty dressing room, a kitchen with no fridge — is filled in here,
    // so no room in a finished design is bare
    const furnitureRooms = new Set(res.env.result.objects.map(o => o.room));
    const config = furnishOptsOf({ ...DEFAULT_BRIEF, ...(opts.brief ?? {}) } as HomeBrief);
    const topped = rooms.reduce((n,r)=>n+(furnitureRooms.has(r.id) ? furnishRoom(plan,r,config).length : 0),0);
    if (topped) applied.log.toppedUp = topped;
    out[li] = plan;
    floors.push({ level: li, name: plan.name, log: applied.log, repairs, errors: res.errors });
  }
  return { levels: out, palette, floors, records, status, recommendations: recs, conflicts };
}

// ---------------------------------------------------------------------------
// Stage 3: the road-facing elevation
// ---------------------------------------------------------------------------
export async function designFacade(levels: Plan[], opts: { style?: string; palette?: PaletteItem[]; brief?: Partial<HomeBrief> | null } & Opts = {}) {
  const facing = levels[0]?.facing ?? "s";
  const ops = frontOpenings(levels, facing);
  const res = await runTask<ElevationResult>("elevation", elevationInput(levels, { facing, style: opts.style, palette: opts.palette, brief: opts.brief }), { openingIds: new Set(ops.map((x) => x.id)) }, "facade", opts);
  if (!res.env) return { ...res, levels: null as Plan[] | null, matches: [] as Match[] };
  const a = applyElevation(levels, res.env.result);
  return { ...res, levels: a.levels, matches: a.matches };
}

// ---------------------------------------------------------------------------
// The whole house in one go, as New design runs it. Gemini plans first: which rooms, their sizes and how they
// link, from the brief's room list. The engine then builds every floor from that plan to Vastu and NBC, and
// Gemini designs the interiors and the facade on the built house. If Gemini's plan does not fit the plot, or
// Gemini cannot be reached, the engine builds from the brief alone; a failed call stops the stages after it.
// ---------------------------------------------------------------------------
export type HouseStep = "layout" | "plan" | "interior" | "facade";
export type HouseRun = {
  levels: Plan[]; report: GenReport; records: CallRecord[];
  done: HouseStep[]; failed: { step: HouseStep; error: string }[];
  recommendations: Recommendation[]; conflicts: Conflict[]; placed: number; leftOut: number;
  /** what the floors were built from: the design layer's own layout, its room sizes, or the brief alone */
  builtFrom: "gemini" | "brief";
  /** how the design layer says this house works for this family */
  concept?: string;
};
export async function designHouse(brief: HomeBrief, plans: Plan[], report: GenReport,
  o: Opts & { onStep?: (s: HouseStep | "engine", levels: Plan[], report: GenReport) => void; stopped?: () => boolean } = {}): Promise<HouseRun> {
  // plans and report are the engine's draft from the brief: its room list goes to Gemini to plan
  const run: HouseRun = { levels: plans, report, records: [], done: [], failed: [], recommendations: [], conflicts: [], placed: 0, leftOut: 0, builtFrom: "brief" };
  const stop = () => !!o.stopped?.();
  const note = (env: { recommendations?: Recommendation[]; conflicts?: Conflict[] } | null | undefined) => {
    run.recommendations.push(...(env?.recommendations ?? [])); run.conflicts.push(...(env?.conflicts ?? []));
  };

  // 1. the design layer lays the whole house out on a grid of its own
  o.onStep?.("layout", run.levels, run.report);
  const laid = await layoutHouse(brief, o);
  run.records.push(...laid.records);
  run.recommendations.push(...laid.recommendations); run.conflicts.push(...laid.conflicts);

  // 2. keep whichever plan holds up better: the one it laid out, or the engine's own
  o.onStep?.("engine", run.levels, run.report);
  if (laid.plans && laid.report) {
    const theirs = penalty(laid.report, brief, 0, laid.plans ?? []), ours = penalty(report, brief, 0, plans);
    if (!laid.missing && (!o.economy || laid.report.ok) && theirs <= ours) { run.levels = laid.plans; run.report = laid.report; run.done.push("layout"); run.builtFrom = "gemini"; run.concept = laid.concept; }
    else run.failed.push({ step: "layout", error: `the layout it drew failed ${theirs} checks against the engine's ${ours}, so the engine's plan is shown` });
  } else run.failed.push({ step: "layout", error: laid.error ?? "the layout could not be used" });

  // the layout did not take: fall back to asking only for room sizes, which the engine then lays out.
  // No point when the service itself is down — the next call would fail the same way.
  if (laid.down || o.economy) return run;
  if (run.builtFrom !== "gemini" && !stop()) {
    o.onStep?.("plan", run.levels, run.report);
    const names = new Set(plans.flatMap((pl) => pl.rooms.map((r) => norm(r.name))));
    const floors = [...new Set(plans.map((pl, i) => pl.level ?? i))];
    if (hasBasement(brief) && !floors.includes(-1)) floors.push(-1);
    const p = await runTask<PlanningResult>("planning", planningInput(brief, plans, report), { roomNames: names, floors }, "house", o);
    run.records.push(...p.records);
    if (p.error) { run.failed.push({ step: "plan", error: p.error }); return run; }
    const built = p.env ? generateHome(planningToBrief(brief, p.env.result, names)) : null;
    if (built && built.report.ok && built.plans.length &&
        penalty(built.report, brief, 0, built.plans) <= penalty(report,brief,0,plans)) {
      run.levels = built.plans; run.report = built.report; run.done.push("plan"); run.builtFrom = "gemini"; note(p.env);
    } else run.failed.push({ step: "plan", error: p.env ? "the room sizes it chose did not fit the plot, so the engine built from your brief" : "the answer could not be used" });
  }
  if (stop()) return run;

  // 3. interiors, floor by floor
  o.onStep?.("interior", run.levels, run.report);
  const first = run.levels[0];
  const i = await designInteriors(run.levels, { ...o, style: first?.style, city: first?.city, brief: run.report.brief ?? brief });
  run.records.push(...i.records);
  const usedFloors = i.floors.filter((f) => f.log);
  if (usedFloors.length) {
    run.levels = i.levels; run.done.push("interior");
    run.recommendations.push(...i.recommendations); run.conflicts.push(...i.conflicts);
    run.placed = usedFloors.reduce((s, f) => s + f.log!.placed.length + f.log!.resized.length + f.log!.fallback.length, 0);
    run.leftOut = usedFloors.reduce((s, f) => s + f.log!.failed.length, 0);
  } else {
    const err = i.floors.flatMap((f) => f.errors)[0] ?? "the answer could not be used";
    run.failed.push({ step: "interior", error: err });
    if (i.records.some((r) => r.status === "failed")) return run;
  }
  if (stop()) return run;

  // 4. the facade
  o.onStep?.("facade", run.levels, run.report);
  const f = await designFacade(run.levels, { ...o, style: first?.facade, palette: i.palette ?? undefined, brief: run.report.brief ?? brief });
  run.records.push(...f.records);
  if (f.levels) { run.levels = f.levels; run.done.push("facade"); note(f.env); }
  else run.failed.push({ step: "facade", error: f.error ?? "the answer could not be used" });
  return run;
}

const STEP_NAME: Record<HouseStep, string> = { layout: "floor plans", plan: "room sizes", interior: "interiors", facade: "facade" };
const list = (xs: string[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** One line for the studio on what Gemini did to the house New design built. */
export function houseNote(run: HouseRun): { ok: boolean; text: string; issues: string[] } {
  const cost = formatInr(run.records.reduce((s, r) => s + r.inr, 0));
  const calls = run.records.length;
  const issues = run.failed.map((f) => `${STEP_NAME[f.step][0].toUpperCase() + STEP_NAME[f.step].slice(1)}: ${f.error}`);
  if (!run.done.length) {
    const why = run.failed[0]?.error ?? "nothing came back";
    return { ok: false, text: `Gemini did not change this design (${why}). The engine's own plan is shown.${calls ? ` ${calls} calls, ${cost}.` : ""}`, issues };
  }
  const parts = run.done.map((d) => d === "interior" ? `interiors (${run.placed} pieces placed${run.leftOut ? `, ${run.leftOut} left out for lack of room` : ""})` : STEP_NAME[d]);
  const built = run.done.includes("layout") ? " It laid out every floor itself; the engine checked and drew them."
    : run.builtFrom === "gemini" ? " The engine built every floor from the sizes it chose." : " The engine built the floors from your brief.";
  return { ok: !run.failed.length, text: `Gemini designed the ${list(parts)}.${built} ${calls} calls, ${cost}.`, issues };
}

export { SCHEMA_VERSION };

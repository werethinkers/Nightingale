// Checks every answer before the engine uses it. Valid JSON is not enough: ids must exist, colours must be
// exact sRGB hex, sizes positive and in range, and every enum one the engine supports. Bad items are dropped
// and listed, so a partial answer still helps and the errors can drive a targeted repair.
import {
  FACADE_STYLES, FACADE_SURFACES, FINISHES, FURNITURE_KINDS, LIGHT_KINDS, LINKS, MATERIAL_CATEGORIES, PALETTE_ROLES, PLACEMENTS,
  PRODUCT_KINDS, ROOM_KINDS, STATUSES, ZONES, type Task,
} from "./contract";
import type { CellRoom, ElevationResult, Envelope, InteriorResult, LayoutResult, ObjectItem, PaletteItem, PlanningResult, RepairResult, RoomPlanItem } from "./contract";
import { normHex } from "./colour";

export type Ctx = { roomIds?: Set<string>; roomNames?: Set<string>; openingIds?: Set<string>; objectIds?: Set<string>; floors?: number[]; palette?: PaletteItem[] };
export type Checked<T> = { ok: boolean; status: string; errors: string[]; env: Envelope<T> | null };

const inList = (v: unknown, list: readonly string[]) => typeof v === "string" && list.includes(v);
const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Placements that must name a wall, and those that must name an object or opening. */
const NEEDS_OBJECT = new Set(["opposite_object", "facing_object", "beside_object", "parallel_to_object", "under_object"]);
const NEEDS_OPENING = new Set(["below_window", "near_window", "adjacent_to_opening"]);

function checkPalette(items: unknown, errors: string[], tag = "palette"): PaletteItem[] {
  const out: PaletteItem[] = [];
  const seen = new Set<string>();
  for (const c of Array.isArray(items) ? items : []) {
    const hex = typeof c?.hex === "string" ? normHex(c.hex) : null;
    if (!c?.id || seen.has(c.id)) { errors.push(`${tag}: missing or repeated id ${c?.id ?? ""}`); continue; }
    if (!hex) { errors.push(`${tag} ${c.id}: "${c?.hex}" is not a #RRGGBB colour`); continue; }
    if (!inList(c.role, PALETTE_ROLES)) { errors.push(`${tag} ${c.id}: unknown role ${c.role}`); continue; }
    const cat = inList(c.cat, MATERIAL_CATEGORIES) ? c.cat : "paint";
    if (cat !== c.cat) errors.push(`${tag} ${c.id}: unknown material category ${c.cat}, read as paint`);
    seen.add(c.id);
    out.push({ id: c.id, role: c.role, name: c.name, hex, cat, finish: inList(c.finish, FINISHES) ? c.finish : undefined, texture: c.texture });
  }
  return out;
}

function checkObject(o: ObjectItem, ctx: Ctx, palette: Set<string>, ids: Set<string>, errors: string[]): ObjectItem | null {
  const tag = `object ${o?.id ?? "?"}`;
  if (!o?.id) { errors.push("object without id"); return null; }
  if (!ctx.roomIds?.has(o.room)) { errors.push(`${tag}: unknown room ${o.room}`); return null; }
  if (!inList(o.kind, FURNITURE_KINDS)) { errors.push(`${tag}: unsupported kind ${o.kind}`); return null; }
  if (!inList(o.place, PLACEMENTS)) { errors.push(`${tag}: unsupported placement ${o.place}`); return null; }
  if (!num(o.w, 150, 6000) || !num(o.d, 150, 6000)) { errors.push(`${tag}: size ${o.w} × ${o.d} out of range`); return null; }
  const clean: ObjectItem = { ...o, w: Math.round(o.w), d: Math.round(o.d) };
  if (o.min_w !== undefined && !(num(o.min_w, 150, o.w))) { errors.push(`${tag}: smallest width ${o.min_w} is above the preferred width`); delete clean.min_w; }
  if (o.max_w !== undefined && !(num(o.max_w, o.w, 8000))) { errors.push(`${tag}: largest width ${o.max_w} is below the preferred width`); delete clean.max_w; }
  const wallOk = typeof o.wall === "string" && new RegExp(`^${o.room.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.[nsew]$`).test(o.wall);
  if (o.wall !== undefined && !wallOk) { errors.push(`${tag}: wall ${o.wall} is not a wall of ${o.room}`); delete clean.wall; }
  if (NEEDS_OBJECT.has(o.place) && !(o.ref && (ids.has(o.ref) || ctx.objectIds?.has(o.ref)))) { errors.push(`${tag}: ${o.place} refers to unknown object ${o.ref}`); delete clean.ref; }
  if (NEEDS_OPENING.has(o.place) && !(o.ref && ctx.openingIds?.has(o.ref))) { errors.push(`${tag}: ${o.place} refers to unknown opening ${o.ref}`); delete clean.ref; }
  if (o.c && !palette.has(o.c)) { errors.push(`${tag}: colour ${o.c} is not in the palette`); delete clean.c; }
  if (o.c2 && !palette.has(o.c2)) { errors.push(`${tag}: colour ${o.c2} is not in the palette`); delete clean.c2; }
  if (o.alt !== undefined && !inList(o.alt, PLACEMENTS)) delete clean.alt;
  return clean;
}

function checkRoom(r: RoomPlanItem, ctx: Ctx, errors: string[]): RoomPlanItem | null {
  const tag = `room ${r?.name ?? "?"}`;
  if (!r?.name) { errors.push("room without a name"); return null; }
  if (ctx.roomNames && !ctx.roomNames.has(norm(r.name))) { errors.push(`${tag}: not a room in this design`); return null; }
  if (ctx.floors && !ctx.floors.includes(r.floor)) { errors.push(`${tag}: floor ${r.floor} does not exist`); return null; }
  if (![r.pref_w, r.pref_d, r.min_w, r.min_d].every((v) => num(v, 600, 30000))) { errors.push(`${tag}: sizes missing or out of range`); return null; }
  const clean = { ...r };
  if (r.min_w > r.pref_w || r.min_d > r.pref_d) { errors.push(`${tag}: minimum is above the preferred size`); clean.min_w = Math.min(r.min_w, r.pref_w); clean.min_d = Math.min(r.min_d, r.pref_d); }
  if (r.max_w !== undefined && r.max_w < r.pref_w) { errors.push(`${tag}: maximum width below the preferred`); delete clean.max_w; }
  if (r.max_d !== undefined && r.max_d < r.pref_d) { errors.push(`${tag}: maximum depth below the preferred`); delete clean.max_d; }
  if (!inList(r.zone, ZONES)) clean.zone = "public";
  return clean;
}

export function validate<T>(task: Task, raw: unknown, ctx: Ctx = {}): Checked<T> {
  const errors: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j = raw as any;
  if (!j || typeof j !== "object") return { ok: false, status: "invalid", errors: ["not a JSON object"], env: null };
  if (j.task !== undefined && j.task !== task && !(task === "repair" && j.task === "targeted_repair")) errors.push(`answered task ${j.task}, asked ${task}`);
  if (!inList(j.status, STATUSES)) errors.push(`unknown status ${j.status}`);
  if (!j.result || typeof j.result !== "object") return { ok: false, status: j.status ?? "invalid", errors: [...errors, "no result"], env: null };
  let result: unknown = j.result;

  if (task === "refine_brief") {
    const p=j.result;
    const clean=(v:unknown)=>typeof v==="string" ? v.replace(/\s+/g," ").trim().slice(0,500) : "";
    const list=(v:unknown,limit:number)=>Array.isArray(v) ? v.map(clean).filter(Boolean).slice(0,limit) : [];
    if (j.task!==task || !clean(p.summary) || errors.length)
      return {ok:false,status:"invalid",errors:[...errors,"Invalid brief review"],env:null};
    result={summary:clean(p.summary),questions:list(p.questions,2),suggestions:list(p.suggestions,3),evidence:list(p.evidence,8)};
  } else if (task === "layout") {
    const p = j.result as LayoutResult;
    const run = (xs: unknown, what: string) => {
      const v = (Array.isArray(xs) ? xs : []).map(Number).filter((n) => Number.isFinite(n) && n > 0).map(Math.round);
      if (v.length < 2) errors.push(`grid: ${what} needs at least two positive lengths`);
      if (v.length > 16) errors.push(`grid: ${v.length} ${what} is more than the 16 allowed`);
      return v.slice(0, 16);
    };
    const cols = run(p.grid?.cols, "columns"), rows = run(p.grid?.rows, "rows");
    const floors = (Array.isArray(p.floors) ? p.floors : []).flatMap((f) => {
      const floor = Math.round(Number(f?.floor));
      if (!Number.isFinite(floor) || (ctx.floors && !ctx.floors.includes(floor))) { errors.push(`floor ${f?.floor} does not exist`); return []; }
      const rooms = (Array.isArray(f.rooms) ? f.rooms : []).flatMap((r: CellRoom) => {
        const tag = `${r?.name ?? "?"} on floor ${floor}`;
        if (!r?.name || typeof r.name !== "string") { errors.push(`a room on floor ${floor} has no name`); return []; }
        if (!inList(r.kind, ROOM_KINDS)) { errors.push(`${tag}: unknown kind ${r.kind}`); return []; }
        const c0 = Math.round(Number(r.c0)), r0 = Math.round(Number(r.r0)), c1 = Math.round(Number(r.c1)), r1 = Math.round(Number(r.r1));
        if (![c0, r0, c1, r1].every(Number.isFinite)) { errors.push(`${tag}: cells are not whole numbers`); return []; }
        if (c1 <= c0 || r1 <= r0) { errors.push(`${tag}: empty cell block ${c0},${r0} to ${c1},${r1}`); return []; }
        if (c0 < 0 || r0 < 0 || c1 > cols.length || r1 > rows.length) { errors.push(`${tag}: cells ${c0},${r0} to ${c1},${r1} fall outside the ${cols.length} × ${rows.length} grid`); return []; }
        return [{ name: r.name.trim(), kind: r.kind, c0, r0, c1, r1, why: r.why }];
      });
      if (!rooms.length) { errors.push(`floor ${floor} has no rooms the engine can read`); return []; }
      return [{ floor, rooms }];
    });
    const links = (Array.isArray(p.links) ? p.links : []).filter((l) => l?.a && l?.b && inList(l.how, LINKS));
    result = { concept: String(p.concept ?? ""), grid: { cols, rows }, floors, links };
  } else if (task === "planning") {
    const p = j.result as PlanningResult;
    const rooms = (Array.isArray(p.rooms) ? p.rooms : []).map((r) => checkRoom(r, ctx, errors)).filter((r): r is RoomPlanItem => !!r);
    const links = (Array.isArray(p.links) ? p.links : []).filter((l) => {
      const ok = l?.a && l?.b && inList(l.how, LINKS) && (!ctx.roomNames || (ctx.roomNames.has(norm(l.a)) && ctx.roomNames.has(norm(l.b))));
      if (!ok) errors.push(`link ${l?.a} – ${l?.b}: unknown room or relation`);
      return ok;
    });
    if (!p.vertical || !Array.isArray(p.vertical.floors)) errors.push("no vertical strategy");
    result = { concept: String(p.concept ?? ""), vertical: p.vertical ?? { strategy: "", floors: [] }, rooms, links };
  } else if (task === "interior") {
    const p = j.result as InteriorResult;
    const palette = checkPalette([...(ctx.palette ?? []), ...(Array.isArray(p.palette) ? p.palette.filter((c) => !ctx.palette?.some((x) => x.id === c?.id)) : [])], errors);
    const pal = new Set(palette.map((c) => c.id));
    const surfaces = (Array.isArray(p.surfaces) ? p.surfaces : []).filter((s) => {
      const m = typeof s?.s === "string" ? /^(.+)\.(walls|floor|ceiling|n|s|e|w)$/.exec(s.s) : null;
      const ok = !!m && !!ctx.roomIds?.has(m[1]) && pal.has(s.c);
      if (!ok) errors.push(`surface ${s?.s}: unknown surface or colour ${s?.c}`);
      return ok;
    });
    const ids = new Set<string>((Array.isArray(p.objects) ? p.objects : []).map((o) => o?.id).filter(Boolean));
    const objects = (Array.isArray(p.objects) ? p.objects : []).map((o) => checkObject(o, ctx, pal, ids, errors)).filter((o): o is ObjectItem => !!o);
    const lights = (Array.isArray(p.lights) ? p.lights : []).filter((l) => {
      const ok = ctx.roomIds?.has(l?.room) && inList(l.kind, LIGHT_KINDS) && num(l.n, 1, 24) && num(l.k, 1800, 6500) && (l.lm === undefined || num(l.lm, 50, 10000));
      if (!ok) errors.push(`light in ${l?.room}: unknown room, kind, count or kelvin (${l?.kind}, ${l?.n}, ${l?.k} K)`);
      return ok;
    });
    const products = (Array.isArray(p.products) ? p.products : []).filter((x) => {
      const ok = ctx.roomIds?.has(x?.room) && inList(x.cat, PRODUCT_KINDS) && num(x.n, 1, 10);
      if (!ok) errors.push(`product ${x?.cat} in ${x?.room}: unknown room, category or quantity`);
      return ok;
    });
    result = { palette, surfaces, objects, lights, products };
  } else if (task === "elevation") {
    const p = j.result as ElevationResult;
    const palette = checkPalette(p.palette, errors);
    const pal = new Set(palette.map((c) => c.id));
    if (!inList(p.style, FACADE_STYLES)) errors.push(`unsupported facade style ${p.style}`);
    const surfaces = (Array.isArray(p.surfaces) ? p.surfaces : []).filter((s) => {
      const ok = inList(s?.s, FACADE_SURFACES) && pal.has(s.c);
      if (!ok) errors.push(`facade surface ${s?.s}: unknown surface or colour ${s?.c}`);
      return ok;
    });
    const frames = (Array.isArray(p.frames) ? p.frames : []).filter((f) => {
      const ok = ctx.openingIds?.has(f?.o) && pal.has(f.c);
      if (!ok) errors.push(`window frame ${f?.o}: unknown opening or colour`);
      return ok;
    });
    const lighting = (Array.isArray(p.lighting) ? p.lighting : []).filter((l) => num(l?.k, 1800, 6500));
    result = { style: inList(p.style, FACADE_STYLES) ? p.style : FACADE_STYLES[0], palette, surfaces, frames, lighting,
      language: typeof p.language === "string" ? p.language.slice(0,300) : undefined,
      elements: Array.isArray(p.elements) ? p.elements.filter(e => e && typeof e === "object").slice(0,24) : [] };
  } else {
    const p = j.result as RepairResult;
    const pal = new Set((ctx.palette ?? []).map((c) => c.id));
    const ids = new Set<string>((p.objects ?? []).map((o) => o?.id).filter(Boolean));
    result = {
      objects: (Array.isArray(p.objects) ? p.objects : []).map((o) => checkObject(o, ctx, pal, ids, errors)).filter(Boolean),
      rooms: (Array.isArray(p.rooms) ? p.rooms : []).map((r) => checkRoom(r, ctx, errors)).filter(Boolean),
      note: p.note,
    };
  }

  // an answer with nothing the engine can use is not applied at all
  const r = result as { rooms?: unknown[]; objects?: unknown[]; surfaces?: unknown[]; lights?: unknown[]; style?: string; floors?: unknown[]; grid?: { cols: number[] } };
  const empty = task === "layout" ? !r.floors?.length || !r.grid?.cols.length
    : task === "planning" ? !r.rooms?.length
    : task === "interior" ? !r.objects?.length && !r.surfaces?.length && !r.lights?.length
    : task === "elevation" ? !r.surfaces?.length && !inList((j.result as ElevationResult).style, FACADE_STYLES) : false;
  if (empty) return { ok: false, status: j.status ?? "invalid", errors: [...errors, "the answer had nothing the engine can use"], env: null };
  const env: Envelope<T> = {
    schema_version: String(j.schema_version ?? ""), task, project_id: j.project_id, status: inList(j.status, STATUSES) ? j.status : "partial", result: result as T,
    recommendations: (Array.isArray(j.recommendations) ? j.recommendations : []).filter((r: { text?: string }) => typeof r?.text === "string").slice(0, 12),
    conflicts: (Array.isArray(j.conflicts) ? j.conflicts : []).filter((c: { text?: string }) => typeof c?.text === "string").slice(0, 12),
    unsupported: (Array.isArray(j.unsupported) ? j.unsupported : []).filter((u: unknown) => typeof u === "string").slice(0, 12),
  };
  return { ok: errors.length === 0, status: env.status, errors, env };
}

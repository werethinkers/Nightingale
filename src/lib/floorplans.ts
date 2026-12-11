// Floor plans the client already has (one per floor, or one DWG holding every floor) placed on
// their floors and stacked into a model. A DWG/DXF floor gets its rooms found from the wall layer;
// an image floor is scaled from one measurement and traced in the studio. Floors line up on the
// top-left corner of their walls, so a stair drawn in the same place sits in the same place.
import { type CadData, type Plan, migrate, addOpening } from "./plan";
import { roomsFromCad } from "./dxf";
import { splitViews } from "./cad";
import { levelName, MAX_FLOORS } from "./generator";

export type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
export type FloorFile =
  | { kind: "image"; name: string; src: string; pxW: number; pxH: number }
  | { kind: "cad"; name: string; cad: CadData; view?: Bounds; viewName?: string }
  | { kind: "same" };

/** Which floor a file or drawing name points to (0 = ground), or null when it doesn't say. */
export function floorHint(name: string): number | null {
  const n = ` ${name.toLowerCase().replace(/[_\-.]+/g, " ")} `;
  if (/\b(terrace|roof|elevation|section|site|front view|side view)\b/.test(n)) return null;
  if (/\b(ground|gf|g f|stilt|parking floor|lower)\b/.test(n) || /\bg\s*\+?\s*0\b/.test(n)) return 0;
  const words: [RegExp, number][] = [
    [/\b(first|1st|ff|f f)\b|\bfloor\s*1\b|\bg\s*\+\s*1\b|\bl\s*1\b/, 1],
    [/\b(second|2nd|sf|s f)\b|\bfloor\s*2\b|\bg\s*\+\s*2\b|\bl\s*2\b/, 2],
    [/\b(third|3rd)\b|\bfloor\s*3\b|\bg\s*\+\s*3\b|\bl\s*3\b/, 3],
    [/\b(fourth|4th)\b|\bfloor\s*4\b|\bg\s*\+\s*4\b|\bl\s*4\b/, 4],
  ];
  for (const [re, i] of words) if (re.test(n)) return i;
  return null;
}

/** Is this drawing a floor plan (not an elevation, section, site or roof plan)? */
export const isFloorDrawing = (name: string) => !/elevation|section|site|roof|terrace|detail|schedule/i.test(name);

/** The floor plans inside one DWG/DXF: each separate drawing on the sheet, ground floor first. */
export function cadFloors(cad: CadData, fileName: string): FloorFile[] {
  const views = splitViews(cad);
  if (views.length < 2) return [{ kind: "cad", name: fileName, cad }];
  const plans = views.filter((v) => isFloorDrawing(v.name));
  const use = plans.length ? plans : views;
  // drawings that name their floor go there; the rest keep their left-to-right order
  const order = use.map((v, i) => ({ v, i, h: floorHint(v.name) }))
    .sort((a, b) => (a.h ?? 99) - (b.h ?? 99) || a.i - b.i);
  return order.map(({ v }) => ({ kind: "cad", name: fileName, cad, view: { minX: v.minX, maxX: v.maxX, minY: v.minY, maxY: v.maxY }, viewName: v.name }));
}

/**
 * Put incoming files into the empty floor slots: a file whose name says its floor goes there if that
 * slot is free, the rest fill the free slots from the ground up. Returns the new slots (grown up to
 * G+4 if there are more files than floors) and any files left over.
 */
export function placeFiles(slots: (FloorFile | null)[], files: FloorFile[]): { slots: (FloorFile | null)[]; leftover: FloorFile[] } {
  const out = [...slots];
  const name = (f: FloorFile) => (f.kind === "cad" ? f.viewName ?? f.name : f.kind === "image" ? f.name : "");
  const rest: FloorFile[] = [];
  for (const f of files) {
    const h = floorHint(name(f));
    if (h != null && h < MAX_FLOORS) {
      while (out.length <= h) out.push(null);
      if (!out[h]) { out[h] = f; continue; }
    }
    rest.push(f);
  }
  const leftover: FloorFile[] = [];
  for (const f of rest) {
    let i = out.findIndex((s) => !s);
    if (i < 0 && out.length < MAX_FLOORS) { out.push(null); i = out.length - 1; }
    if (i < 0) leftover.push(f); else out[i] = f;
  }
  return { slots: out, leftover };
}

/** Swap two floors. A "same as the floor below" can't end up on the ground floor. */
export function swapFloors(slots: (FloorFile | null)[], a: number, b: number): (FloorFile | null)[] {
  if (a === b || a < 0 || b < 0 || a >= slots.length || b >= slots.length) return slots;
  const out = [...slots];
  [out[a], out[b]] = [out[b], out[a]];
  if (out[0]?.kind === "same") return slots;
  return out;
}

/** The drawing cut down to one view, its walls' top-left corner moved to (pad, pad). */
export function cropCad(cad: CadData, view?: Bounds, pad = 600): CadData {
  const b = view ?? { minX: cad.bounds.minX, maxX: cad.bounds.maxX, minY: cad.bounds.minY, maxY: cad.bounds.maxY };
  const tol = 1;
  const inB = (x: number, y: number) => x >= b.minX - tol && x <= b.maxX + tol && y >= b.minY - tol && y <= b.maxY + tol;
  const walls = new Set(cad.layers.map((l, i) => (l.isWall ? i : -1)).filter((i) => i >= 0));
  const kept: number[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < cad.segs.length; i += 5) {
    const [ax, ay, bx, by, layer] = cad.segs.slice(i, i + 5);
    if (!inB(ax, ay) || !inB(bx, by)) continue;
    kept.push(ax, ay, bx, by, layer);
    if (!walls.size || walls.has(layer)) { x0 = Math.min(x0, ax, bx); y0 = Math.min(y0, ay, by); x1 = Math.max(x1, ax, bx); y1 = Math.max(y1, ay, by); }
  }
  if (!Number.isFinite(x0)) { x0 = b.minX; y0 = b.minY; x1 = b.maxX; y1 = b.maxY; }
  const dx = pad - x0, dy = pad - y0;
  const segs = kept.map((v, i) => (i % 5 === 0 || i % 5 === 2 ? v + dx : i % 5 === 1 || i % 5 === 3 ? v + dy : v));
  const texts = cad.texts.filter((t) => inB(t.x, t.y)).map((t) => ({ ...t, x: t.x + dx, y: t.y + dy }));
  return { ...cad, segs, texts, bounds: { minX: 0, minY: 0, maxX: x1 - x0 + 2 * pad, maxY: y1 - y0 + 2 * pad } };
}

export type FloorResult = { level: string; source: string; rooms: number; ready: boolean; note: string };

function buildOne(f: FloorFile, i: number, opts: { name: string; mmPerPx: number | null; wallHeight: number }, below?: FloorResult, belowPlan?: Plan): { plan: Plan | null; result: FloorResult } {
  const level = levelName(i);
  const name = opts.name ? `${opts.name} · ${level}` : level;
  if (f.kind === "same") {
    if (!belowPlan && !below) return { plan: null, result: { level, source: "Same as the floor below", rooms: 0, ready: false, note: "There is no floor below to copy." } };
    const plan = belowPlan ? { ...(JSON.parse(JSON.stringify(belowPlan)) as Plan), name, notes: [`Same layout as the ${levelName(i - 1).toLowerCase()}. Change anything here without touching the floor below.`] } : null;
    const rooms = belowPlan?.rooms.length ?? below?.rooms ?? 0;
    return { plan, result: { level, source: "Same as the floor below", rooms, ready: below?.ready ?? rooms > 0, note: rooms ? `${rooms} rooms, copied from the floor below` : "Copied from the floor below" } };
  }
  if (f.kind === "cad") {
    const cad = cropCad(f.cad, f.view);
    const res = roomsFromCad(cad);
    const source = f.viewName ? `${f.viewName} in ${f.name}` : f.name;
    const plan = migrate({ version: 1, name, width: cad.bounds.maxX, height: cad.bounds.maxY, wallHeight: opts.wallHeight, rooms: [], furniture: [], cad, notes: [] });
    if (res.rooms.length) {
      plan.rooms = res.rooms;
      const xs = res.rooms.flatMap((r) => [r.x, r.x + r.w]), ys = res.rooms.flatMap((r) => [r.y, r.y + r.h]);
      plan.footprint = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      for (const d of res.doors) { const o = addOpening(plan, d.roomId, "door", d.side, d.width, d.offset); if (o) plan.openings.push(o); }
      plan.notes = [`${level}: found ${res.rooms.length} rooms and ${res.doors.length} doorways in the wall layer of ${source}. Check the names and sizes.`, ...res.warnings];
    } else {
      plan.notes = [`${level}: no closed rooms were found in ${source}. Use “Turn walls into rooms” or draw the rooms over the drawing.`, ...res.warnings];
    }
    const n = res.rooms.length;
    return { plan, result: { level, source, rooms: n, ready: n > 0, note: n ? `${n} rooms found, ready in 3D` : "No closed rooms found, draw them over the drawing" } };
  }
  const k = opts.mmPerPx ?? 10;
  const w = f.pxW * k, h = f.pxH * k;
  const plan = migrate({ version: 1, name, width: w, height: h, wallHeight: opts.wallHeight, rooms: [], furniture: [],
    underlay: { src: f.src, x: 0, y: 0, w, h, opacity: 0.8 },
    notes: [opts.mmPerPx
      ? `${level}: scaled from your measurement. Use “Draw room” to trace each room over the plan, then switch to 3D.`
      : `${level}: set the scale first. Click two points of a known length (for example the plot edge), then enter that length. Then trace each room.`] });
  return { plan, result: { level, source: f.name, rooms: 0, ready: false, note: opts.mmPerPx ? "Scaled, trace the rooms in the studio" : "Set the scale, then trace the rooms" } };
}

/** Build one plan per floor, ground first. Every slot must hold a file. */
export function buildFloorLevels(slots: (FloorFile | null)[], opts: { name: string; mmPerPx: number | null; wallHeight: number }): { levels: Plan[]; results: FloorResult[] } {
  const levels: Plan[] = [], results: FloorResult[] = [];
  slots.forEach((f, i) => {
    if (!f) throw new Error(`${levelName(i)} has no plan yet.`);
    const { plan, result } = buildOne(f, i, opts, results[i - 1], levels[i - 1]);
    if (!plan) throw new Error(result.note);
    levels.push(plan); results.push(result);
  });
  return { levels, results };
}

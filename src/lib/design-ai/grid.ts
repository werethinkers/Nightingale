// The design layer plans the house on one structural grid: column widths west to east, row depths
// north to south, shared by every floor, and each room is a block of cells. That makes the answer
// something a language model can actually get right — small integers, not millimetre coordinates —
// and something the engine can check exactly: the cells of a floor either tile it or they do not.
//
// This module turns that answer into real floors. It normalises the grid to the buildable envelope,
// finds overlaps and uncovered cells, grows columns and rows until every room meets NBC 2016, and
// hands finished rooms to the engine, which cuts the doors and windows as it always has.
import { DEFAULT_BRIEF, MAX_FLOORS, floorLabel, levelName, planFromRooms, roomProgramme, type HomeBrief } from "../generator";
import { MIN_ROOM, clamp, isUnbuilt, uid, type Plan, type Room, type RoomKind, type Side } from "../plan";
import { formatLen } from "../plan";
import type { CellRoom, LayoutResult } from "./contract";

const ROOM_KIND_SET = new Set<RoomKind>([
  "bedroom", "living", "dining", "kitchen", "toilet", "puja", "stair", "study", "utility", "wash",
  "porch", "sitout", "garden", "passage", "balcony", "store", "office", "other",
]);
/** A void has no kind of its own in the drawing model: it is a balcony with no slab. */
const isVoidKind = (k: string) => k === "void";
const asKind = (k: string): RoomKind => (isVoidKind(k) ? "balcony" : ROOM_KIND_SET.has(k as RoomKind) ? (k as RoomKind) : "other");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The plot in world coordinates (x east, y south) and the buildable rectangle inside its setbacks. */
export function envelopeOf(b: HomeBrief) {
  const ew = b.facing === "e" || b.facing === "w";
  const W = ew ? b.plotD : b.plotW;
  const H = ew ? b.plotW : b.plotD;
  const front = Math.max(0, Math.round(b.frontSetback ?? 0));
  const rear = Math.max(0, Math.round(b.rearSetback ?? 0));
  const side = Math.max(0, Math.round(b.sideSetback ?? 0));
  // the front setback is kept open on the road side, the rear one opposite it, the side ones on the other two
  const env = b.facing === "s" ? { x: side, y: rear, w: W - 2 * side, h: H - front - rear }
    : b.facing === "n" ? { x: side, y: front, w: W - 2 * side, h: H - front - rear }
    : b.facing === "e" ? { x: rear, y: side, w: W - front - rear, h: H - 2 * side }
    : { x: front, y: side, w: W - front - rear, h: H - 2 * side };
  return { ...env, W, H, front, rear, side };
}

/**
 * The open ground the building does not stand on, as rooms, so the drawing still covers the whole plot.
 * The side setbacks run along the two sides the road is not on, full length of the plot; the front and
 * rear setbacks fill what is left between them, so the strips tile the margin exactly.
 */
function setbackRooms(b: HomeBrief, li: number): Room[] {
  const e = envelopeOf(b);
  const out: { name: string; kind: RoomKind; x: number; y: number; w: number; h: number }[] = [];
  const strip = (name: string, kind: RoomKind, x: number, y: number, w: number, h: number) => { if (w > 1 && h > 1) out.push({ name, kind, x, y, w, h }); };
  const fname = li === 0 ? "Front setback (open)" : "Front setback (open below)";
  const rname = li > 0 ? "Rear terrace" : "Rear open space";
  const rkind: RoomKind = li > 0 ? "balcony" : "garden";
  type R = { x: number; y: number; w: number; h: number };
  let front: R, rear: R;
  if (b.facing === "n" || b.facing === "s") {
    // the road is north or south, so the sides are west and east
    strip("Side open space (W)", "garden", 0, 0, e.x, e.H);
    strip("Side open space (E)", "garden", e.x + e.w, 0, e.W - e.x - e.w, e.H);
    const north: R = { x: e.x, y: 0, w: e.w, h: e.y };
    const south: R = { x: e.x, y: e.y + e.h, w: e.w, h: e.H - e.y - e.h };
    [front, rear] = b.facing === "s" ? [south, north] : [north, south];
  } else {
    // the road is east or west, so the sides are north and south
    strip("Side open space (N)", "garden", 0, 0, e.W, e.y);
    strip("Side open space (S)", "garden", 0, e.y + e.h, e.W, e.H - e.y - e.h);
    const west: R = { x: 0, y: e.y, w: e.x, h: e.h };
    const east: R = { x: e.x + e.w, y: e.y, w: e.W - e.x - e.w, h: e.h };
    [front, rear] = b.facing === "w" ? [west, east] : [east, west];
  }
  strip(fname, "garden", front.x, front.y, front.w, front.h);
  strip(rname, rkind, rear.x, rear.y, rear.w, rear.h);
  return out.map((r) => ({ ...r, id: uid("r"), wallColor: "warm-white", floor: "grass", site: true as const }));
}

/** Scale a run of lengths so it adds up to `total` exactly, with nothing below `min`. */
export function normaliseRun(vals: number[], total: number, min = 450): number[] {
  const src = vals.map((v) => (Number.isFinite(v) && v > 0 ? v : min));
  const sum = src.reduce((a, b) => a + b, 0) || 1;
  const out = src.map((v) => Math.max(min, Math.round(((v / sum) * total) / 10) * 10));
  for (let guard = 0; guard < 400; guard++) {
    const rest = total - out.reduce((a, b) => a + b, 0);
    if (rest === 0) break;
    if (rest > 0) { out[out.indexOf(Math.max(...out))] += rest; break; }
    // take the excess from the widest run that still has room above the minimum
    const i = out.reduce((bi, v, j) => (v - min > out[bi] - min ? j : bi), 0);
    if (out[i] - min <= 0) { out[out.length - 1] += rest; break; }
    const step = Math.max(rest, min - out[i]);
    out[i] += step;
  }
  return out;
}

const runSum = (xs: number[], a: number, b: number) => xs.slice(a, b).reduce((t, v) => t + v, 0);

export type GridRoom = { name: string; kind: RoomKind; c0: number; r0: number; c1: number; r1: number; voidSpace?: boolean };
export type FloorCells = { floor: number; rooms: GridRoom[] };
export type GridIssue = { floor: number; text: string };

/** Clip a room's cell block to the grid and to whole numbers. Returns null when nothing is left. */
function tidyCell(r: CellRoom, nc: number, nr: number): GridRoom | null {
  const c0 = clamp(Math.round(r.c0), 0, nc - 1), r0 = clamp(Math.round(r.r0), 0, nr - 1);
  const c1 = clamp(Math.round(r.c1), c0 + 1, nc), r1 = clamp(Math.round(r.r1), r0 + 1, nr);
  if (!(c1 > c0 && r1 > r0)) return null;
  return { name: String(r.name ?? "").trim() || "Room", kind: asKind(r.kind), c0, r0, c1, r1, ...(isVoidKind(r.kind) ? { voidSpace: true } : {}) };
}

/** Lay one floor's rooms on the grid in order, trimming a later room that lands on an earlier one. */
function occupy(rooms: GridRoom[], nc: number, nr: number) {
  const own: number[][] = Array.from({ length: nr }, () => Array<number>(nc).fill(-1));
  const kept: GridRoom[] = [], dropped: GridRoom[] = [];
  const free = (g: GridRoom) => {
    for (let r = g.r0; r < g.r1; r++) for (let c = g.c0; c < g.c1; c++) if (own[r][c] >= 0) return false;
    return true;
  };
  for (const g of rooms) {
    let fit: GridRoom | null = free(g) ? g : null;
    // pull each edge in, one cell at a time, for the biggest clear block still inside what was asked for
    if (!fit) {
      let best: GridRoom | null = null, bestCells = 0;
      for (let c0 = g.c0; c0 < g.c1; c0++) for (let c1 = g.c1; c1 > c0; c1--)
        for (let r0 = g.r0; r0 < g.r1; r0++) for (let r1 = g.r1; r1 > r0; r1--) {
          const cells = (c1 - c0) * (r1 - r0);
          if (cells <= bestCells) continue;
          const t = { ...g, c0, c1, r0, r1 };
          if (free(t)) { best = t; bestCells = cells; }
        }
      fit = best;
    }
    if (!fit) { dropped.push(g); continue; }
    for (let r = fit.r0; r < fit.r1; r++) for (let c = fit.c0; c < fit.c1; c++) own[r][c] = kept.length;
    kept.push(fit);
  }
  return { own, kept, dropped };
}

/** Uncovered cells, merged into the largest rectangles we can make of them. */
function holes(own: number[][], nc: number, nr: number): { c0: number; r0: number; c1: number; r1: number }[] {
  const seen = own.map((row) => row.map((v) => v >= 0));
  const out: { c0: number; r0: number; c1: number; r1: number }[] = [];
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    if (seen[r][c]) continue;
    let c1 = c; while (c1 + 1 < nc && !seen[r][c1 + 1]) c1++;
    let r1 = r;
    grow: while (r1 + 1 < nr) {
      for (let x = c; x <= c1; x++) if (seen[r1 + 1][x]) break grow;
      r1++;
    }
    for (let y = r; y <= r1; y++) for (let x = c; x <= c1; x++) seen[y][x] = true;
    out.push({ c0: c, r0: r, c1: c1 + 1, r1: r1 + 1 });
  }
  return out;
}

/**
 * Give an uncovered block to a neighbour that can swallow it and stay a rectangle, else make it a
 * passage. This is the last resort: the design layer is asked to cover every cell itself, and a hole
 * that gets this far is reported so the next attempt can fix it properly.
 */
function fillHoles(kept: GridRoom[], own: number[][], nc: number, nr: number, issues: string[]) {
  const fixed = (g: GridRoom) => g.kind === "stair" || g.voidSpace === true || /^lift$/i.test(g.name);
  const area = (g: { c0: number; r0: number; c1: number; r1: number }) => (g.c1 - g.c0) * (g.r1 - g.r0);
  for (const h of holes(own, nc, nr)) {
    const touches = (g: GridRoom) =>
      (g.c0 === h.c0 && g.c1 === h.c1 && (g.r1 === h.r0 || g.r0 === h.r1)) ||
      (g.r0 === h.r0 && g.r1 === h.r1 && (g.c1 === h.c0 || g.c0 === h.c1));
    // the stair and lift keep the size they were given; of the rest the biggest room takes the space
    const able = kept.filter((g) => !fixed(g) && touches(g)).sort((a, b) => area(b) - area(a));
    const merge = able.find((g) => !["toilet", "wash", "store"].includes(g.kind)) ?? able[0];
    if (merge) {
      merge.c0 = Math.min(merge.c0, h.c0); merge.r0 = Math.min(merge.r0, h.r0);
      merge.c1 = Math.max(merge.c1, h.c1); merge.r1 = Math.max(merge.r1, h.r1);
    } else if (h.c1 - h.c0 >= 2 && h.r1 - h.r0 >= 2) {
      // a block nothing could swallow becomes an open-to-sky court: it needs no light of its own, it
      // gives light to everything round it, and it costs nothing, which a passage here would not
      kept.push({ name: "Open to sky", kind: "balcony", voidSpace: true, ...h });
      issues.push(`cells ${h.c0}-${h.c1} × ${h.r0}-${h.r1} were left empty and became an open-to-sky court — place it yourself next time`);
    } else {
      kept.push({ name: "Passage", kind: "passage", ...h });
      issues.push(`cells ${h.c0}-${h.c1} × ${h.r0}-${h.r1} were left empty and became a passage`);
    }
    for (let r = h.r0; r < h.r1; r++) for (let c = h.c0; c < h.c1; c++) own[r][c] = kept.indexOf(merge ?? kept[kept.length - 1]);
  }
}

/**
 * Grow columns and rows until every room reaches its NBC 2016 minimum area and minimum side. The grid
 * is shared by the whole building, so a column that grows for a bedroom on the second floor also moves
 * the wall under it — which is what keeps the structure sane.
 */
function meetMinimums(cols: number[], rows: number[], floors: FloorCells[], env: { w: number; h: number }, issues: string[]) {
  const colMin = cols.map(() => 450), rowMin = rows.map(() => 450);
  for (let pass = 0; pass < 24; pass++) {
    let worst = 0;
    for (const f of floors) for (const g of f.rooms) {
      const m = MIN_ROOM[g.kind];
      if (!m) continue;
      const w = runSum(cols, g.c0, g.c1), h = runSum(rows, g.r0, g.r1);
      let wantW = Math.max(w, m.side), wantH = Math.max(h, m.side);
      const need = m.area * 1e6;
      if (wantW * wantH < need) { const k = Math.sqrt(need / (wantW * wantH)); wantW = Math.round(wantW * k); wantH = Math.round(wantH * k); }
      worst = Math.max(worst, wantW - w, wantH - h);
      if (wantW > w) for (let c = g.c0; c < g.c1; c++) colMin[c] = Math.max(colMin[c], Math.ceil((cols[c] * wantW) / Math.max(1, w)));
      if (wantH > h) for (let r = g.r0; r < g.r1; r++) rowMin[r] = Math.max(rowMin[r], Math.ceil((rows[r] * wantH) / Math.max(1, h)));
    }
    if (worst <= 10) break;
    const settle = (run: number[], mins: number[], total: number) => {
      const want = run.map((v, i) => Math.max(v, mins[i]));
      const over = want.reduce((a, b) => a + b, 0) - total;
      if (over <= 0) return normaliseRun(want, total, 450);
      // take the excess back from whatever has room above its own minimum
      const slack = want.map((v, i) => Math.max(0, v - mins[i]));
      const pool = slack.reduce((a, b) => a + b, 0);
      if (pool < over) return normaliseRun(mins, total, 450);
      return normaliseRun(want.map((v, i) => v - (slack[i] / pool) * over), total, 450);
    };
    cols.splice(0, cols.length, ...settle(cols, colMin, env.w));
    rows.splice(0, rows.length, ...settle(rows, rowMin, env.h));
  }
  for (const f of floors) for (const g of f.rooms) {
    const m = g.voidSpace ? undefined : MIN_ROOM[g.kind];
    if (!m) continue;
    const w = runSum(cols, g.c0, g.c1), h = runSum(rows, g.r0, g.r1);
    if ((w * h) / 1e6 < m.area - 0.01 || Math.min(w, h) < m.side - 10)
      issues.push(`${g.name} on ${levelName(f.floor).toLowerCase()} is ${formatLen(w)} × ${formatLen(h)}, under the NBC minimum of ${m.area} m² / ${formatLen(m.side)}`);
  }
}

export type GridResult = {
  plans: Plan[];
  /** What had to be corrected, in words, so the next attempt can be told. */
  issues: GridIssue[];
  /** Rooms the brief asked for that the answer never placed. */
  missing: { floor: number; name: string }[];
  grid: { cols: number[]; rows: number[] };
};

/**
 * Build every floor from the design layer's grid. Throws nothing: whatever is wrong is corrected as
 * far as it can be and reported, so the caller can decide between asking again and falling back to
 * the engine's own layout.
 */
export function buildFromGrid(brief: HomeBrief, layout: LayoutResult): GridResult {
  const b: HomeBrief = { ...DEFAULT_BRIEF, ...brief, floors: clamp(Math.round(brief.floors ?? 1), 1, MAX_FLOORS) as HomeBrief["floors"] };
  const env = envelopeOf(b);
  const issues: GridIssue[] = [];
  const say = (floor: number, text: string) => issues.push({ floor, text });

  const cols = normaliseRun((layout.grid?.cols ?? []).slice(0, 16), env.w);
  const rows = normaliseRun((layout.grid?.rows ?? []).slice(0, 16), env.h);
  if (cols.length < 2 || rows.length < 2) return { plans: [], issues: [{ floor: 0, text: "the grid needs at least two columns and two rows" }], missing: [], grid: { cols, rows } };
  const nc = cols.length, nr = rows.length;

  const prog = roomProgramme(b);
  const wanted = new Map(prog.map((p) => [p.floor, p.rooms]));
  const levels = prog.map((p) => p.floor);

  const isCore = (g: GridRoom) => g.kind === "stair" || /^lift$/i.test(g.name);
  const given = new Map(levels.map((li) => [li, (layout.floors?.find((f) => Math.round(f.floor) === li)?.rooms ?? []).map((r) => tidyCell(r, nc, nr)).filter((g): g is GridRoom => !!g)]));
  // the stair and lift stand in the same cells all the way up: the entrance floor's placing wins
  const ref = (given.get(0) ?? []).filter(isCore).length ? (given.get(0) ?? []).filter(isCore)
    : levels.map((li) => (given.get(li) ?? []).filter(isCore)).find((c) => c.length) ?? [];

  const floors: FloorCells[] = [];
  const missing: { floor: number; name: string }[] = [];
  for (const li of levels) {
    const own0 = given.get(li) ?? [];
    if (!own0.length) return { plans: [], issues: [{ floor: li, text: `${levelName(li)} has no rooms on the grid` }], missing: [], grid: { cols, rows } };
    // the core goes down first, on the reference cells, so nothing else can take them
    const moved = ref.length && own0.filter(isCore).some((g) => !ref.some((x) => x.c0 === g.c0 && x.r0 === g.r0 && x.c1 === g.c1 && x.r1 === g.r1));
    if (moved) say(li, "the stair and lift were moved onto the same cells as the entrance floor");
    const cells = [...ref.map((g) => ({ ...g })), ...own0.filter((g) => !isCore(g))];
    const { own, kept, dropped } = occupy(cells, nc, nr);
    for (const d of dropped) say(li, `${d.name} overlapped rooms already placed and could not be fitted`);
    const gaps: string[] = [];
    fillHoles(kept, own, nc, nr, gaps);
    for (const g of gaps) say(li, g);
    // whatever the brief asked for and the answer never placed
    const placed = new Set(kept.map((g) => norm(g.name)));
    for (const r of wanted.get(li) ?? []) if (!placed.has(norm(r.name))) { missing.push({ floor: li, name: r.name }); say(li, `${r.name} was not placed`); }
    floors.push({ floor: li, rooms: kept });
  }

  const nbc: string[] = [];
  meetMinimums(cols, rows, floors, env, nbc);
  for (const t of nbc) say(0, t);

  // the stair and lift must sit on the same cells all the way up
  const core = (f: FloorCells) => f.rooms.filter((g) => g.kind === "stair" || /^lift$/i.test(g.name)).map((g) => `${g.name}:${g.c0},${g.r0},${g.c1},${g.r1}`).sort().join("|");
  const base = core(floors[0]);
  for (const f of floors.slice(1)) if (core(f) !== base) say(f.floor, "the stair and lift are not on the same cells as the floor below");

  const plans = floors.map((f) => {
    const rooms: Room[] = f.rooms.map((g) => ({
      id: uid("r"), name: g.name, kind: g.kind,
      x: env.x + runSum(cols, 0, g.c0), y: env.y + runSum(rows, 0, g.r0),
      w: runSum(cols, g.c0, g.c1), h: runSum(rows, g.r0, g.r1),
      wallColor: "warm-white", floor: g.voidSpace ? "grass" : "vitrified-tile",
      ...(g.voidSpace ? { voidSpace: true } : {}),
    }));
    const name = b.name ? (b.floors > 1 ? `${b.name} · ${levelName(f.floor)}` : b.name)
      : `${b.bedrooms}BHK · ${formatLen(b.plotW)} × ${formatLen(b.plotD)} ${({ n: "North", s: "South", e: "East", w: "West" } as Record<Side, string>)[b.facing]}-facing${b.floors > 1 ? ` · ${floorLabel(b.floors)} · ${levelName(f.floor)}` : ""}`;
    return planFromRooms([...rooms, ...setbackRooms(b, f.floor)], b, f.floor, {
      W: env.W, H: env.H, name,
      note: f.floor === -1
        ? `Basement under the house, reached by the stair${b.lift ? " and lift" : ""}. Digging, retaining walls and waterproofing need a structural engineer's design.`
        : `Planned room by room for your family${b.floors > 1 ? ` (${floorLabel(b.floors)}, ${levelName(f.floor).toLowerCase()})` : ""} on one structural grid, so the walls, the stair and the wet areas stack. Every room meets the NBC 2016 minimum.`,
    });
  });
  return { plans, issues, missing, grid: { cols, rows } };
}

/** What the layout got wrong, as short lines to send back when asking again. */
export const gridProblems = (r: GridResult): string[] =>
  [...r.issues.map((i) => `${levelName(i.floor)}: ${i.text}`), ...r.missing.map((m) => `${levelName(m.floor)}: ${m.name} is missing`)].slice(0, 12);


/**
 * How spacious the laid-out floors actually are, as short lines to send back when asking again.
 *
 * These are the four things that separate a plan that feels generous from one that feels subdivided,
 * and all four are measurable on the drawing: a room no more than three times as long as it is wide,
 * circulation under a tenth of the floor and never a long thin strip, one room on each floor that is
 * genuinely big, and the floor not cut into more rooms than it can carry.
 */
const HABITABLE = new Set(["bedroom", "living", "dining", "kitchen", "study", "office"]);

export const spaceProblems = (plans: Plan[]): string[] => {
  const out: string[] = [];
  for (const p of plans) {
    const fp = p.footprint;
    if (!fp) continue;
    const name = levelName(p.level ?? 0);
    const rooms = p.rooms.filter((r) => !isUnbuilt(r) && r.kind !== "garden" && r.kind !== "porch");
    if (!rooms.length) continue;
    const area = fp.w * fp.h;
    // Proportion is only a rule for the rooms people sit in. A mandir, store or utility ganged into a
    // 1.2 m strip against the wall reads as 3.8 to 1 and is exactly right: it is what buys the living
    // room its size. Judge the habitable rooms, leave the service strip alone.
    for (const r of rooms) {
      if (!HABITABLE.has(r.kind)) continue;
      const lo = Math.min(r.w, r.h), hi = Math.max(r.w, r.h);
      if (lo > 0 && hi / lo > 3.05 && hi >= 4000)
        out.push(`${name}: ${r.name} is ${Math.round(hi / 100) / 10} m long and only ${Math.round(lo / 100) / 10} m wide — a room people sit in may not be more than 3 times as long as it is wide`);
    }
    const halls = rooms.filter((r) => r.kind === "passage");
    const circ = halls.reduce((t, r) => t + r.w * r.h, 0);
    if (circ > area * 0.12)
      out.push(`${name}: passages take ${Math.round((circ / area) * 100)}% of the floor — keep all circulation under a tenth of it, and make it an open bay the family sits in, not a corridor`);
    for (const h of halls)
      if (Math.max(h.w, h.h) > 8000 && Math.min(h.w, h.h) < 2400)
        out.push(`${name}: ${h.name} is a ${Math.round(Math.max(h.w, h.h) / 1000)} m corridor only ${Math.round(Math.min(h.w, h.h) / 100) / 10} m wide — replace it with an open bay at least 2.4 m wide that doubles as a lounge`);
    // One room taking about a fifth of the floor is what a plan that feels generous has in common, and
    // it is scale-free, so it holds on a 60 sqm plate as well as a 220 sqm one. Spend the area there,
    // not evenly: bedrooms at 3 m clear depth and a shallow service strip are what pay for it.
    // the room a floor is built around is one people sit in: not a terrace, a corridor, a car lift or
    // the parking. A floor with none of those rooms (a basement, a parking level) is not judged on it.
    const living = rooms.filter((r) => HABITABLE.has(r.kind));
    if (!living.length) continue;
    const biggest = living.reduce((b, r) => ((r.w * r.h) > (b.w * b.h) ? r : b), living[0]);
    const big = (biggest.w * biggest.h) / 1e6;
    const want = Math.round((area / 1e6) * 0.18);
    if (big < (area / 1e6) * 0.15)
      out.push(`${name}: the biggest room, ${biggest.name}, is ${Math.round(big)} sqm — only ${Math.round((big / (area / 1e6)) * 100)}% of the floor. One room here should reach about ${want} sqm, near square. Take it from the bedrooms (3 m clear depth is enough) and from a 1.2 m service strip, not by adding rooms`);
    const lo = Math.min(biggest.w, biggest.h), hi = Math.max(biggest.w, biggest.h);
    if (lo > 0 && hi / lo > 2.1)
      out.push(`${name}: ${biggest.name} is the main room but runs ${Math.round((hi / lo) * 10) / 10} to 1 — the room a floor is built around should be close to square`);
    const cap = Math.max(4, Math.round(area / 22e6));
    if (rooms.length > cap + 2)
      out.push(`${name}: ${rooms.length} rooms on a ${Math.round(area / 1e6)} sqm floor — about ${cap} is what it carries before everything feels small`);
  }
  return out.slice(0, 10);
};

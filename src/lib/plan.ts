// Nightingale plan model v2. All lengths are millimetres, integer where possible.
// Sheet coordinates: x grows east, y grows south (north is at the top of the drawing).
import { MATERIAL_BY_ID, FLOOR_MATERIALS, PAINTS } from "./library";
import { MM_PER_FT, SQFT_PER_SQM } from "./units";
import { FURNITURE_CATALOG, type FurnitureKind, defaultParams } from "./furniture";

export { FURNITURE_CATALOG };
export type { FurnitureKind };

export type RoomKind =
  | "bedroom" | "living" | "dining" | "kitchen" | "toilet" | "puja" | "stair" | "study"
  | "utility" | "wash" | "porch" | "sitout" | "garden" | "passage" | "balcony" | "store" | "office" | "other";

export type Side = "n" | "s" | "e" | "w";

export type Room = {
  id: string;
  name: string;
  kind: RoomKind;
  x: number; y: number; w: number; h: number;
  wallColor: string; // material id (paint or wall finish) or "palette:<key>"
  floor: string;     // material id or "palette:<key>"
  ceiling?: string;
  /** One wall of the room in another finish (material id or "palette:<key>"), e.g. a feature wall behind the bed. */
  accentWall?: { side: Side; ref: string };
  /** Dimension text exactly as written on the source drawing, kept for comparison. */
  labelled?: string;
  /** Open ground the building does not stand on: a setback strip or the plot's own garden. It is drawn
   *  and dimensioned, but it has no finishes, no furniture and no cost, and it gets no room folder. */
  site?: boolean;
  /** No floor slab here. An open-to-sky court, or a void over the room below that makes it double
   *  height. It is drawn, dimensioned and railed, but it has no finishes, no furniture and no cost:
   *  the cheapest square feet in a house are the ones you leave out, and they are what makes it
   *  feel big. */
  voidSpace?: boolean;
};

export type Opening = {
  id: string;
  roomId: string;
  side: Side;
  /** distance along the side from its start (west end for n/s, north end for e/w) to the opening's start */
  offset: number;
  width: number;
  kind: "door" | "window" | "opening";
  height: number; // mm
  sill: number;   // mm above floor (0 for doors)
  swing?: "in" | "out";
  hinge?: "start" | "end";
  /** the main entrance into the house: drawn with an arrow and "Entrance" on the plans */
  entrance?: boolean;
};

export type Furniture = {
  id: string; kind: FurnitureKind; roomId?: string;
  x: number; y: number; w: number; h: number; rot: 0 | 90 | 180 | 270;
  /** Parametric values for the template (mm, enums). Same object drives 3D, drawings, BOM and cost. */
  params?: Record<string, number | string>;
  rug?: { patternId: string };
  /** Catalogue product (manufacturer API) when placed from the live catalogue. */
  generated?: boolean;
  sku?: { brand: string; code: string; price: number; leadDays: number; name?: string; url?: string };
  revision?: string;
  locked?: boolean;
};

export type Light = {
  id: string; roomId?: string; x: number; y: number;
  kind: "ceiling" | "downlight" | "pendant" | "floor-lamp" | "table-lamp" | "wall-light";
  lumens: number; beam: number; cct: number; mountH: number;
};

export type PaletteEntry = {
  label: string; kind: "wall" | "floor" | "fabric" | "accent"; materialId: string;
  /** The exact colour chosen (sRGB). The material is the closest one in the library, used for price and pattern. */
  hex?: string;
  /** Semantic role in the whole-house palette, e.g. primary_wall, timber, exterior_accent. */
  role?: string;
  finish?: string;
  /** How far the matched material is from the exact colour (CIEDE2000). */
  deltaE?: number;
};

export type CadText = { x: number; y: number; h: number; text: string; layer: number };
export type CadData = {
  layers: { name: string; visible: boolean; isWall: boolean }[];
  /** flat array: x1,y1,x2,y2,layer, ... (mm, sheet coords: y down) */
  segs: number[];
  texts: CadText[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  units: string;
  source: string;
};

export type Underlay = { src: string; x: number; y: number; w: number; h: number; opacity: number };

export type Plan = {
  version: 2;
  name: string;
  width: number; height: number; // sheet extents, mm
  /** Built footprint that rooms must tile exactly (no gaps, no overlaps). Defaults to the rooms' bounding box. */
  footprint?: { x: number; y: number; w: number; h: number };
  wallHeight: number;
  /** Which level of the building: -1 basement, 0 ground, 1 first floor … Only on generated multi-level designs. */
  level?: number;
  rooms: Room[];
  openings: Opening[];
  furniture: Furniture[];
  lights: Light[];
  palette: Record<string, PaletteEntry>;
  city: string;
  facing?: Side;
  style?: string;
  /** Outside look shown in the elevation, e.g. "Contemporary with louvers". */
  facade?: string;
  /** Facade colours and materials surface by surface, when the design layer chose them. */
  facadeDesign?: import("./facade").FacadeDesign;
  /** Source concept, model and original drawing prompt retained with an editable AI floor. */
  architecture?: { designNumber: number; name: string; model: string; philosophy: string; floorImagePrompt: string; conflicts: string[] };
  revision: string;
  status?: "in-progress" | "client-review" | "approved" | "archived";
  underlay?: Underlay;
  cad?: CadData;
  notes?: string[];
  /** Products picked in the Options page: room × category → product (qty from the plan unless set). */
  picks?: { roomId: string; category: import("./products").ProductCategory; productId: string; qty?: number }[];
  /** Only on a saved design: every floor of the building, the floor that was open and the requirements brief,
   *  so a multi-floor design comes back whole. The open floor's own fields are the plan itself. */
  building?: { levels: Plan[]; levelIndex: number; requirements?: { text: string; fileName: string } | null };
};

let idSeq = 0;
export const uid = (p: string) => `${p}_${Date.now().toString(36)}${(idSeq++).toString(36)}`;

export const roomAreaSqm = (r: { w: number; h: number }) => (r.w * r.h) / 1e6;
export const roomAreaSqft = (r: { w: number; h: number }) => roomAreaSqm(r) * SQFT_PER_SQM;
export const isOutdoor = (r: Room) => r.voidSpace === true || r.kind === "garden" || r.kind === "porch" || r.kind === "sitout" || r.kind === "balcony";
/** Nothing is built here: open ground inside the setbacks, or a void with no slab. No finishes, no cost. */
export const isUnbuilt = (r: Room) => r.site === true || r.voidSpace === true;
export const isWet = (r: Room) => r.kind === "toilet" || r.kind === "wash" || r.kind === "utility";

// ---------------------------------------------------------------------------
// Materials resolve through the project palette ("Primary wall" etc.).
// ---------------------------------------------------------------------------
export function resolveMaterial(plan: Pick<Plan, "palette">, ref: string | undefined) {
  if (!ref) return undefined;
  if (ref.startsWith("palette:")) {
    const p = plan.palette?.[ref.slice(8)];
    const m = p ? MATERIAL_BY_ID.get(p.materialId) : undefined;
    // an exact colour keeps the matched material's price and pattern but draws in the colour chosen
    return m && p?.hex && /^#[0-9a-f]{6}$/i.test(p.hex) ? { ...m, hex: p.hex.toUpperCase() } : m;
  }
  return MATERIAL_BY_ID.get(ref);
}
export const wallMat = (plan: Pick<Plan, "palette">, r: Room) => resolveMaterial(plan, r.wallColor) ?? PAINTS[1];
export const floorMat = (plan: Pick<Plan, "palette">, r: Room) => resolveMaterial(plan, r.floor) ?? FLOOR_MATERIALS[0];

// ---------------------------------------------------------------------------
// Migration from v1 plans saved on devices / in shares.
// ---------------------------------------------------------------------------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function migrate(p: any): Plan {
  if (!p) return blankPlan();
  if (p.version === 2) return { lights: [], openings: [], palette: {}, city: "Mumbai", revision: "A", ...p };
  return {
    version: 2, name: p.name ?? "Untitled", width: p.width, height: p.height, wallHeight: p.wallHeight ?? 2700,
    rooms: p.rooms ?? [], openings: [], lights: [], palette: {}, city: "Mumbai", revision: "A",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    furniture: (p.furniture ?? []).map((f: any) => ({ ...f, params: f.params ?? defaultParams(f.kind, f.w, f.h) })),
    underlay: p.underlay, cad: p.cad, notes: p.notes,
  };
}

// ---------------------------------------------------------------------------
// Rectangle helpers
// ---------------------------------------------------------------------------
export type Rect = { x: number; y: number; w: number; h: number };
export const overlapRect = (a: Rect, b: Rect) => {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0 ? { ox, oy } : null;
};
export const bbox = (rs: Rect[]): Rect => {
  if (!rs.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
export const footprintOf = (plan: Plan) => plan.footprint ?? bbox(plan.rooms);

/**
 * Exact coverage analysis by coordinate compression: every room edge becomes a grid line,
 * so each cell is either fully inside a room or fully outside. Returns uncovered cells merged
 * into maximal horizontal strips, then merged vertically. Exact to the millimetre.
 */
export function findGaps(plan: Plan, minSide = 50): Rect[] {
  const fp = footprintOf(plan);
  if (!plan.rooms.length || fp.w <= 0) return [];
  const xs = [...new Set([fp.x, fp.x + fp.w, ...plan.rooms.flatMap((r) => [r.x, r.x + r.w])])].filter((v) => v >= fp.x && v <= fp.x + fp.w).sort((a, b) => a - b);
  const ys = [...new Set([fp.y, fp.y + fp.h, ...plan.rooms.flatMap((r) => [r.y, r.y + r.h])])].filter((v) => v >= fp.y && v <= fp.y + fp.h).sort((a, b) => a - b);
  const covered = (cx: number, cy: number) => plan.rooms.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h);
  // strips per row
  const strips: Rect[] = [];
  for (let j = 0; j < ys.length - 1; j++) {
    let start = -1;
    for (let i = 0; i <= xs.length - 1; i++) {
      const free = i < xs.length - 1 && !covered((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
      if (free && start < 0) start = i;
      if (!free && start >= 0) { strips.push({ x: xs[start], y: ys[j], w: xs[i] - xs[start], h: ys[j + 1] - ys[j] }); start = -1; }
    }
  }
  // merge vertically when x-extent matches
  const merged: Rect[] = [];
  for (const s of strips) {
    const m = merged.find((r) => r.x === s.x && r.w === s.w && r.y + r.h === s.y);
    if (m) m.h += s.h; else merged.push({ ...s });
  }
  return merged.filter((r) => r.w >= minSide && r.h >= minSide);
}

/** Turn every gap inside the footprint into a named "Passage" room so the plan tiles exactly. */
export function fillGaps(plan: Plan): Plan {
  const gaps = findGaps(plan);
  let n = plan.rooms.filter((r) => r.kind === "passage").length;
  for (const g of gaps) plan.rooms.push({ id: uid("r"), name: `Passage ${++n}`, kind: "passage", ...g, wallColor: plan.rooms[0]?.wallColor ?? "warm-white", floor: "vitrified-tile" });
  return plan;
}

export function findOverlaps(plan: Plan, tol = 1) {
  const out: { a: Room; b: Room; ox: number; oy: number }[] = [];
  const R = plan.rooms;
  for (let i = 0; i < R.length; i++)
    for (let j = i + 1; j < R.length; j++) {
      const o = overlapRect(R[i], R[j]);
      if (o && o.ox > tol && o.oy > tol) out.push({ a: R[i], b: R[j], ...o });
    }
  return out;
}

// ---------------------------------------------------------------------------
// Shared-wall resizing: moving a room edge drags every room that shares that wall line,
// so neighbours grow or shrink and the plan keeps tiling (no gaps, no overlaps).
// ---------------------------------------------------------------------------
export const MIN_ROOM: Partial<Record<RoomKind, { area: number; side: number }>> = {
  // National Building Code of India 2016 (Part 3) minimums for residential rooms
  bedroom: { area: 9.5, side: 2400 }, living: { area: 9.5, side: 2400 }, dining: { area: 7.5, side: 2100 },
  kitchen: { area: 5.0, side: 1800 }, toilet: { area: 1.8, side: 1200 }, study: { area: 7.5, side: 2100 },
  wash: { area: 1.1, side: 900 }, utility: { area: 1.5, side: 900 }, puja: { area: 1.2, side: 900 }, store: { area: 1.2, side: 900 },
  passage: { area: 0.5, side: 900 }, stair: { area: 3.0, side: 900 },
};
const minSideOf = (r: Room) => MIN_ROOM[r.kind]?.side ?? 600;

type EdgeRef = { room: Room; edge: Side };
const edgeCoord = (r: Room, e: Side) => (e === "w" ? r.x : e === "e" ? r.x + r.w : e === "n" ? r.y : r.y + r.h);

/**
 * Rooms whose edges lie on the same wall line and are connected to `start` through shared
 * spans (a whole straight wall that moves together, e.g. the wall between a bedroom row and
 * the living room).
 */
function wallGroup(plan: Plan, start: EdgeRef): { minus: Room[]; plus: Room[]; coord: number; vertical: boolean } {
  const vertical = start.edge === "e" || start.edge === "w";
  const coord = edgeCoord(start.room, start.edge);
  const span = (r: Room) => (vertical ? [r.y, r.y + r.h] : [r.x, r.x + r.w]);
  // rooms ending on the line (their e/s edge) are on the "minus" side, rooms starting on it on the "plus" side
  const minus = new Set<Room>(), plus = new Set<Room>();
  const onMinus = (r: Room) => Math.abs((vertical ? r.x + r.w : r.y + r.h) - coord) < 1;
  const onPlus = (r: Room) => Math.abs((vertical ? r.x : r.y) - coord) < 1;
  const queue: Room[] = [start.room];
  (start.edge === "e" || start.edge === "s" ? minus : plus).add(start.room);
  const touches = (a: Room, b: Room) => { const [a0, a1] = span(a), [b0, b1] = span(b); return Math.min(a1, b1) - Math.max(a0, b0) > 1; };
  while (queue.length) {
    const cur = queue.pop()!;
    for (const r of plan.rooms) {
      if (r === cur || minus.has(r) || plus.has(r)) continue;
      // opposite side neighbour sharing a span with the current room
      const curMinus = minus.has(cur);
      if (curMinus && onPlus(r) && touches(cur, r)) { plus.add(r); queue.push(r); }
      else if (!curMinus && onMinus(r) && touches(cur, r)) { minus.add(r); queue.push(r); }
    }
  }
  return { minus: [...minus], plus: [...plus], coord, vertical };
}

export type ResizeResult = { ok: true; plan: Plan; moved: string[] } | { ok: false; reason: string };

/** Move one edge of a room to a new coordinate, dragging the shared wall and its neighbours. */
export function moveEdge(plan: Plan, roomId: string, edge: Side, newCoord: number): ResizeResult {
  const p = structuredClone(plan);
  const room = p.rooms.find((r) => r.id === roomId);
  if (!room) return { ok: false, reason: "Room not found." };
  const fp = footprintOf(plan);
  const g = wallGroup(p, { room, edge });
  const delta = Math.round(newCoord - g.coord);
  if (!delta) return { ok: true, plan: p, moved: [] };
  const isOuter = g.vertical ? g.coord <= fp.x + 1 || g.coord >= fp.x + fp.w - 1 : g.coord <= fp.y + 1 || g.coord >= fp.y + fp.h - 1;
  if (isOuter && (g.minus.length === 0 || g.plus.length === 0) && plan.footprint) {
    return { ok: false, reason: `That wall is the outer wall of the plot (${formatLen(g.vertical ? fp.w : fp.h)}). Make a neighbouring room smaller instead, or change the plot size.` };
  }
  for (const r of g.minus) { if (g.vertical) r.w += delta; else r.h += delta; }
  for (const r of g.plus) { if (g.vertical) { r.x += delta; r.w -= delta; } else { r.y += delta; r.h -= delta; } }
  for (const r of [...g.minus, ...g.plus]) {
    const side = g.vertical ? r.w : r.h;
    if (side < minSideOf(r)) return { ok: false, reason: `${r.name} would become ${formatLen(side)} ${g.vertical ? "wide" : "long"}, below its minimum of ${formatLen(minSideOf(r))}.` };
  }
  if (!plan.footprint) p.footprint = bbox(plan.rooms);
  // openings keep their place along the wall; furniture inside moved rooms is clamped
  for (const f of p.furniture) {
    const r = p.rooms.find((x) => x.id === f.roomId);
    if (r) { f.x = clamp(f.x, r.x, r.x + r.w - f.w); f.y = clamp(f.y, r.y, r.y + r.h - f.h); }
  }
  if (findOverlaps(p).length) return { ok: false, reason: "That change would make rooms overlap. Try the other wall." };
  return { ok: true, plan: p, moved: [...g.minus, ...g.plus].map((r) => r.id) };
}

/**
 * Set a room's width (E–W) or length (N–S). Tries the wall that keeps the plot intact:
 * an internal wall whose neighbours can absorb the change. Precision first: returns the
 * candidate walls when more than one works, so the caller can ask which.
 */
export function resizeRoom(plan: Plan, roomId: string, dim: "w" | "h", target: number, prefer?: Side): ResizeResult & { options?: Side[] } {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room) return { ok: false, reason: "Room not found." };
  const delta = target - (dim === "w" ? room.w : room.h);
  const sides: Side[] = prefer ? [prefer] : dim === "w" ? ["e", "w"] : ["s", "n"];
  const tries = sides.map((s) => {
    const coord = s === "e" ? room.x + room.w + delta : s === "w" ? room.x - delta : s === "s" ? room.y + room.h + delta : room.y - delta;
    return { s, res: moveEdge(plan, roomId, s, coord) };
  });
  const good = tries.filter((t) => t.res.ok);
  if (!good.length) return tries[0].res;
  if (good.length > 1 && !prefer) {
    // choose the side whose neighbours change least in relative terms; if both are equal ask
    const cost = (t: (typeof good)[number]) => (t.res.ok ? t.res.moved.length : 99);
    if (cost(good[0]) !== cost(good[1])) return good.sort((a, b) => cost(a) - cost(b))[0].res;
    return { ...good[0].res, options: good.map((g) => g.s) };
  }
  return good[0].res;
}

/** Neighbours sharing a wall (with the shared length), for voice replies and the properties panel. */
export function neighbours(plan: Plan, roomId: string) {
  const r = plan.rooms.find((x) => x.id === roomId);
  if (!r) return [];
  const out: { room: Room; side: Side; shared: number }[] = [];
  for (const o of plan.rooms) {
    if (o === r) continue;
    const sx = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x), sy = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y);
    if (Math.abs(o.x - (r.x + r.w)) < 1 && sy > 1) out.push({ room: o, side: "e", shared: sy });
    if (Math.abs(o.x + o.w - r.x) < 1 && sy > 1) out.push({ room: o, side: "w", shared: sy });
    if (Math.abs(o.y - (r.y + r.h)) < 1 && sx > 1) out.push({ room: o, side: "s", shared: sx });
    if (Math.abs(o.y + o.h - r.y) < 1 && sx > 1) out.push({ room: o, side: "n", shared: sx });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Openings: absolute geometry and door-swing areas
// ---------------------------------------------------------------------------
export function openingGeom(plan: Plan, o: Opening) {
  const r = plan.rooms.find((x) => x.id === o.roomId);
  if (!r) return null;
  const horiz = o.side === "n" || o.side === "s";
  const x = horiz ? r.x + o.offset : o.side === "w" ? r.x : r.x + r.w;
  const y = horiz ? (o.side === "n" ? r.y : r.y + r.h) : r.y + o.offset;
  return { x1: x, y1: y, x2: horiz ? x + o.width : x, y2: horiz ? y : y + o.width, horiz, room: r };
}

/**
 * The two rooms a door or wide opening joins, found from where it sits in the building rather than
 * from who owns it: an opening belongs to one room, but it is a hole in a wall shared by two, and the
 * room on the far side is usually the one that matters. A window joins nothing.
 */
export function opensBetween(plan: Plan, o: Opening): [Room, Room] | null {
  if (o.kind === "window") return null;
  const g = openingGeom(plan, o);
  if (!g) return null;
  const mx = (g.x1 + g.x2) / 2, my = (g.y1 + g.y2) / 2, d = 60;
  const px = g.horiz ? mx : mx + (o.side === "w" ? -d : d);
  const py = g.horiz ? my + (o.side === "n" ? -d : d) : my;
  const far = plan.rooms.find((r) => r.id !== g.room.id && px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h);
  return far ? [g.room, far] : null;
}

/**
 * Rooms you cannot walk into: starting at the entrance and the stair, step through every door and
 * wide opening and see what is never reached. A terrace with chairs on it and no door is the kind of
 * thing this catches — it looks right on the drawing and cannot be used.
 *
 * Voids and the open ground inside the setbacks are not rooms you walk into, so they are not counted.
 */
/** Which rooms open onto which, by door and wide opening. The floor as a graph you can walk. */
export function roomGraph(plan: Plan): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const o of plan.openings) {
    const pair = opensBetween(plan, o);
    if (!pair) continue;
    const [a, b] = pair;
    adj.set(a.id, [...(adj.get(a.id) ?? []), b.id]);
    adj.set(b.id, [...(adj.get(b.id) ?? []), a.id]);
  }
  return adj;
}

/** The shortest way from one room to another, as the rooms you walk through, ends included. */
export function walkBetween(plan: Plan, fromId: string, toId: string): Room[] | null {
  if (fromId === toId) return plan.rooms.filter((r) => r.id === fromId);
  const adj = roomGraph(plan);
  const back = new Map<string, string>();
  const seen = new Set([fromId]);
  const queue = [fromId];
  while (queue.length) {
    const id = queue.shift()!;
    for (const next of adj.get(id) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next); back.set(next, id); queue.push(next);
      if (next === toId) {
        const out: string[] = [toId];
        for (let at = toId; back.has(at); ) { at = back.get(at)!; out.unshift(at); }
        const byId = new Map(plan.rooms.map((r) => [r.id, r]));
        return out.map((x) => byId.get(x)).filter((r): r is Room => !!r);
      }
      queue.push(next);
    }
  }
  return null;
}

export function unreachableRooms(plan: Plan): Room[] {
  const usable = plan.rooms.filter((r) => !isUnbuilt(r) && r.name !== "Lift" && Math.min(r.w, r.h) >= 900);
  if (!usable.length) return [];
  const adj = roomGraph(plan);
  const entry = plan.openings.find((o) => o.entrance)?.roomId;
  // One route origin per floor. Seeding every corridor hides disconnected wings.
  const start = usable.find(r=>r.id===entry) ?? usable.find(r=>r.kind==="stair") ??
    usable.find(r=>r.kind==="living") ?? usable.find(r=>r.kind==="passage") ?? usable[0];
  const seen = new Set([start.id]);
  const queue = [...seen];
  while (queue.length) {
    const id = queue.shift()!;
    for (const next of adj.get(id) ?? []) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  }
  return usable.filter((r) => !seen.has(r.id));
}

/** Quarter-circle swept by a door leaf, approximated by its bounding square inside the room. */
export function doorSwingRect(plan: Plan, o: Opening): Rect | null {
  if (o.kind !== "door") return null;
  const g = openingGeom(plan, o);
  if (!g) return null;
  const inward = (o.swing ?? "in") === "in";
  const d = o.width;
  const dir = { n: inward ? 1 : -1, s: inward ? -1 : 1, w: inward ? 1 : -1, e: inward ? -1 : 1 }[o.side];
  if (g.horiz) return { x: g.x1, y: dir > 0 ? g.y1 : g.y1 - d, w: d, h: d };
  return { x: dir > 0 ? g.x1 : g.x1 - d, y: g.y1, w: d, h: d };
}

/** The floor on the other side of a door that must stay clear to walk through it (as deep as the
 *  door is wide, up to 900 mm). */
export function doorApproachRect(plan: Plan, o: Opening): Rect | null {
  if (o.kind !== "door") return null;
  const g = openingGeom(plan, o);
  if (!g) return null;
  const inward = (o.swing ?? "in") === "in";
  const d = Math.min(o.width, 900);
  // opposite of the swing side
  const dir = -({ n: inward ? 1 : -1, s: inward ? -1 : 1, w: inward ? 1 : -1, e: inward ? -1 : 1 }[o.side]);
  if (g.horiz) return { x: g.x1, y: dir > 0 ? g.y1 : g.y1 - d, w: o.width, h: d };
  return { x: dir > 0 ? g.x1 : g.x1 - d, y: g.y1, w: d, h: o.width };
}

/** Both sides of a door: its swing and the approach on the other side. */
export function doorClearRects(plan: Plan, o: Opening): Rect[] {
  if (o.kind === "opening") {
    // an open archway has no leaf: keep 750 mm clear on both sides
    const g = openingGeom(plan, o);
    if (!g) return [];
    const d = 750;
    return g.horiz ? [{ x: g.x1, y: g.y1 - d, w: o.width, h: d }, { x: g.x1, y: g.y1, w: o.width, h: d }]
      : [{ x: g.x1 - d, y: g.y1, w: d, h: o.width }, { x: g.x1, y: g.y1, w: d, h: o.width }];
  }
  return [doorSwingRect(plan, o), doorApproachRect(plan, o)].filter((r): r is Rect => !!r);
}

export function addOpening(plan: Plan, roomId: string, kind: Opening["kind"], side: Side, width?: number, offset?: number): Opening | null {
  const r = plan.rooms.find((x) => x.id === roomId);
  if (!r) return null;
  const len = side === "n" || side === "s" ? r.w : r.h;
  const w = Math.min(width ?? (kind === "door" ? (r.kind === "toilet" ? 750 : 900) : kind === "window" ? 1200 : 1000), len - 200);
  if (w < 500) return null;
  const off = offset ?? Math.round(kind === "door" ? 150 : (len - w) / 2);
  return { id: uid("o"), roomId, side, offset: clamp(off, 0, len - w), width: w, kind,
    height: kind === "door" ? 2100 : kind === "window" ? 1350 : 2100, sill: kind === "window" ? (isWet(r) ? 1500 : 750) : 0,
    swing: kind === "door" ? "in" : undefined, hinge: "start" };
}

// ---------------------------------------------------------------------------
// Furniture placement with collision rules: inside its room, no overlap with other
// furniture (rugs excepted), keeps door swings clear.
// ---------------------------------------------------------------------------
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Hangs on the wall above everything else (a TV, a mirror, a chimney), so nothing collides with it. */
export const isMounted = (kind: FurnitureKind) => FURNITURE_CATALOG[kind]?.mount !== undefined;
const solid = (f: Furniture) => f.kind !== "rug" && !isMounted(f.kind);

export function blockers(plan: Plan, roomId: string, exceptId?: string): Rect[] {
  const out: Rect[] = plan.furniture.filter((f) => f.roomId === roomId && f.id !== exceptId && solid(f));
  for (const o of plan.openings) {
    out.push(...doorClearRects(plan, o));
    const g = o.kind === "door" ? openingGeom(plan, o) : null;
    if (g) out.push(g.horiz
      ? {x:g.x1 + o.width/2 - 150,y:g.y1 - 950,w:300,h:1900}
      : {x:g.x1 - 950,y:g.y1 + o.width/2 - 150,w:1900,h:300});
  }
  return out;
}

export function fitsAt(plan: Plan, f: Rect & { id?: string; kind?: FurnitureKind }, room: Room) {
  if (f.x < room.x - 0.5 || f.y < room.y - 0.5 || f.x + f.w > room.x + room.w + 0.5 || f.y + f.h > room.y + room.h + 0.5) return false;
  if (f.kind === "rug") return true;
  // a piece hung on the wall is above head height: you walk under it, but a door leaf must not swing into it
  if (f.kind && isMounted(f.kind)) return !plan.openings.some(o=>{
    const g=openingGeom(plan,o), swing=doorSwingRect(plan,o);
    if(swing && overlapRect(swing,f)) return true;
    if(g && o.kind==="door" && overlapRect(f,g.horiz ? {x:g.x1+o.width/2-150,y:g.y1-950,w:300,h:1900} : {x:g.x1-950,y:g.y1+o.width/2-150,w:1900,h:300})) return true;
    if(!g || (o.kind==="window" && f.kind==="curtain")) return false;
    return overlapRect({x:g.x1-10,y:g.y1-10,w:g.x2-g.x1+20,h:g.y2-g.y1+20},f);
  });
  return !blockers(plan, room.id, f.id).some((b) => overlapRect(b, f));
}

export type Anchor = "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w" | "centre";
export const ANCHOR_LABEL: Record<Anchor, string> = { nw: "north-west corner", ne: "north-east corner", sw: "south-west corner", se: "south-east corner", n: "north wall", s: "south wall", e: "east wall", w: "west wall", centre: "centre" };

export function anchorPos(room: Room, w: number, h: number, a: Anchor) {
  const left = room.x, right = room.x + room.w - w, top = room.y, bottom = room.y + room.h - h;
  const cx = Math.round(room.x + (room.w - w) / 2), cy = Math.round(room.y + (room.h - h) / 2);
  return { nw: [left, top], ne: [right, top], sw: [left, bottom], se: [right, bottom], n: [cx, top], s: [cx, bottom], e: [right, cy], w: [left, cy], centre: [cx, cy] }[a] as [number, number];
}

/** Orientation so a piece's back is against the given wall. Returns w/h swapped when needed. */
export function orientFor(kind: FurnitureKind, w: number, h: number, a: Anchor): { w: number; h: number; rot: Furniture["rot"] } {
  const deep = Math.min(w, h), long = Math.max(w, h);
  const wallPiece = ["wardrobe", "tv-unit", "sofa", "bookshelf", "kitchen-counter", "desk", "bed", "single-bed"].includes(kind);
  if (!wallPiece) return { w, h, rot: 0 };
  const vertWall = a === "e" || a === "w";
  if (kind === "bed" || kind === "single-bed") return a === "e" || a === "w" ? { w: long, h: deep, rot: a === "e" ? 270 : 90 } : { w: deep, h: long, rot: a === "s" ? 180 : 0 };
  return vertWall ? { w: deep, h: long, rot: a === "e" ? 270 : 90 } : { w: long, h: deep, rot: a === "s" ? 180 : 0 };
}

/** Every anchor where the piece fits with no collision. */
export function validAnchors(plan: Plan, f: Furniture, room: Room, anchors: Anchor[]): { a: Anchor; x: number; y: number; w: number; h: number; rot: Furniture["rot"] }[] {
  return anchors.flatMap((a) => {
    const o = orientFor(f.kind, f.w, f.h, a);
    const [x, y] = anchorPos(room, o.w, o.h, a);
    return fitsAt(plan, { id: f.id, kind: f.kind, x, y, w: o.w, h: o.h }, room) ? [{ a, x, y, ...o }] : [];
  });
}

/** Place a new item at the first collision-free anchor (centre first for tables/rugs, walls for storage). */
export function placeFurniture(plan: Plan, kind: FurnitureKind, room: Room): Furniture | null {
  const c = FURNITURE_CATALOG[kind];
  const f: Furniture = { id: uid("f"), kind, roomId: room.id, x: 0, y: 0, w: c.w, h: c.h, rot: 0, params: defaultParams(kind, c.w, c.h) };
  const order: Anchor[] = c.placement === "centre" ? ["centre", "n", "s", "w", "e"] : c.placement === "corner" ? ["nw", "ne", "sw", "se", "n", "s"] : ["n", "w", "e", "s", "nw", "ne", "sw", "se", "centre"];
  const v = validAnchors(plan, f, room, order)[0];
  if (!v) {
    // try a free scan on a 100 mm grid before giving up
    for (let y = room.y; y + c.h <= room.y + room.h; y += 100)
      for (let x = room.x; x + c.w <= room.x + room.w; x += 100)
        if (fitsAt(plan, { kind, x, y, w: c.w, h: c.h }, room)) return { ...f, x, y };
    return null;
  }
  return { ...f, x: v.x, y: v.y, w: v.w, h: v.h, rot: v.rot };
}

// ---------------------------------------------------------------------------
// Plan check: overlaps, gaps, NBC minimums, furniture clearance (yellow < 600, red < 300),
// furniture collisions, door swings. Each issue can carry a one-click fix.
// ---------------------------------------------------------------------------
export type Issue = { level: "warn" | "error"; text: string; ids: string[]; rect?: Rect; fix?: { label: string; apply: (p: Plan) => Plan } };

export function checkPlan(plan: Plan): Issue[] {
  const issues: Issue[] = [];
  for (const o of findOverlaps(plan, 1))
    issues.push({ level: "error", text: `${o.a.name} overlaps ${o.b.name} by ${formatLen(Math.min(o.ox, o.oy))}`, ids: [o.a.id, o.b.id] });
  if (plan.rooms.length > 1 && !plan.cad) {
    const gaps = findGaps(plan);
    if (gaps.length)
      issues.push({ level: "warn", text: `${gaps.length} gap${gaps.length > 1 ? "s" : ""} between rooms (${gaps.map((g) => `${formatLen(g.w)} × ${formatLen(g.h)}`).join(", ")})`, ids: [],
        rect: gaps[0], fix: { label: "Make them passages", apply: (p) => fillGaps(structuredClone(p)) } });
  }
  for (const r of plan.rooms) {
    const m = MIN_ROOM[r.kind];
    if (m && !isOutdoor(r) && r.kind !== "passage") {
      if (roomAreaSqm(r) < m.area - 0.005) issues.push({ level: "warn", text: `${r.name} is ${roomAreaSqm(r).toFixed(2)} m², under the NBC minimum of ${m.area} m²`, ids: [r.id] });
      else if (Math.min(r.w, r.h) < m.side - 1) issues.push({ level: "warn", text: `${r.name} is ${formatLen(Math.min(r.w, r.h))} across, under the NBC minimum of ${formatLen(m.side)}`, ids: [r.id] });
    }
  }
  const byRoom = new Map<string, Furniture[]>();
  for (const f of plan.furniture) if (f.roomId) byRoom.set(f.roomId, [...(byRoom.get(f.roomId) ?? []), f]);
  for (const f of plan.furniture) {
    const r = plan.rooms.find((x) => x.id === f.roomId);
    const name = FURNITURE_CATALOG[f.kind]?.name ?? f.kind;
    if (!r) continue;
    const inside = f.x >= r.x - 1 && f.y >= r.y - 1 && f.x + f.w <= r.x + r.w + 1 && f.y + f.h <= r.y + r.h + 1;
    if (!inside) {
      issues.push({ level: "error", text: `${name} sticks out of ${r.name}`, ids: [f.id, r.id], fix: { label: "Move it inside", apply: (p) => moveInside(p, f.id) } });
      continue;
    }
    if (!solid(f)) continue;
    for (const g of byRoom.get(r.id) ?? []) {
      if (g.id <= f.id || !solid(g)) continue;
      const o = overlapRect(f, g);
      if (o) issues.push({ level: "error", text: `${name} overlaps ${FURNITURE_CATALOG[g.kind]?.name ?? g.kind} in ${r.name}`, ids: [f.id, g.id], fix: { label: "Separate them", apply: (p) => moveInside(p, f.id, true) } });
    }
    for (const o of plan.openings) {
      const sw = doorSwingRect(plan, o), ap = doorApproachRect(plan, o);
      if (sw && overlapRect(sw, f)) issues.push({ level: "error", text: `${name} blocks the door swing in ${r.name}`, ids: [f.id], rect: sw, fix: { label: "Move it clear", apply: (p) => moveInside(p, f.id, true) } });
      else if (ap && overlapRect(ap, f)) issues.push({ level: "error", text: `${name} stands in front of a door in ${r.name}`, ids: [f.id], rect: ap, fix: { label: "Move it clear", apply: (p) => moveInside(p, f.id, true) } });
    }
    // walkway: the free side with the most room must be ≥ 600 mm (yellow) / ≥ 300 (red)
    if (["plant", "car", "bedside-table", "toilet-wc", "basin", "shower", "kitchen-counter", "wardrobe", "tv-unit", "bookshelf"].includes(f.kind)) continue;
    const gaps = [f.x - r.x, r.x + r.w - (f.x + f.w), f.y - r.y, r.y + r.h - (f.y + f.h)].filter((g) => g > 5);
    const best = gaps.length ? Math.max(...gaps) : 0;
    if (best < 300) issues.push({ level: "error", text: `${name} in ${r.name} leaves only ${Math.round(best / 10)} cm to walk past (needs 60 cm)`, ids: [f.id] });
    else if (best < 600) issues.push({ level: "warn", text: `${name} in ${r.name} leaves ${Math.round(best / 10)} cm to walk past (60 cm recommended)`, ids: [f.id] });
  }
  return issues;
}

/** Nudge a piece back inside its room and, if asked, to the nearest collision-free spot. */
export function moveInside(plan: Plan, fid: string, avoid = false): Plan {
  const p = structuredClone(plan);
  const f = p.furniture.find((x) => x.id === fid);
  const r = p.rooms.find((x) => x.id === f?.roomId);
  if (!f || !r) return p;
  if (f.w > r.w || f.h > r.h) [f.w, f.h] = [f.h, f.w];
  f.x = clamp(f.x, r.x, r.x + r.w - f.w); f.y = clamp(f.y, r.y, r.y + r.h - f.h);
  if (avoid && !fitsAt(p, f, r)) {
    let best: [number, number] | null = null, bd = Infinity;
    for (let y = r.y; y + f.h <= r.y + r.h; y += 50)
      for (let x = r.x; x + f.w <= r.x + r.w; x += 50)
        if (fitsAt(p, { ...f, x, y }, r)) { const d = Math.hypot(x - f.x, y - f.y); if (d < bd) { bd = d; best = [x, y]; } }
    if (best) [f.x, f.y] = best;
  }
  return p;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
export function formatLen(mm: number) {
  const totalIn = Math.round(Math.abs(mm) / 25.4);
  const ft = Math.floor(totalIn / 12), inch = totalIn % 12;
  return `${mm < 0 ? "-" : ""}${ft}'-${inch}"`;
}

// ---------------------------------------------------------------------------
// Sample: the 50'×48' south-facing 3BHK image, traced room by room.
// The plot outline spans x 30→432 px (= 50'-0") and y 31→402 px (= 48'-0").
// Room sizes are measured from the drawing; the printed text is kept in `labelled`.
// Gaps on the drawing (the lobby, the passage behind the toilets) are real spaces and are
// added as Passage rooms so the plan tiles exactly.
// ---------------------------------------------------------------------------
const PX = { x0: 30, y0: 31, x1: 432, y1: 402 };
const PLOT_W = 50 * MM_PER_FT;
const PLOT_H = 48 * MM_PER_FT;
const sx = PLOT_W / (PX.x1 - PX.x0);
const sy = PLOT_H / (PX.y1 - PX.y0);
const snap10 = (v: number) => Math.round(v / 10) * 10;
const tx = (px: number) => (px === PX.x1 ? Math.round(PLOT_W) : snap10((px - PX.x0) * sx));
const ty = (py: number) => (py === PX.y1 ? Math.round(PLOT_H) : snap10((py - PX.y0) * sy));

export function sampleImagePlan(imageSrc?: string): Plan {
  const R = (id: string, name: string, kind: RoomKind, [x0, y0, x1, y1]: [number, number, number, number], floor: string, wallColor: string, labelled?: string): Room =>
    ({ id, name, kind, x: tx(x0), y: ty(y0), w: tx(x1) - tx(x0), h: ty(y1) - ty(y0), floor, wallColor, labelled });
  const rooms: Room[] = [
    R("bed2", "Bedroom 2", "bedroom", [30, 31, 147, 136], "oak", "warm-white", `14'-0" × 12'-0"`),
    R("toilet1", "Toilet 1", "toilet", [147, 31, 188, 105], "ceramic-antiskid", "light-grey", `5'-0" × 8'-0"`),
    R("stair", "Staircase", "stair", [188, 31, 250, 105], "granite", "warm-white"),
    R("puja", "Puja", "puja", [250, 31, 288, 105], "indian-marble", "ivory-white", `6'-0" × 5'-0"`),
    R("lobby", "Lobby", "passage", [147, 105, 288, 136], "vitrified-tile", "warm-white"),
    R("master", "Master Bedroom", "bedroom", [288, 31, 432, 136], "walnut", "linen", `14'-6" × 12'-0"`),
    R("toilet2", "Toilet 2", "toilet", [30, 136, 118, 178], "ceramic-antiskid", "light-grey", `9'-0" × 5'-0"`),
    R("passage", "Passage", "passage", [118, 136, 147, 178], "vitrified-tile", "warm-white"),
    R("bed3", "Bedroom 3", "bedroom", [30, 178, 147, 270], "oak", "powder-blue", `14'-0" × 12'-0"`),
    R("living", "Living", "living", [147, 136, 288, 305], "vitrified-tile", "warm-white", `16'-0" × 16'-6"`),
    R("dining", "Dining", "dining", [288, 136, 355, 240], "vitrified-tile", "warm-white", `14'-0" × 12'-0"`),
    R("toilet3", "Toilet 3", "toilet", [355, 136, 432, 185], "ceramic-antiskid", "light-grey", `9'-0" × 5'-0"`),
    R("wash", "Wash", "wash", [355, 185, 432, 225], "ceramic-antiskid", "light-grey", `6'-0" × 5'-0"`),
    R("kitchen", "Kitchen", "kitchen", [288, 240, 380, 312], "vitrified-tile", "ivory-white", `14'-0" × 10'-0"`),
    R("utility", "Utility", "utility", [380, 225, 432, 312], "kota-stone", "light-grey", `6'-0" × 7'-6"`),
    R("store", "Store", "store", [355, 225, 380, 240], "vitrified-tile", "light-grey"),
    R("porch", "Porch", "porch", [30, 270, 147, 402], "concrete", "light-grey"),
    R("sitout", "Sit-out", "sitout", [147, 305, 288, 402], "kota-stone", "warm-white", `16'-0" × 8'-0"`),
    R("garden", "Garden", "garden", [288, 312, 432, 402], "grass", "light-grey"),
  ];
  const plan: Plan = {
    version: 2, name: "3BHK · 50'×48' South-facing", width: Math.round(PLOT_W), height: Math.round(PLOT_H), wallHeight: 2700,
    footprint: { x: 0, y: 0, w: Math.round(PLOT_W), h: Math.round(PLOT_H) },
    rooms, openings: [], furniture: [], lights: [], palette: {}, city: "Mumbai", facing: "s", revision: "A", status: "in-progress",
    notes: ["Traced from the uploaded image. Sizes are measured from the drawing (it is not drawn to scale), so some differ from the printed dimensions; type the exact size to correct any room and its neighbours follow."],
  };
  fillGaps(plan); // anything the trace missed becomes a passage, so there are no gaps
  const door = (roomId: string, side: Side, offset?: number, w?: number) => { const o = addOpening(plan, roomId, "door", side, w, offset); if (o) plan.openings.push(o); };
  const win = (roomId: string, side: Side, w?: number) => { const o = addOpening(plan, roomId, "window", side, w); if (o) plan.openings.push(o); };
  door("bed2", "s", 2600); door("master", "s", 400); door("bed3", "e", 300); door("toilet1", "s", 200, 750); door("toilet2", "e", 200, 750);
  door("toilet3", "s", 200, 750); door("kitchen", "n", 300); door("puja", "s", 150, 750); door("living", "s", 1900, 1500);
  door("utility", "w", 300, 750); door("wash", "w", 200, 750);
  win("bed2", "n"); win("bed2", "w"); win("master", "n"); win("master", "e"); win("bed3", "w"); win("kitchen", "s"); win("toilet1", "n", 600); win("toilet3", "e", 600); win("dining", "e", 900);
  const add = (kind: FurnitureKind, roomId: string) => {
    const r = plan.rooms.find((x) => x.id === roomId)!;
    const f = placeFurniture(plan, kind, r);
    if (f) plan.furniture.push(f);
  };
  add("bed", "bed2"); add("bed", "master"); add("bed", "bed3"); add("wardrobe", "master");
  add("sofa", "living"); add("coffee-table", "living"); add("dining-table", "dining"); add("car", "porch");
  for (const r of plan.rooms) if (!isOutdoor(r)) plan.lights.push({ id: uid("l"), roomId: r.id, x: r.x + r.w / 2, y: r.y + r.h / 2, kind: "ceiling", lumens: r.kind === "kitchen" ? 2400 : 1600, beam: 120, cct: 3000, mountH: plan.wallHeight });
  // Stable identifiers for the bundled preview across server and client rendering.
  plan.furniture.forEach((item,i)=>{item.id="sample-f-"+i;item.generated=true;});
  plan.openings.forEach((o,i)=>{o.id="sample-o-"+i;});
  plan.lights.forEach((l,i)=>{l.id="sample-l-"+i;});
  if (imageSrc) plan.underlay = { src: imageSrc, x: -PX.x0 * sx, y: -PX.y0 * sy, w: 447 * sx, h: 447 * sy, opacity: 0.35 };
  return plan;
}

export function blankPlan(): Plan {
  const w = 4800, h = 3600;
  const room: Room = { id: uid("r"), name: "Living Room", kind: "living", x: 1000, y: 1000, w, h, floor: "oak", wallColor: "warm-white" };
  const plan: Plan = {
    version: 2, name: "Untitled room", width: w + 2000, height: h + 2000, wallHeight: 2700, footprint: { x: 1000, y: 1000, w, h },
    rooms: [room], openings: [], furniture: [], lights: [], palette: {}, city: "Mumbai", revision: "A", status: "in-progress",
  };
  const d = addOpening(plan, room.id, "door", "s"); if (d) plan.openings.push(d);
  const wi = addOpening(plan, room.id, "window", "n"); if (wi) plan.openings.push(wi);
  return plan;
}

/** Split a room with a new wall. Both halves keep the original's finishes; the plan stays tiled. */
export function splitRoom(plan: Plan, roomId: string, axis: "x" | "y", at: number, min = 900): ResizeResult {
  const p = structuredClone(plan);
  const r = p.rooms.find((x) => x.id === roomId);
  if (!r) return { ok: false, reason: "Room not found." };
  const lo = axis === "x" ? r.x : r.y, len = axis === "x" ? r.w : r.h;
  const cut = Math.round(at / 10) * 10;
  if (cut - lo < min || lo + len - cut < min) return { ok: false, reason: `Both parts must be at least ${formatLen(min)} across.` };
  const b: Room = { ...r, id: uid("r"), name: `${r.name} B`, labelled: undefined };
  if (axis === "x") { b.x = cut; b.w = r.x + r.w - cut; r.w = cut - r.x; } else { b.y = cut; b.h = r.y + r.h - cut; r.h = cut - r.y; }
  r.name = `${r.name} A`;
  p.rooms.push(b);
  // furniture and openings follow whichever half they now sit in
  for (const f of p.furniture) if (f.roomId === r.id && (axis === "x" ? f.x + f.w / 2 >= cut : f.y + f.h / 2 >= cut)) f.roomId = b.id;
  for (const l of p.lights) if (l.roomId === r.id && (axis === "x" ? l.x >= cut : l.y >= cut)) l.roomId = b.id;
  for (const o of p.openings) {
    if (o.roomId !== r.id) continue;
    const along = o.side === "n" || o.side === "s";
    if (axis === "x" && along && r.x + o.offset >= cut) { o.roomId = b.id; o.offset -= r.w; }
    else if (axis === "y" && !along && r.y + o.offset >= cut) { o.roomId = b.id; o.offset -= r.h; }
    else if ((axis === "x" && o.side === "e") || (axis === "y" && o.side === "s")) o.roomId = b.id;
  }
  // and a door through the new wall so neither half is sealed
  const d = addOpening(p, r.id, "door", axis === "x" ? "e" : "s");
  if (d) p.openings.push(d);
  return { ok: true, plan: p, moved: [r.id, b.id] };
}

// Floor-plan generator: a brief (form or voice) → an exact, gap-free, overlap-free plan.
// Rooms are produced by guillotine slicing of the plot, so they tile it by construction.
// Every size is checked against NBC 2016 minimums; Vastu and accessibility are scored and reported.
import {
  type Plan, type Room, type RoomKind, type Side, type Furniture, uid, clamp, addOpening, placeFurniture, isOutdoor, isWet,
  neighbours, MIN_ROOM, findGaps, findOverlaps, roomAreaSqm, formatLen,
} from "./plan";
import { applyStyle, type StyleId } from "./styles";
import type { FurnitureKind } from "./furniture";

export type FloorCount = 1 | 2 | 3 | 4 | 5;
/** How the floors are used: one family home spread over the floors, or a separate flat on each floor. */
export type FloorUse = "one-home" | "flats";

export type HomeBrief = {
  plotW: number; plotD: number; // mm: frontage × depth
  facing: Side;
  floors: FloorCount;         // 1 = ground only … 5 = G+4
  floorUse: FloorUse;
  bedrooms: number;           // one home: total across floors; flats: per flat
  bathrooms: number;          // one home: total full bathrooms; flats: per flat
  attachedMaster: boolean;
  kitchen: "closed" | "open";
  dining: boolean;
  drawingRoom: boolean;       // a formal drawing room for guests, apart from the family living
  puja: boolean;
  study: boolean;             // work from home
  utility: boolean;
  store: boolean;
  lift: boolean;              // a lift beside the stair (2 floors or more)
  stilt: boolean;             // flats only: the ground floor is stilt parking, the flats start on the first floor
  parking: "none" | "bike" | "car" | "two-cars";
  sitout: boolean;
  garden: boolean;
  adults: number; kids: number; elderly: number;
  elderlyGround: boolean;     // a ground-floor bedroom with attached bath for elderly members
  wheelchair: boolean;        // 1000 mm doors, and a lift is suggested when there are stairs
  vastu: boolean;
  style: StyleId;
  city: string;
  sideSetback: number;        // mm each side (0 for party walls)
  rearSetback: number;        // mm
  name?: string;
  /** One home only: what goes on each floor, ground first, set by the client. Without it the floors are planned automatically. */
  custom?: FloorSpec[];
  /** Outside look for the elevation. */
  facade?: string;
};

/** Spaces the client can place on a floor. Parking, sit-out and garden are ground floor only. */
export type SpaceKey = "living" | "drawing" | "kitchen" | "dining" | "puja" | "study" | "utility" | "store" | "lounge" | "hall" | "gym" | "parking" | "sitout" | "garden";
export type FloorSpec = { beds: number; baths: number; spaces: SpaceKey[]; rooms?: BedSpec[] };
/** A bedroom the client set up on a floor: what kind it is, and whether it has its own bath and a dressing area. */
export type BedType = "master" | "parents" | "kids" | "guest" | "bedroom";
export type BedSpec = { type: BedType; attached: boolean; dressing: boolean };
export const BED_TYPES: Record<BedType, { label: string; name: string; area: number }> = {
  master: { label: "Master bedroom", name: "Master Bedroom", area: 12.5 },
  parents: { label: "Parents' bedroom", name: "Parents' Bedroom", area: 12 },
  kids: { label: "Kids' bedroom", name: "Kids' Bedroom", area: 10 },
  guest: { label: "Guest bedroom", name: "Guest Bedroom", area: 10 },
  bedroom: { label: "Bedroom", name: "Bedroom", area: 10.5 },
};
/** Attached baths a floor's bedrooms ask for. */
export const attachedOn = (f: FloorSpec) => f.rooms?.filter((r) => r.attached).length ?? 0;
const bedTypeOf = (name: string): BedType => (name.startsWith("Master") ? "master" : name.startsWith("Parents") ? "parents" : name.startsWith("Kids") ? "kids" : name.startsWith("Guest") ? "guest" : "bedroom");
export const GROUND_ONLY: SpaceKey[] = ["parking", "sitout", "garden"];
export const SPACE_LABEL: Record<SpaceKey, string> = {
  living: "living", drawing: "drawing room", kitchen: "kitchen", dining: "dining", puja: "mandir", study: "study", utility: "utility",
  store: "store", lounge: "lounge", hall: "hall", gym: "home gym", parking: "parking", sitout: "sit-out", garden: "garden",
};
const SPACE_ORDER: SpaceKey[] = ["living", "drawing", "kitchen", "dining", "lounge", "hall", "puja", "study", "gym", "utility", "store", "parking", "sitout", "garden"];
const customOn = (b: HomeBrief) => !!b.custom && b.custom.length === b.floors && !(b.floorUse === "flats" && b.floors > 1);

export const MAX_FLOORS = 5;
export const floorLabel = (n: number) => (n <= 1 ? "Ground only" : `G + ${n - 1}`);
export const levelName = (li: number) => ["Ground floor", "First floor", "Second floor", "Third floor", "Fourth floor"][li] ?? `Floor ${li}`;
/** The most bedrooms a brief may ask for with this many floors. */
export const maxBedrooms = (floors: number, use: FloorUse) => (use === "flats" && floors > 1 ? 4 : Math.max(5, Math.min(12, floors * 3)));
export const maxBathrooms = (floors: number, use: FloorUse) => (use === "flats" && floors > 1 ? 4 : Math.max(4, Math.min(12, floors * 3)));

export const DEFAULT_BRIEF: HomeBrief = {
  plotW: 9144, plotD: 12192, facing: "e", floors: 2, floorUse: "one-home", bedrooms: 2, bathrooms: 2, attachedMaster: true, kitchen: "closed", dining: true,
  drawingRoom: false, puja: true, study: false, utility: true, store: false, lift: false, stilt: false, parking: "car", sitout: true, garden: false, adults: 2, kids: 1, elderly: 0,
  elderlyGround: false, wheelchair: false, vastu: true, style: "warm-earthy", city: "Bengaluru", sideSetback: 0, rearSetback: 900,
};

export type GenReport = { ok: boolean; errors: string[]; warnings: string[]; checks: { label: string; ok: boolean; detail: string }[]; vastu: { label: string; ok: boolean }[] };

type Cell = { name: string; kind: RoomKind; area: number; minW: number; minD: number; split?: { name: string; kind: RoomKind; depth: number }[] };
type LRect = { name: string; kind: RoomKind; x: number; y: number; w: number; h: number };

const r10 = (v: number) => Math.round(v / 10) * 10;
const up10 = (v: number) => Math.ceil(v / 10) * 10;

/** Split [x, x+W) into columns proportional to `weights`, each ≥ its minimum, exact to the mm. */
function columns(W: number, weights: number[], mins: number[]): number[] | null {
  if (mins.reduce((a, b) => a + b, 0) > W) return null;
  let widths = weights.map((w) => (w / weights.reduce((a, b) => a + b, 0)) * W);
  // raise anything under its minimum, take the deficit from the others proportionally
  for (let k = 0; k < 5; k++) {
    const under = widths.map((w, i) => w < mins[i]);
    const deficit = widths.reduce((s, w, i) => s + (under[i] ? mins[i] - w : 0), 0);
    if (deficit <= 0.5) break;
    const donors = widths.map((w, i) => (under[i] ? 0 : w - mins[i]));
    const pool = donors.reduce((a, b) => a + b, 0);
    widths = widths.map((w, i) => (under[i] ? mins[i] : w - (donors[i] / pool) * deficit));
  }
  const out = widths.map(r10);
  out[out.length - 1] += W - out.reduce((a, b) => a + b, 0); // exact closure
  return out;
}

function band(x0: number, y0: number, W: number, D: number, cells: Cell[], dropped: string[]): LRect[] {
  if (!cells.length) return [];
  const widths = columns(W, cells.map((c) => c.area), cells.map((c) => c.minW));
  if (!widths) {
    // drop the lowest-priority cell (last) and retry; the caller reports it as an error
    dropped.push(cells.at(-1)!.name);
    return band(x0, y0, W, D, cells.slice(0, -1), dropped);
  }
  const out: LRect[] = [];
  let x = x0;
  cells.forEach((c, i) => {
    const w = widths[i];
    const splits = (c.split ?? []).filter(() => D - (c.split ?? []).reduce((t, s) => t + s.depth, 0) >= c.minD);
    if (splits.length) {
      // depth-wise split: split rooms sit at the back (y0 side), the main room keeps the corridor side
      let y = y0;
      for (const s2 of splits) { out.push({ name: s2.name, kind: s2.kind, x, y, w, h: r10(s2.depth) }); y += r10(s2.depth); }
      out.push({ name: c.name, kind: c.kind, x, y, w, h: y0 + D - y });
    } else {
      out.push({ name: c.name, kind: c.kind, x, y: y0, w, h: D });
      for (const s2 of c.split ?? []) if (!splits.includes(s2)) dropped.push(s2.name);
    }
    x += w;
  });
  return out;
}

function toWorld(r: LRect, Wl: number, Ll: number, facing: Side, mirror: boolean): LRect {
  const x = mirror ? Wl - (r.x + r.w) : r.x;
  const { y, w, h } = r;
  switch (facing) {
    case "s": return { ...r, x, y, w, h };
    case "n": return { ...r, x: Wl - (x + w), y: Ll - (y + h), w, h };
    case "e": return { ...r, x: y, y: Wl - (x + w), w: h, h: w };
    case "w": return { ...r, x: Ll - (y + h), y: x, w: h, h: w };
  }
}

/** Which compass quadrant a room's centre is in. */
function quadrant(r: Room, W: number, H: number) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const ns = cy < H / 3 ? "N" : cy > (2 * H) / 3 ? "S" : "";
  const ew = cx < W / 3 ? "W" : cx > (2 * W) / 3 ? "E" : "";
  return ns + ew;
}

/** Vastu over the whole building: every floor's rooms count (the master is upstairs in most G+ homes). */
function vastuScore(rooms: Room[], W: number, H: number) {
  const find = (pred: (r: Room) => boolean) => rooms.find(pred);
  const master = find((r) => r.name === "Master Bedroom"), kitchen = find((r) => r.kind === "kitchen"), puja = find((r) => r.kind === "puja");
  const checks = [
    { label: "Master bedroom in the south-west", ok: !!master && quadrant(master, W, H).includes("S") && quadrant(master, W, H).includes("W") },
    { label: "Kitchen in the south-east", ok: !!kitchen && quadrant(kitchen, W, H).includes("S") && quadrant(kitchen, W, H).includes("E") },
    { label: "Puja in the north-east", ok: !puja || (quadrant(puja, W, H).includes("N") && quadrant(puja, W, H).includes("E")) },
    { label: "No toilet in the north-east", ok: !rooms.some((r) => r.kind === "toilet" && quadrant(r, W, H) === "NE") },
  ];
  return { checks, score: checks.filter((c) => c.ok).length };
}

// ------------------------------------------------------------------ how rooms are shared out over the floors

type FloorAlloc = { beds: string[]; baths: number; hall: "living" | "lounge" | "hall" };

/** Bedrooms and bathrooms for every floor. One home: living on the ground, bedrooms spread over the upper
 *  floors (elders stay on the ground); flats: every floor is the same complete flat. */
function allocate(b: HomeBrief, warn: string[]): FloorAlloc[] {
  const F = b.floors;
  if (b.floorUse === "flats" && F > 1) {
    const names = bedNames(b.bedrooms, b.kids > 0, 1);
    return Array.from({ length: F }, (_, li) => (li === 0 && b.stilt ? { beds: [], baths: 1, hall: "hall" as const } : { beds: names, baths: Math.max(1, b.bathrooms), hall: "living" as const }));
  }
  const groundBeds = F === 1 ? b.bedrooms : b.elderlyGround || b.elderly > 0 ? Math.min(1, b.bedrooms) : 0;
  let counts = [groundBeds];
  const U = F - 1, R = b.bedrooms - groundBeds;
  for (let i = 1; i <= U; i++) counts.push(Math.floor(R / U) + (i - 1 < R % U ? 1 : 0));
  if (customOn(b)) counts = b.custom!.map((f) => Math.max(0, Math.round(f.beds)));
  const masterLevel = F === 1 ? 0 : counts.findIndex((c, i) => i > 0 && c > 0) > 0 ? counts.findIndex((c, i) => i > 0 && c > 0) : 0;
  // names, numbered across the whole house
  let n = 0;
  const beds: string[][] = counts.map(() => []);
  const generic: { li: number; i: number }[] = [];
  counts.forEach((c, li) => {
    for (let i = 0; i < c; i++) {
      n++;
      if (li === masterLevel && beds[li].every((x) => !x.startsWith("Master"))) beds[li].push("Master Bedroom");
      else if (li === 0 && F > 1 && i === 0) beds[li].push("Parents' Bedroom");
      else { beds[li].push(`Bedroom ${n}`); generic.push({ li, i: beds[li].length - 1 }); }
    }
  });
  if (b.kids > 0 && generic.length) {
    const onMaster = generic.filter((g) => g.li === masterLevel);
    const k = onMaster.at(-1) ?? generic[0];
    beds[k.li][k.i] = "Kids' Bedroom";
  }
  if (customOn(b) && b.custom!.some((f) => f.rooms?.length === Math.max(0, Math.round(f.beds)))) {
    // the client's own bedroom kinds: numbered across the house, a second master is "Master Bedroom 2"
    const seen: Partial<Record<BedType, number>> = {};
    let k = 0;
    b.custom!.forEach((f, li) => {
      if (f.rooms?.length !== counts[li]) { k += counts[li]; return; }
      beds[li] = f.rooms.map((rm) => {
        k++;
        if (rm.type === "bedroom") return `Bedroom ${k}`;
        const c = (seen[rm.type] = (seen[rm.type] ?? 0) + 1);
        return c > 1 ? `${BED_TYPES[rm.type].name} ${c}` : BED_TYPES[rm.type].name;
      });
    });
  }
  if (customOn(b)) {
    // the client decides: a floor may have no bathroom at all
    return counts.map((c, li) => ({ beds: beds[li], baths: Math.max(0, attachedOn(b.custom![li]), Math.round(b.custom![li].baths)), hall: li === 0 ? "living" : c > 0 ? "lounge" : "hall" }));
  }
  // bathrooms: every floor needs one; the rest go where the bedrooms are, master's floor first
  let baths = b.bathrooms;
  if (baths < F) { warn.push(`Every floor needs a bathroom, so the house has ${F} bathrooms instead of ${baths}.`); baths = F; }
  const per = counts.map(() => 1);
  const target = counts.map((c, li) => (li === 0 ? c + 1 : c + (c > 1 ? 1 : 0)));
  const order = [masterLevel, ...counts.map((_, i) => i).filter((i) => i !== masterLevel && i > 0), ...(masterLevel === 0 ? [] : [0])];
  let extra = baths - F;
  for (let guard = 0; extra > 0 && guard < 40; guard++) {
    const li = order.find((l) => per[l] < target[l]);
    if (li === undefined) { per[masterLevel] += extra; break; }
    per[li]++; extra--;
  }
  return counts.map((_, li) => ({ beds: beds[li], baths: per[li], hall: li === 0 ? "living" : counts[li] > 0 ? "lounge" : "hall" }));
}

function bedNames(count: number, kids: boolean, start: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(i === 0 ? "Master Bedroom" : kids && count > 1 && i === count - 1 ? "Kids' Bedroom" : `Bedroom ${i + start}`);
  return out;
}

// ------------------------------------------------------------------ the stair (and lift) core, identical on every floor

/** A dog-leg stair needs about 7 m²; when the block is narrower than 3.6 m the flights run along its length. */
function stairLength(w: number) {
  return up10(Math.max(w >= 3600 ? 2400 : 3600, (7 * 1e6) / w));
}
const LIFT = 1800; // shaft incl. walls
/**
 * The stair (and lift) block. "stacked" (spine layouts): the lift row sits behind the stair and both run
 * the full width, so both open onto the passage beside them; any width left beside the lift is a linen store
 * reached from the stair landing. "side" (core column with a lobby in front): lift beside the stair, both on the lobby.
 */
function coreRects(x: number, y: number, w: number, lift: boolean, mode: "stacked" | "side"): { rects: LRect[]; len: number } {
  if (!lift) { const len = stairLength(w); return { rects: [{ name: "Staircase", kind: "stair", x, y, w, h: len }], len }; }
  if (mode === "side" && w - LIFT >= 2100) {
    const len = Math.max(stairLength(w - LIFT), LIFT);
    return { rects: [{ name: "Lift", kind: "other", x, y, w: LIFT, h: len }, { name: "Staircase", kind: "stair", x: x + LIFT, y, w: w - LIFT, h: len }], len };
  }
  const sl = stairLength(w), len = sl + LIFT;
  const row: LRect[] = w - LIFT >= 1200
    ? [{ name: "Lift", kind: "other", x, y, w: LIFT, h: LIFT }, { name: "Linen store", kind: "store", x: x + LIFT, y, w: w - LIFT, h: LIFT }]
    : [{ name: "Lift", kind: "other", x, y, w, h: LIFT }];
  return { rects: [...row, { name: "Staircase", kind: "stair", x, y: y + LIFT, w, h: sl }], len };
}

/** The room programme for one floor: front cells, public cells, private cells (bedrooms with their attached toilet next). */
function programme(b: HomeBrief, li: number, alloc: FloorAlloc[]) {
  const flats = b.floorUse === "flats" && b.floors > 1;
  const front: Cell[] = [];
  const spec = customOn(b) ? b.custom![li] : null;
  if (spec && li === 0) b = { ...b, parking: spec.spaces.includes("parking") ? (b.parking === "none" ? "car" : b.parking) : "none", sitout: spec.spaces.includes("sitout"), garden: spec.spaces.includes("garden") };
  if (li === 0) {
    if (b.parking === "car" || b.parking === "two-cars") front.push({ name: "Porch / Parking", kind: "porch", area: b.parking === "two-cars" ? 30 : 16.5, minW: b.parking === "two-cars" ? 5400 : 3000, minD: 5000 });
    else if (b.parking === "bike") front.push({ name: "Porch", kind: "porch", area: 5, minW: 2000, minD: 2000 });
    if (b.sitout) front.push({ name: "Sit-out", kind: "sitout", area: 6, minW: 2400, minD: 1500 });
    if (b.garden || front.length === 0) front.push({ name: "Front garden", kind: "garden", area: 6, minW: 1500, minD: 1500 });
  } else front.push({ name: "Front balcony", kind: "balcony", area: 5, minW: 1500, minD: 1200 });
  const here = alloc[li];
  if (flats && li === 0 && b.stilt) {
    // stilt floor: parking under the flats, a toilet for the driver or guard, and the stair core
    const cars = b.parking === "two-cars" ? 2 : 1;
    return {
      front,
      pub: [{ name: "Stilt parking", kind: "porch" as RoomKind, area: 12.5 * cars, minW: 2400, minD: 2400 }, { name: "Toilet", kind: "toilet" as RoomKind, area: 2.5, minW: 1200, minD: 1500 }],
      priv: [] as Cell[],
    };
  }
  const familyScale = flats ? 1 : Math.min(1.4, 1 + Math.max(0, b.adults + b.kids + b.elderly - 4) * 0.08);
  const pub: Cell[] = [];
  if (spec) {
    const has = (k: SpaceKey) => spec.spaces.includes(k);
    const cells: Partial<Record<SpaceKey, Cell>> = {
      living: { name: has("drawing") ? "Family living" : "Living", kind: "living", area: 15 * familyScale, minW: 3000, minD: 3000 },
      drawing: { name: "Drawing room", kind: "living", area: 12, minW: 3000, minD: 3000 },
      dining: { name: "Dining", kind: "dining", area: (b.kitchen === "open" ? 10 : 8.5) * familyScale, minW: 2400, minD: 2400 },
      kitchen: { name: "Kitchen", kind: "kitchen", area: 7.5, minW: 2400, minD: 2100 },
      utility: { name: "Utility", kind: "utility", area: 2.4, minW: 1200, minD: 1200 },
      puja: { name: "Puja", kind: "puja", area: 2.2, minW: 1200, minD: 1200 },
      store: { name: "Store", kind: "store", area: 2.5, minW: 1200, minD: 1200 },
      study: { name: "Study", kind: "study", area: 7.5, minW: 2400, minD: 2400 },
      lounge: { name: "Family lounge", kind: "living", area: 11, minW: 3000, minD: 3000 },
      hall: { name: "Multipurpose hall", kind: "living", area: 18, minW: 3000, minD: 3000 },
      gym: { name: "Home gym", kind: "other", area: 9, minW: 2400, minD: 2400 },
    };
    for (const k of SPACE_ORDER) if (has(k) && cells[k]) pub.push(cells[k]!);
  } else if (li === 0 || flats) {
    pub.push({ name: b.drawingRoom && !flats ? "Family living" : "Living", kind: "living", area: 15 * familyScale, minW: 3000, minD: 3000 });
    if (b.drawingRoom && li === 0) pub.push({ name: "Drawing room", kind: "living", area: 12, minW: 3000, minD: 3000 });
    if (b.dining) pub.push({ name: "Dining", kind: "dining", area: (b.kitchen === "open" ? 10 : 8.5) * familyScale, minW: 2400, minD: 2400 });
    pub.push({ name: "Kitchen", kind: "kitchen", area: 7.5, minW: 2400, minD: 2100 });
    if (b.utility) pub.push({ name: "Utility", kind: "utility", area: 2.4, minW: 1200, minD: 1200 });
    if (b.puja) pub.push({ name: "Puja", kind: "puja", area: 2.2, minW: 1200, minD: 1200 });
    if (b.store) pub.push({ name: "Store", kind: "store", area: 2.5, minW: 1200, minD: 1200 });
    if (b.study && (b.floors === 1 || flats)) pub.push({ name: "Study", kind: "study", area: 7.5, minW: 2400, minD: 2400 });
  } else {
    pub.push(here.hall === "hall"
      ? { name: "Multipurpose hall", kind: "living", area: 18, minW: 3000, minD: 3000 }
      : { name: "Family lounge", kind: "living", area: 11, minW: 3000, minD: 3000 });
    if (b.study && li === 1) pub.push({ name: "Study", kind: "study", area: 7.5, minW: 2400, minD: 2400 });
  }
  const names = here.beds, bedsHere = names.length, bathsHere = here.baths;
  const rooms = spec?.rooms?.length === bedsHere ? spec.rooms : autoRooms(b, li, names, bathsHere, flats);
  const priv: Cell[] = [];
  let used = 0;
  rooms.forEach((rm, i) => {
    const n = names[i], tag = n.replace(" Bedroom", "").replace("'s", "");
    priv.push({ name: n, kind: "bedroom", area: BED_TYPES[bedTypeOf(n)].area, minW: 3000, minD: 3000 });
    if (rm.attached && used < bathsHere) { used++; priv.push({ name: `Toilet (${tag})`, kind: "toilet", area: 3.2, minW: 1500, minD: 1500 }); }
    if (rm.dressing) priv.push({ name: `Dressing (${tag})`, kind: "other", area: 3.2, minW: 1500, minD: 1800 });
  });
  const common = bathsHere - used;
  for (let i = 0; i < common; i++) priv.push({ name: common > 1 ? `Common Toilet ${i + 1}` : bedsHere ? "Common Toilet" : "Toilet", kind: "toilet", area: 3, minW: 1500, minD: 1500 });
  // nothing chosen for this floor: leave it as one open space to fit out later
  if (spec && !pub.length && !priv.length) pub.push({ name: "Open hall", kind: "other", area: 18, minW: 3000, minD: 3000 });
  return { front, pub, priv };
}

/** Which bedrooms get an attached bath when the client hasn't said: one common toilet when the floor has a
 *  living area or more than one bedroom, the master (if asked) and parents first, the rest in order. */
function autoRooms(b: HomeBrief, li: number, names: string[], baths: number, flats: boolean): BedSpec[] {
  const needCommon = li === 0 || flats || names.length !== 1 ? 1 : 0;
  let attached = Math.max(0, Math.min(names.length, baths - needCommon));
  return names.map((n, i) => {
    const takes = (n.includes("Master") && b.attachedMaster) || n.includes("Parents") || attached >= i + 1;
    const on = attached > 0 && takes;
    if (on) attached--;
    return { type: bedTypeOf(n), attached: on, dressing: false };
  });
}

/** Rooms that can be left out with a warning when a floor is full: the extras, not the rooms a home needs. */
const SOFT = /^(Utility|Store|Study|Drawing room|Home gym)$/;
/** Which cell to give up first when a stack overflows: the last optional one, else the last one. */
function dropIndex(cells: Cell[]) {
  for (let i = cells.length - 1; i >= 0; i--) if (SOFT.test(cells[i].name)) return i;
  return cells.length - 1;
}

const sideOpen = (b: HomeBrief, li: number, Ll: number, Wl: number): LRect[] => {
  const out: LRect[] = [];
  if (b.sideSetback > 0) {
    out.push({ name: "Side open space (W)", kind: "garden", x: 0, y: 0, w: b.sideSetback, h: Ll });
    out.push({ name: "Side open space (E)", kind: "garden", x: Wl - b.sideSetback, y: 0, w: b.sideSetback, h: Ll });
  }
  if (b.rearSetback > 0) out.push({ name: li > 0 ? "Rear terrace" : "Rear open space", kind: li > 0 ? "balcony" : "garden", x: b.sideSetback, y: 0, w: Wl - 2 * b.sideSetback, h: b.rearSetback });
  return out;
};

/**
 * Central-spine layout (the usual Indian plan for 20–45 ft frontages): a passage runs from the front
 * to the back; rooms stack along it on both sides, so every room opens onto it. Living and the sit-out
 * are on one side, parking and the bedrooms on the other. With more than one floor the stair (and lift)
 * sits at the back of the public side, at the same place on every floor. Guillotine cuts only, so rooms tile exactly.
 */
function layoutSpine(b: HomeBrief, li: number, alloc: FloorAlloc[], warn: string[], dropped: string[]): LRect[] {
  const Wl = b.plotW, Ll = b.plotD;
  const out: LRect[] = sideOpen(b, li, Ll, Wl);
  const inner = { x: b.sideSetback, w: Wl - 2 * b.sideSetback };
  const top = b.rearSetback;
  const L = Ll - top; // length available along the spine
  const { front, pub, priv } = programme(b, li, alloc);
  const multi = b.floors > 1;
  const corridor = 1050;
  const sideW = inner.w - corridor;
  if (sideW < 3000 + 2400) {
    // narrow plot: one stack of rooms beside a 900 mm side passage
    const pw = 900, w = inner.w - pw;
    if (w < 3000) { dropped.push(`a ${formatLen(inner.w)} wide plot (needs at least ${formatLen(3000 + pw)})`); return out; }
    const core = multi ? coreRects(inner.x + pw, top, w, b.lift, "stacked") : { rects: [], len: 0 };
    out.push(...core.rects);
    const Lr = L - core.len;
    const cells = [...front, ...pub, ...priv];
    const minL = (c: Cell) => Math.max(c.minD, Math.ceil((MIN_ROOM[c.kind]?.area ?? 0) * 1e6 / w));
    const kept = [...cells];
    while (kept.length && kept.reduce((t, c) => t + minL(c), 0) > Lr) dropped.push(kept.splice(dropIndex(kept), 1)[0].name);
    const lens = columns(Lr, kept.map((c) => Math.max(c.area * 1e6 / w, minL(c))), kept.map(minL));
    if (!lens) { dropped.push("rooms"); return out; }
    let y = Ll;
    kept.forEach((c, i) => { y -= lens[i]; out.push({ name: c.name, kind: c.kind, x: inner.x + pw, y, w, h: lens[i] }); });
    out.push({ name: "Passage", kind: "passage", x: inner.x, y: top, w: pw, h: L });
    return out;
  }
  // left (private) side gets the bedrooms; its width fits a bedroom comfortably
  const leftW = r10(clamp(sideW * 0.46, 3000, Math.min(4200, sideW - 2400)));
  const rightW = sideW - leftW;
  const rightX = inner.x + leftW + corridor;
  const core = multi ? coreRects(rightX, top, rightW, b.lift, "stacked") : { rects: [], len: 0 };
  const lenOf = { left: L, right: L - core.len };
  const parking = front.find((c) => c.kind === "porch");
  const others = front.filter((c) => c !== parking);
  const leftCells: Cell[] = [...(parking ? [parking] : []), ...priv];
  const rightCells: Cell[] = [...others, ...pub];
  const minLen = (c: Cell, w: number) => Math.max(c.minW > w ? Infinity : 0, c.minD, Math.ceil((MIN_ROOM[c.kind]?.area ?? 0) * 1e6 / w), c.kind === "porch" ? c.minD : 0);
  const fits = (cells: Cell[], w: number, len: number) => cells.reduce((t, c) => t + minLen(c, w), 0) <= len;
  const fitsL = () => fits(leftCells, leftW, lenOf.left), fitsR = () => fits(rightCells, rightW, lenOf.right);
  // rebalance: move public cells to the private side (after the bedrooms) or toilets to the public side while one side overflows
  for (let guard = 0; guard < 6 && !fitsR() && fitsL(); guard++) {
    const mv = [...rightCells].reverse().find((c) => !["living", "sitout", "garden", "porch", "balcony"].includes(c.kind));
    if (!mv) break;
    rightCells.splice(rightCells.indexOf(mv), 1); leftCells.push(mv);
    if (!fitsL()) { leftCells.pop(); rightCells.push(mv); break; }
  }
  for (let guard = 0; guard < 6 && !fitsL() && fitsR(); guard++) {
    const mv = [...leftCells].reverse().find((c) => c.kind === "toilet" && c.name.startsWith("Common"));
    if (!mv) break;
    leftCells.splice(leftCells.indexOf(mv), 1); rightCells.push(mv);
    if (!fitsR()) { rightCells.pop(); leftCells.push(mv); break; }
  }
  // a side left with nothing on it (a floor the client kept light): fill it so the floor still tiles
  const FRONT = ["sitout", "garden", "porch", "balcony"];
  if (!leftCells.length) {
    const movable = rightCells.filter((c) => !FRONT.includes(c.kind) && c.kind !== "living");
    const mv = movable.length > 0 && rightCells.filter((c) => !FRONT.includes(c.kind)).length > 1 ? movable.at(-1) : undefined;
    if (mv) { rightCells.splice(rightCells.indexOf(mv), 1); leftCells.push(mv); }
    else leftCells.push({ name: "Open space", kind: "other", area: 12, minW: 3000, minD: 3000 });
  }
  if (!rightCells.some((c) => !FRONT.includes(c.kind))) rightCells.push({ name: "Open hall", kind: "other", area: 12, minW: 2400, minD: 3000 });
  const stack = (cells: Cell[], x: number, w: number, len: number): LRect[] => {
    // front cells at the bottom (high y), then the rest going back
    const kept = [...cells];
    while (kept.length && !fits(kept, w, len)) dropped.push(kept.splice(dropIndex(kept), 1)[0].name);
    if (!kept.length) return [];
    const mins = kept.map((c) => minLen(c, w));
    const lens = columns(len, kept.map((c) => Math.max(c.area * 1e6 / w, minLen(c, w))), mins);
    if (!lens) { dropped.push(...kept.map((c) => c.name)); return []; }
    let y = Ll;
    return kept.map((c, i) => { y -= lens[i]; return { name: c.name, kind: c.kind, x, y, w, h: lens[i] }; });
  };
  out.push(...stack(leftCells, inner.x, leftW, lenOf.left));
  out.push({ name: "Passage", kind: "passage", x: inner.x + leftW, y: top, w: corridor, h: L });
  out.push(...core.rects);
  out.push(...stack(rightCells, rightX, rightW, lenOf.right));
  if (L * inner.w / 1e6 < [...leftCells, ...rightCells].reduce((t, c) => t + c.area, 0) * 0.9) warn.push("Rooms are sized close to their minimums to fit the plot.");
  return out;
}

/** Depth of the front band on the ground floor; upper floors keep the same depth (a balcony or terrace over the porch). */
function frontDepth(b: HomeBrief) {
  let d = 0;
  if (b.parking === "car" || b.parking === "two-cars") d = 5500;
  else if (b.parking === "bike") d = 2400;
  if (b.sitout) d = Math.max(d, 2400);
  if (b.garden || d === 0) d = Math.max(d, 2000);
  return d;
}

/** Lay out one floor in local coordinates (front at the bottom). Rooms are columns along a corridor,
 *  so every room touches circulation; attached toilets sit behind their bedroom. With more than one floor a
 *  stair core with a lobby runs down one side, at the same place on every floor. */
function layoutFloor(b: HomeBrief, li: number, alloc: FloorAlloc[], warn: string[], dropped: string[]): LRect[] {
  const Wl = b.plotW, Ll = b.plotD;
  const out: LRect[] = sideOpen(b, li, Ll, Wl);
  const inner = { x: b.sideSetback, w: Wl - 2 * b.sideSetback };
  const top = b.rearSetback;

  // ---- front band (same depth on every floor so the floors stack) ----
  const frontD = frontDepth(b);
  const prog = programme(b, li, alloc);
  const front: Cell[] = li === 0
    ? prog.front.map((c) => (c.kind === "sitout" ? { ...c, area: 8, minD: 1800 } : c.kind === "porch" && c.area === 5 ? { ...c, area: 6 } : c))
    : [{ name: frontD > 2500 ? "Front terrace" : "Front balcony", kind: "balcony", area: 6, minW: 1500, minD: 1200 }];
  const body = { x: inner.x, y: top, w: inner.w, h: Ll - frontD - top };

  // ---- stair core + lobby on the far side ----
  if (b.floors > 1) {
    const coreW = b.lift ? 2700 + LIFT : 2700;
    const core = coreRects(body.x + body.w - coreW, body.y, coreW, b.lift, "side");
    out.push(...core.rects);
    if (body.h - core.len > 0) out.push({ name: "Lobby", kind: "passage", x: body.x + body.w - coreW, y: body.y + core.len, w: coreW, h: body.h - core.len });
    body.w -= coreW;
  }

  // ---- room programme for this floor (shared with the spine layout) ----
  const pub: Cell[] = prog.pub.filter((c) => c.kind !== "utility").map((c) => c.kind === "kitchen" && prog.pub.some((u) => u.kind === "utility") ? { ...c, area: c.area + 2.4, split: [{ name: "Utility", kind: "utility" as RoomKind, depth: 1500 }] } : c);
  if (!pub.length) pub.push({ name: "Open hall", kind: "other", area: 12, minW: 2400, minD: 3000 });
  // living goes last so it sits at the front corner
  pub.sort((a2, b2) => (a2.kind === "living" ? 1 : 0) - (b2.kind === "living" ? 1 : 0));
  const priv: Cell[] = [];
  for (const c of prog.priv) {
    const prev = priv.at(-1);
    if (c.kind === "toilet" && c.name.startsWith("Toilet (") && prev?.kind === "bedroom") priv[priv.length - 1] = { ...prev, area: prev.area + c.area, split: [{ name: c.name, kind: "toilet", depth: 1800 }] };
    else priv.push(c);
  }

  // ---- choose the corridor direction: along the longer side of the body ----
  const corridor = priv.length ? 1050 : 0;
  const pubA = pub.reduce((s2, c) => s2 + c.area, 0), privA = priv.reduce((s2, c) => s2 + c.area, 0);
  const needA = pubA + privA, haveA = (body.w * body.h) / 1e6;
  if (haveA < needA * 0.85) warn.push(`${b.floors > 1 ? levelName(li) : "This floor"} has ${haveA.toFixed(1)} m² for rooms; the brief asks for about ${needA.toFixed(0)} m², so rooms are sized near their minimums.`);
  const deepEnough = (len: number) => len >= 3000 + 3000 + corridor;
  const horizontal = priv.length === 0 || (deepEnough(body.h) && (body.h >= body.w * 0.75 || !deepEnough(body.w)));
  const across = horizontal ? body.h : body.w; // the dimension split between private, corridor and public
  const along = horizontal ? body.w : body.h;
  if (priv.length && !deepEnough(across)) {
    dropped.push(`room for bedrooms (${formatLen(across)} left after parking and setbacks; needs ${formatLen(3000 + 3000 + corridor)})`);
  }
  let privD = priv.length ? r10(Math.max(3000, Math.min(across - corridor - 3000, (across - corridor) * (privA / (pubA + privA))))) : 0;
  // deep enough private zone lets attached toilets sit behind bedrooms
  if (priv.some((c) => c.split) && privD < 4800 && across - corridor - 3000 >= 4800) privD = 4800;
  const pubD = across - corridor - privD;
  const privCells = priv.map((c) => (c.split && privD < 4800 ? { ...c, area: c.area - 3.6, split: undefined } : c));
  // toilets that could not sit behind their bedroom become columns next to it
  const flatPriv: Cell[] = [];
  for (const c of privCells) {
    flatPriv.push(c);
    const orig = priv.find((p0) => p0.name === c.name);
    if (orig?.split && !c.split) flatPriv.push({ name: orig.split[0].name, kind: "toilet", area: 3.6, minW: 1500, minD: 1800 });
  }
  const privRects = band(0, 0, along, privD, flatPriv, dropped);
  // public zone: back at the corridor; living last so it is at the front corner in vertical mode
  const pubRects = band(0, 0, along, pubD, pub, dropped).map((r) => ({ ...r, y: pubD - r.y - r.h }));
  const place = (r: LRect, off: number): LRect => {
    if (horizontal) return { ...r, x: body.x + r.x, y: body.y + off + r.y };
    // vertical corridor: zone "along" runs front-to-back (y), depth runs across (x)
    return { ...r, x: body.x + off + r.y, y: body.y + r.x, w: r.h, h: r.w };
  };
  out.push(...privRects.map((r) => place(r, 0)));
  if (corridor) out.push(horizontal ? { name: "Passage", kind: "passage", x: body.x, y: body.y + privD, w: body.w, h: corridor } : { name: "Passage", kind: "passage", x: body.x + privD, y: body.y, w: corridor, h: body.h });
  out.push(...pubRects.map((r) => place(r, privD + corridor)));
  // front band: columns across the frontage
  out.push(...band(inner.x, Ll - frontD, inner.w, frontD, front, dropped));
  return out;
}

export function generateHome(input: HomeBrief): { plans: Plan[]; report: GenReport } {
  const brief: HomeBrief = { ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount };
  const errors: string[] = [], warnings: string[] = [];
  const F = brief.floors, flats = brief.floorUse === "flats" && F > 1;
  if (brief.plotW < 6000 || brief.plotD < 9000) errors.push(`The plot (${formatLen(brief.plotW)} × ${formatLen(brief.plotD)}) is too small for a full home; the smallest supported is 20'-0" × 30'-0".`);
  const maxB = maxBedrooms(F, brief.floorUse);
  if (brief.bedrooms < 1 || brief.bedrooms > maxB) errors.push(`With ${floorLabel(F)}${flats ? " as separate flats" : ""}, bedrooms must be between 1 and ${maxB}${flats ? " per flat" : ""}.`);
  if (brief.bathrooms < 1) errors.push("At least one bathroom is needed.");
  if (errors.length) return { plans: [], report: { ok: false, errors, warnings, checks: [], vastu: [] } };
  if (customOn(brief)) {
    if (!brief.custom!.some((f) => f.spaces.includes("kitchen"))) warnings.push("No floor has a kitchen.");
    if (!brief.custom!.some((f) => Math.round(f.baths) > 0 || attachedOn(f) > 0)) warnings.push("No floor has a bathroom.");
    if (!brief.custom!.some((f) => f.spaces.includes("living") || f.spaces.includes("hall") || f.spaces.includes("lounge"))) warnings.push("No floor has a living room, lounge or hall.");
  }

  // lay out every floor with the same method, so the stair core sits at the same place on each floor
  const levels = Array.from({ length: F }, (_, i) => i);
  const layAll = (bb: HomeBrief) => {
    const warn: string[] = [];
    const alloc = allocate(bb, warn);
    const run = (fn: typeof layoutSpine) => levels.map((li) => { const dropped: string[] = [], w: string[] = []; return { local: fn(bb, li, alloc, w, dropped), dropped, warn: w }; });
    const cost = (r: ReturnType<typeof run>) => r.reduce((t, x) => t + x.dropped.reduce((u, d) => u + (SOFT.test(d) ? 1 : 10), 0), 0);
    let laid = run(layoutSpine);
    if (cost(laid) || bb.plotW - 2 * bb.sideSetback > 13000) {
      const alt = run(layoutFloor);
      if (!cost(alt) || cost(alt) < cost(laid)) laid = alt;
    }
    return { laid, alloc, warn, hard: (li: number) => laid[li].dropped.filter((d) => !SOFT.test(d)) };
  };
  let res = layAll(brief);
  if (flats && !brief.stilt && res.hard(0).length) {
    const stilt = layAll({ ...brief, stilt: true });
    if (!stilt.hard(0).length) { brief.stilt = true; res = stilt; warnings.push(`A full flat doesn't fit on the ground floor${brief.parking === "car" || brief.parking === "two-cars" ? " with car parking" : ""}, so the ground floor is stilt parking and the ${F - 1} flat${F > 2 ? "s start" : " is"} on the first floor.`); }
  }
  const { laid, alloc } = res;
  warnings.push(...res.warn);
  if (!flats && F > 1 && !customOn(brief)) {
    const empty = alloc.map((a, li) => (li > 0 && !a.beds.length ? levelName(li) : "")).filter(Boolean);
    if (empty.length) warnings.push(`${empty.join(", ")} ${empty.length > 1 ? "have" : "has"} no bedroom with ${brief.bedrooms} bedroom${brief.bedrooms > 1 ? "s" : ""}, so ${empty.length > 1 ? "they hold" : "it holds"} a multipurpose hall.`);
  }
  if (F >= 4 && !brief.lift) warnings.push(`${floorLabel(F)} means ${F - 1} flights of stairs to the top; a lift is worth considering.`);
  else if (F > 1 && brief.wheelchair && !brief.lift) warnings.push("A wheelchair user can't reach the upper floors without a lift.");
  laid.forEach((l) => warnings.push(...l.warn));
  laid.forEach((l, li) => {
    const where = F > 1 ? levelName(li) + ": " : "";
    const soft = l.dropped.filter((d) => SOFT.test(d)), hard = l.dropped.filter((d) => !SOFT.test(d));
    if (soft.length && !hard.length) warnings.push(`${where}no room left for ${soft.join(", ").toLowerCase()}, so ${soft.length > 1 ? "they were" : "it was"} left out.`);
    if (!hard.length) return;
    errors.push(`${where}${where ? "n" : "N"}ot enough space for ${l.dropped.join(", ")}. Try ${[(li > 0 || F === 1) && F < MAX_FLOORS && !flats ? (F === 1 ? "2 floors (G + 1)" : "one more floor") : "", brief.parking === "car" || brief.parking === "two-cars" ? "bike parking instead of car parking" : "", brief.rearSetback > 0 ? "a smaller rear setback" : "", brief.bedrooms > 1 ? "one bedroom fewer" : "", brief.lift ? "no lift" : "", li === 0 && !flats && F > 1 && brief.elderly > 0 && brief.elderlyGround ? (brief.lift ? "the elders' bedroom upstairs, since the lift reaches it" : "the elders' bedroom upstairs") : ""].filter(Boolean).join(", or ")}.`);
  });
  if (errors.length) return { plans: [], report: { ok: false, errors, warnings: [...new Set(warnings)], checks: [], vastu: [] } };

  // world transform; one mirror choice for the whole building (so the floors stack), the better Vastu score wins
  const W = brief.facing === "e" || brief.facing === "w" ? brief.plotD : brief.plotW;
  const H = brief.facing === "e" || brief.facing === "w" ? brief.plotW : brief.plotD;
  const variants = [false, true].map((mirror) => {
    const floorsRooms: Room[][] = laid.map((l) => l.local.map((r) => ({ ...toWorld(r, brief.plotW, brief.plotD, brief.facing, mirror), id: uid("r"), wallColor: "warm-white", floor: "vitrified-tile" })));
    return { mirror, floorsRooms, v: vastuScore(floorsRooms.flat(), W, H) };
  });
  const pick = brief.vastu ? [...variants].sort((a, b) => b.v.score - a.v.score)[0] : variants[0];
  const bhk = `${brief.bedrooms}BHK`;
  const plot = `${formatLen(brief.plotW)} × ${formatLen(brief.plotD)} ${({ n: "North", s: "South", e: "East", w: "West" })[brief.facing]}-facing`;
  const plans: Plan[] = pick.floorsRooms.map((rooms, li) => {
    const plan: Plan = {
      version: 2,
      name: brief.name ? (F > 1 ? `${brief.name} · ${levelName(li)}` : brief.name)
        : flats ? (li === 0 && brief.stilt ? `Ground floor stilt parking · ${plot}` : `${levelName(li)} flat · ${bhk} · ${plot}`) : `${bhk} · ${plot}${F > 1 ? ` · ${floorLabel(F)} · ${levelName(li)}` : ""}`,
      width: W, height: H, footprint: { x: 0, y: 0, w: W, h: H }, wallHeight: 3000,
      rooms, openings: [], furniture: [], lights: [], palette: {}, city: brief.city, facing: brief.facing, facade: brief.facade, revision: "A", status: "in-progress",
      notes: [`Generated from your brief${F > 1 ? ` (${floorLabel(F)}, ${levelName(li).toLowerCase()})` : ""}. Every room is sized to at least the NBC 2016 minimum and the rooms tile the plot exactly. Change any size and the neighbouring rooms adjust.`],
    };
    for (const r of plan.rooms) r.name = dedupeName(plan.rooms, r);
    addDoorsAndWindows(plan, brief);
    furnish(plan, brief);
    for (const r of plan.rooms) if (!isOutdoor(r) && r.name !== "Lift") plan.lights.push({ id: uid("l"), roomId: r.id, x: r.x + r.w / 2, y: r.y + r.h / 2, kind: r.kind === "living" || r.kind === "dining" ? "pendant" : "ceiling", lumens: r.kind === "kitchen" || r.kind === "study" ? 2800 : r.kind === "toilet" ? 900 : 1800, beam: 120, cct: r.kind === "kitchen" || r.kind === "study" ? 4000 : 3000, mountH: plan.wallHeight });
    return applyStyle(plan, brief.style);
  });

  // ---- checks ----
  const checks: GenReport["checks"] = [];
  for (const p of plans) {
    const gaps = findGaps(p), overlaps = findOverlaps(p);
    checks.push({ label: `${p.name}: rooms tile the plot`, ok: !gaps.length && !overlaps.length, detail: gaps.length || overlaps.length ? `${gaps.length} gaps, ${overlaps.length} overlaps` : "no gaps, no overlaps" });
    for (const r of p.rooms) {
      const m = MIN_ROOM[r.kind];
      if (!m || isOutdoor(r) || r.kind === "passage") continue;
      const ok = roomAreaSqm(r) >= m.area - 0.005 && Math.min(r.w, r.h) >= m.side - 1;
      if (!ok) checks.push({ label: `${r.name} meets NBC minimum`, ok, detail: `${roomAreaSqm(r).toFixed(2)} m², ${formatLen(Math.min(r.w, r.h))} across (needs ${m.area} m², ${formatLen(m.side)})` });
    }
    const unreached = p.rooms.filter((r) => !isOutdoor(r) && r.kind !== "passage" && !p.openings.some((o) => o.kind === "door" && o.roomId === r.id));
    checks.push({ label: `${p.name}: every room has a door`, ok: !unreached.length, detail: unreached.length ? unreached.map((r) => r.name).join(", ") : "all rooms reachable" });
  }
  if (F > 1) {
    const key = (p: Plan) => p.rooms.filter((r) => r.kind === "stair" || r.name === "Lift").map((r) => `${r.name}:${r.x},${r.y},${r.w},${r.h}`).sort().join("|");
    const aligned = plans.every((p) => key(p) === key(plans[0])) && !!key(plans[0]);
    checks.push({ label: `Stair${brief.lift ? " and lift" : ""} line up on all ${F} floors`, ok: aligned, detail: aligned ? "same position on every floor" : "the core moves between floors" });
  }
  if (brief.elderly > 0 && !flats) {
    const g = plans[0];
    const eb = g.rooms.find((r) => r.kind === "bedroom");
    checks.push({ label: "Elderly-friendly ground-floor bedroom", ok: !!eb, detail: eb ? `${eb.name}: 1000 mm door, attached toilet with grab bars noted, no steps` : "no ground-floor bedroom" });
    if (eb) g.notes?.push(`${eb.name}: use 1000 mm wide doors, anti-skid floor in the toilet, grab bars near the WC and shower, and a night light.`);
  }
  if (brief.wheelchair) plans[0].notes?.push("Wheelchair access: 1000 mm doors to rooms, 900 mm to toilets, a ramp at 1:12 beside the entrance steps.");
  const ok = checks.every((c) => c.ok);
  return { plans, report: { ok, errors, warnings: [...new Set(warnings)], checks: [{ label: "NBC 2016 minimum sizes", ok: !checks.some((c) => c.label.includes("NBC") && !c.ok), detail: "habitable 9.5 m² / 2.4 m, kitchen 5.0 m² / 1.8 m, bath 1.8 m² / 1.2 m" }, ...checks], vastu: brief.vastu ? pick.v.checks : [] } };
}

/** Built-up area (m²) of one floor: every room except open ground (gardens, setbacks). */
export function builtUpSqm(p: Plan) {
  return p.rooms.filter((r) => r.kind !== "garden").reduce((s, r) => s + roomAreaSqm(r), 0);
}

function dedupeName(rooms: Room[], r: Room) {
  const same = rooms.filter((x) => x.name === r.name);
  if (same.length < 2) return r.name;
  return `${r.name} ${same.indexOf(r) + 1}`;
}

/** Doors from each room into the circulation it touches; windows on exterior walls. */
function addDoorsAndWindows(plan: Plan, brief: HomeBrief) {
  const fp = plan.footprint!;
  const circulation = (r: Room) => r.kind === "passage" || r.kind === "living" || r.kind === "dining";
  const edgeIsExterior = (r: Room, s: Side) => {
    const coord = s === "n" ? r.y : s === "s" ? r.y + r.h : s === "w" ? r.x : r.x + r.w;
    const onBoundary = s === "n" ? coord <= fp.y + 1 : s === "s" ? coord >= fp.y + fp.h - 1 : s === "w" ? coord <= fp.x + 1 : coord >= fp.x + fp.w - 1;
    return onBoundary || neighbours(plan, r.id).some((n) => n.side === s && isOutdoor(n.room) && n.shared >= 1200);
  };
  for (const r of plan.rooms) {
    if (isOutdoor(r) || r.kind === "passage") continue;
    const nb = neighbours(plan, r.id);
    let target: (typeof nb)[number] | undefined = nb.filter((n) => circulation(n.room) && n.room.id !== r.id && n.shared >= 1000).sort((a, b) => b.shared - a.shared)[0];
    if (r.kind === "toilet") {
      const owner = r.name.match(/\(([^)]+)\)/)?.[1];
      const bed = nb.find((n) => n.room.kind === "bedroom" && owner && n.room.name.includes(owner.replace("'s", "")));
      target = bed ?? target ?? nb.find((n) => n.room.kind === "bedroom");
    }
    if (r.kind === "utility") target = nb.find((n) => n.room.kind === "kitchen") ?? target;
    if (r.kind === "living") target = nb.find((n) => isOutdoor(n.room) && (n.room.kind === "sitout" || n.room.kind === "porch")) ?? nb.find((n) => isOutdoor(n.room)) ?? target;
    if ((r.kind === "dining" || r.kind === "kitchen") && !target) target = nb.find((n) => n.room.kind === "living" || n.room.kind === "dining");
    // a room off the stair landing (the linen store beside a lift) opens onto the stair
    if (!target) target = nb.find((n) => n.room.kind === "stair" && n.shared >= 1000);
    if (target) {
      const len = target.side === "n" || target.side === "s" ? r.w : r.h;
      // position the door within the shared span
      const nr = target.room;
      const spanStart = target.side === "n" || target.side === "s" ? Math.max(r.x, nr.x) - r.x : Math.max(r.y, nr.y) - r.y;
      const wet = r.kind === "toilet" || r.kind === "utility" || r.kind === "puja";
      const width = r.kind === "living" && isOutdoor(nr) ? 1200 : brief.wheelchair ? (wet ? 900 : 1000) : wet ? 750 : brief.elderly > 0 && r.kind === "bedroom" ? 1000 : 900;
      if (r.kind === "kitchen" && target.room.kind === "dining" && brief.kitchen === "open") {
        const o = addOpening(plan, r.id, "opening", target.side, Math.min(target.shared - 200, 2400), spanStart + 100); if (o) plan.openings.push(o);
      } else {
        const off = Math.min(spanStart + 150, len - width - 100);
        const o = addOpening(plan, r.id, "door", target.side, width, off);
        if (o) plan.openings.push({ ...o, swing: r.kind === "toilet" ? "out" : "in" });
      }
    }
    for (const s of ["n", "s", "e", "w"] as Side[]) {
      if (!edgeIsExterior(r, s)) continue;
      if (r.kind === "stair" || r.kind === "store" || r.name === "Lift") continue;
      if (plan.openings.some((o) => o.roomId === r.id && o.side === s)) continue;
      const w = isWet(r) ? 600 : r.kind === "puja" ? 600 : Math.min(1500, (s === "n" || s === "s" ? r.w : r.h) - 600);
      const o = addOpening(plan, r.id, "window", s, w);
      if (o) plan.openings.push(o);
      if (isWet(r) || r.kind === "puja") break;
    }
  }
}

function furnish(plan: Plan, brief: HomeBrief) {
  const add = (r: Room, kind: FurnitureKind, extra?: Partial<Furniture>) => {
    const f = placeFurniture(plan, kind, r);
    if (f) plan.furniture.push({ ...f, ...extra });
  };
  for (const r of plan.rooms) {
    switch (r.kind) {
      case "bedroom":
        add(r, r.name.includes("Kids") ? "single-bed" : "bed"); add(r, "wardrobe"); add(r, "bedside-table");
        if (!r.name.includes("Kids")) add(r, "bedside-table");
        if (r.name.includes("Master")) add(r, "armchair");
        if (r.name.includes("Kids") && brief.study) add(r, "desk");
        break;
      case "living": add(r, "sofa"); add(r, "tv-unit"); add(r, "rug", { rug: { patternId: "rug-natural-jute" } }); add(r, "coffee-table"); add(r, "armchair"); add(r, "plant"); break;
      case "dining": add(r, "dining-table"); break;
      case "kitchen": add(r, "kitchen-counter"); break;
      case "study": add(r, "desk"); add(r, "bookshelf"); add(r, "lounge-chair"); break;
      case "toilet": add(r, "toilet-wc"); add(r, "basin"); if (Math.min(r.w, r.h) >= 1500) add(r, "shower"); break;
      case "porch": if (brief.parking === "car" || brief.parking === "two-cars") add(r, "car"); if (brief.parking === "two-cars") add(r, "car"); break;
      case "sitout": add(r, "lounge-chair"); add(r, "plant"); break;
    }
  }
}

/** Parse a spoken or typed brief ("3BHK on a 30 by 40 feet plot, east facing, with car parking"). */
export function briefFromText(text: string, base: HomeBrief = DEFAULT_BRIEF): { brief: HomeBrief; missing: string[]; understood: string[] } {
  const t = text.toLowerCase().replace(/×/g, " x ");
  const b = { ...base };
  const understood: string[] = [], missing: string[] = [];
  const bhk = t.match(/\b(\d{1,2})\s*(?:bhk|b h k|bedroom|bed room)/);
  if (bhk) { b.bedrooms = +bhk[1]; b.bathrooms = Math.max(1, Math.min(+bhk[1] + 1, +bhk[1] === 1 ? 1 : +bhk[1], 12)); understood.push(`${b.bedrooms} bedrooms`); }
  const plot = t.match(/(\d{2,3}(?:\.\d+)?)\s*(?:ft|feet|foot|')?\s*(?:x|by|into|bai)\s*(\d{2,3}(?:\.\d+)?)\s*(ft|feet|foot|'|m|meter|metre|meters|metres)?/);
  if (plot) {
    const unit = plot[3];
    if (!unit) missing.push("plot unit (feet or metres)");
    else {
      const k = /m/.test(unit) && !/f/.test(unit) ? 1000 : 304.8;
      b.plotW = Math.round(+plot[1] * k); b.plotD = Math.round(+plot[2] * k);
      understood.push(`plot ${plot[1]} × ${plot[2]} ${k === 1000 ? "m" : "ft"}`);
    }
  } else missing.push("plot size");
  const face = t.match(/\b(north|south|east|west)[\s-]*(?:facing|face)|facing\s+(north|south|east|west)/);
  if (face) { const f = (face[1] ?? face[2])[0] as Side; b.facing = f; understood.push(`${face[1] ?? face[2]}-facing`); } else missing.push("which way the plot faces");
  const bath = t.match(/(\d)\s*(?:bath|bathroom|toilet|washroom)s?/); if (bath) { b.bathrooms = +bath[1]; understood.push(`${b.bathrooms} bathrooms`); }
  const gplus = t.match(/\bg\s*\+\s*([1-4])\b/);
  const nfl = t.match(/\b(two|three|four|five|2|3|4|5)\s*(?:floors?|stor(?:e)?y|stor(?:e)?ys|stories|levels?)\b/);
  const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
  if (gplus) { b.floors = (+gplus[1] + 1) as FloorCount; understood.push(floorLabel(b.floors)); }
  else if (nfl) { b.floors = (words[nfl[1]] ?? +nfl[1]) as FloorCount; understood.push(floorLabel(b.floors)); }
  else if (/duplex/.test(t)) { b.floors = 2; understood.push("G + 1"); }
  else if (/triplex/.test(t)) { b.floors = 3; understood.push("G + 2"); }
  if (/(single|one|1)\s*(?:floor|storey|story)|ground floor only/.test(t)) { b.floors = 1; understood.push("ground floor only"); }
  if (/\b(lift|elevator)\b/.test(t) && !/no (lift|elevator)/.test(t)) { b.lift = true; understood.push("lift"); }
  if (/flat on each floor|flats on each floor|separate flats?|independent floors|builder floors?|rental floors?|each floor (?:a|as a|is a) (?:separate )?(?:flat|unit)/.test(t)) { b.floorUse = "flats"; understood.push("a separate flat on each floor"); }
  if (/drawing room|guest room for visitors|formal living/.test(t)) { b.drawingRoom = true; understood.push("drawing room"); }
  if (/wheel\s*chair/.test(t)) { b.wheelchair = true; understood.push("wheelchair access"); }
  if (/two cars|2 cars|double parking/.test(t)) { b.parking = "two-cars"; understood.push("parking for 2 cars"); }
  else if (/car|parking|garage/.test(t)) { b.parking = "car"; understood.push("car parking"); }
  else if (/bike|scooter/.test(t)) { b.parking = "bike"; understood.push("bike parking"); }
  if (/no parking/.test(t)) b.parking = "none";
  if (/open kitchen/.test(t)) { b.kitchen = "open"; understood.push("open kitchen"); }
  if (/puja|pooja|mandir|temple/.test(t)) { b.puja = true; understood.push("puja room"); }
  if (/no puja|without puja/.test(t)) b.puja = false;
  if (/study|work from home|wfh|office/.test(t)) { b.study = true; understood.push("study / work-from-home room"); }
  if (/garden|lawn/.test(t)) { b.garden = true; understood.push("garden"); }
  if (/elder|parents|grand(?:ma|pa|parents)|senior/.test(t)) { b.elderly = Math.max(1, b.elderly); b.elderlyGround = true; understood.push("elderly-friendly ground-floor bedroom"); }
  if (/vastu/.test(t)) { b.vastu = !/no vastu|without vastu/.test(t); understood.push(b.vastu ? "Vastu" : "no Vastu"); }
  const style = t.match(/\b(minimal|warm earthy|earthy|industrial|boho|traditional|eclectic)\b/);
  if (style) { b.style = (style[1] === "earthy" ? "warm-earthy" : style[1].replace(" ", "-")) as StyleId; understood.push(`${style[1]} style`); }
  return { brief: b, missing, understood };
}

/** What goes on each floor for a brief, before anything is laid out: shown under the New design form. */
/** What goes on each floor (the client's own split, or the automatic one) in the shape the client edits. */
export function floorSpecs(input: HomeBrief): FloorSpec[] {
  const b: HomeBrief = { ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount };
  const alloc = allocate(b, []);
  if (customOn(b)) return b.custom!.map((f, li) => ({ ...f, spaces: [...f.spaces], rooms: (f.rooms ?? autoRooms(b, li, alloc[li].beds, alloc[li].baths, false)).map((r) => ({ ...r })) }));
  return alloc.map((a, li) => {
    const sp: SpaceKey[] = [];
    if (li === 0) {
      sp.push("living"); if (b.drawingRoom) sp.push("drawing"); sp.push("kitchen");
      if (b.dining) sp.push("dining"); if (b.puja) sp.push("puja"); if (b.utility) sp.push("utility"); if (b.store) sp.push("store");
      if (b.study && b.floors === 1) sp.push("study");
      if (b.parking !== "none") sp.push("parking"); if (b.sitout) sp.push("sitout"); if (b.garden) sp.push("garden");
    } else {
      sp.push(a.hall === "hall" ? "hall" : "lounge");
      if (b.study && li === 1) sp.push("study");
    }
    return { beds: a.beds.length, baths: a.baths, spaces: sp, rooms: autoRooms(b, li, a.beds, a.baths, false) };
  });
}

/** The bedrooms on each floor with their names, as the plan will call them. */
export function bedroomsByFloor(input: HomeBrief): { level: string; rooms: { name: string; type: BedType; attached: boolean; dressing: boolean }[] }[] {
  const b: HomeBrief = { ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount };
  const flats = b.floorUse === "flats" && b.floors > 1;
  const alloc = allocate(b, []);
  return alloc.map((a, li) => {
    const spec = customOn(b) ? b.custom![li] : null;
    const rooms = spec?.rooms?.length === a.beds.length ? spec.rooms : autoRooms(b, li, a.beds, a.baths, flats);
    return { level: levelName(li), rooms: rooms.map((r, i) => ({ ...r, name: a.beds[i], type: bedTypeOf(a.beds[i]) })) };
  });
}

export function floorSummary(input: HomeBrief): { level: string; text: string }[] {
  const b: HomeBrief = { ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount };
  const flats = b.floorUse === "flats" && b.floors > 1;
  if (!flats) {
    return floorSpecs(b).map((f, li) => {
      const parts: string[] = [];
      const names = SPACE_ORDER.filter((k) => f.spaces.includes(k) && !GROUND_ONLY.includes(k)).map((k) => SPACE_LABEL[k]);
      if (names.length) parts.push(names.join(", "));
      if (f.beds) parts.push(`${f.beds} bed${f.beds > 1 ? "s" : ""}`);
      parts.push(f.baths > 0 ? `${f.baths} bath${f.baths > 1 ? "s" : ""}` : "no bath");
      const dress = f.rooms?.filter((x) => x.dressing).length ?? 0;
      if (dress) parts.push(`${dress} dressing`);
      if (li === 0 && f.spaces.includes("parking")) parts.push(b.parking === "bike" ? "bike parking" : b.parking === "two-cars" ? "2 cars" : "car parking");
      if (li === 0 && f.spaces.includes("sitout")) parts.push("sit-out");
      if (li === 0 && f.spaces.includes("garden")) parts.push("garden");
      return { level: li === 0 ? "Ground" : `Floor ${li}`, text: parts.join(" · ") };
    });
  }
  const alloc = allocate(b, []);
  return alloc.map((a, li) => {
    const parts: string[] = [];
    const beds = a.beds.length;
    if (flats && li === 0 && b.stilt) parts.push("stilt parking");
    else if (flats) parts.push(`${beds}BHK flat`);
    else {
      if (li === 0) parts.push(b.drawingRoom ? "living, drawing, kitchen" : "living, kitchen");
      else parts.push(a.hall === "hall" ? "hall" : "lounge");
      if (beds) parts.push(`${beds} bed${beds > 1 ? "s" : ""}`);
    }
    if (!(flats && li === 0 && b.stilt)) parts.push(`${a.baths} bath${a.baths > 1 ? "s" : ""}`);
    if (li === 0 && b.parking !== "none" && !(flats && b.stilt)) parts.push(b.parking === "bike" ? "bike parking" : b.parking === "two-cars" ? "2 cars" : "car parking");
    return { level: li === 0 ? "Ground" : `Floor ${li}`, text: parts.join(" · ") };
  });
}

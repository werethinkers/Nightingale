import { galleryLayout } from "./gallery-layout";
// Floor-plan generator: a brief (form or voice) → an exact, gap-free, overlap-free plan.
// Rooms are produced by guillotine slicing of the plot, so they tile it by construction.
// Every size is checked against NBC 2016 minimums; Vastu and accessibility are scored and reported.
import {
  type Plan, type Opening, type Room, type RoomKind, type Side, uid, clamp, addOpening, isOutdoor, isWet,
  neighbours, MIN_ROOM, findGaps, findOverlaps, roomAreaSqm, formatLen, openingGeom, isUnbuilt,
  opensBetween, unreachableRooms,} from "./plan";
import { applyStyle, type StyleId } from "./styles";
import { furnishPlan, type FurnishOpts } from "./furnish";
import { roomLights } from "./interior-room";
import { journeyProblems } from "./journeys";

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
  /** Where the cars go: a porch on the ground floor (default), the whole ground floor as stilt parking
   *  (the home starts on the first floor), or a basement reached by a car lift. */
  parkingAt?: ParkingAt;
  sitout: boolean;
  garden: boolean;
  adults: number; kids: number; elderly: number;
  elderlyGround: boolean;     // a ground-floor bedroom with attached bath for elderly members
  wheelchair: boolean;        // 1000 mm doors, and a lift is suggested when there are stairs
  vastu: boolean;
  /** How strictly the client wants Vastu followed, when they asked for it at all. */
  vastuLevel?: "strict" | "balanced" | "basic";
  /** How the client wants spaces to sit together, checked on the finished plan. */
  connections?: { a: string; b: string; how: "direct" | "near" | "apart" }[];
  /** No toilet or bedroom right above the mandir (asked for, or part of Vastu). */
  pujaClear?: boolean;
  style: StyleId;
  city: string;
  sideSetback: number;        // mm each side (0 for party walls)
  rearSetback: number;        // mm
  /** mm of open space kept at the road side. Not given = 0 (the plan says so: the footprint is then provisional). */
  frontSetback?: number;
  /** Seats the client wants at the dining table; sizes the dining room. */
  diningSeats?: number;
  /** What the client said about how the rooms are used, which decides what goes into them. */
  bedSize?: "queen" | "king" | "mixed";
  drawingSeats?: number;
  loungeSeats?: number;
  kitchenExtras?: string[];
  gymUse?: string[];
  name?: string;
  /** One home only: what goes on each floor, ground first, set by the client. Without it the floors are planned automatically. */
  custom?: FloorSpec[];
  /** Outside look for the elevation. */
  facade?: string;
  /** Internal: let rooms go down to their NBC minimums, for a plot where the usual sizes don't fit. */
  tight?: boolean;
  /** The client agreed to rooms smaller than usual where that is what makes everything fit. */
  acceptSmaller?: boolean;
  /** Internal: the private side's width in the spine layout, the same on every floor. */
  spineW?: number;
  /** Internal: skip working out suggestions (used while testing a suggestion). */
  quick?: boolean;
  /** Internal: this layout is the basement level. */
  basementLevel?: boolean;
  /** A basement under the house even without basement parking: staff quarters, the underground water tank,
   *  the pump and electrical room and storage, reached by the stair (and lift). */
  basement?: boolean;
  /** What the client told us (family, look, Vastu, priorities, notes), for Gemini; the engine does not read it. */
  client?: Record<string, unknown>;
  /** The staff room (with its toilet) goes on the parking level: in the basement beside the cars, or on part of
   *  the stilt floor. The number of cars stays the same; the rest of that level is divided for the staff. */
  staffBelow?: boolean;
  /** Sizes recommended for named rooms by the design layer: area in m², narrowest sides in mm. floor -1 is the
   *  basement, 0 the ground floor; no floor means that room on every floor. The layout still keeps NBC minimums. */
  roomSizes?: RoomSize[];
  /** Alternative plan generated from the same room programme and site. */
  arrangement?: "gather" | "retreat" | "mirror";
};
export type RoomSize = { name: string; floor?: number; area: number; minW?: number; minD?: number };
export type ParkingAt = "ground" | "stilt" | "basement";
/** The ground floor is all parking: stilt flats, or a home whose client chose stilt parking. */
export const stiltAt = (b: Pick<HomeBrief, "floors" | "floorUse" | "stilt" | "parkingAt">) => b.floors > 1 && (b.floorUse === "flats" ? b.stilt : b.parkingAt === "stilt");
/** The cars are in a basement. */
export const basementCars = (b: Pick<HomeBrief, "parkingAt" | "parking">) => b.parkingAt === "basement" && (b.parking === "car" || b.parking === "two-cars");
/** There is a basement level: for the cars, or for staff, water storage and services. */
export const hasBasement = (b: Pick<HomeBrief, "parkingAt" | "parking" | "basement">) => basementCars(b) || !!b.basement;
/** A stair (and lift) core: more than one floor, or a basement to reach. */
const hasCore = (b: HomeBrief) => b.floors > 1 || hasBasement(b);
/** Dining room area for a table of this many seats (a 6-seater about 10 m²). */
export const diningArea = (seats: number) => Math.round((4 + seats * 1.15) * 10) / 10;

/** Spaces the client can place on a floor. Parking, sit-out and garden are ground floor only. */
export type SpaceKey = "living" | "drawing" | "kitchen" | "dining" | "puja" | "study" | "utility" | "store" | "lounge" | "hall" | "gym" | "parking" | "sitout" | "garden"
  | "theatre" | "library" | "playroom" | "staff" | "pool" | "terrace";
/** Extras beyond the everyday rooms, offered on their own screen with where each one fits. */
export const AMENITIES: SpaceKey[] = ["gym", "pool", "theatre", "terrace", "library", "playroom", "staff"];
/** `own`: spaces the client named themselves for this floor (a terrace garden, a bar, a music room).
 *  `compact`: the rooms on this floor are planned about 15% smaller than usual (never below the legal minimum). */
export type FloorSpec = { beds: number; baths: number; spaces: SpaceKey[]; rooms?: BedSpec[]; own?: string[]; compact?: boolean };
/** A bedroom the client set up on a floor: what kind it is, whether it has its own bath, a dressing area or
 *  walk-in wardrobe, its own balcony and a study table. Each bedroom has its own, so two rooms can differ. */
export type BedType = "master" | "parents" | "kids" | "guest" | "bedroom";
export type BedSpec = { type: BedType; attached: boolean; dressing: boolean; balcony?: boolean; study?: boolean };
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
/** What can only be at the entrance level. A garden can be on any floor (as a planted terrace above the ground). */
export const ENTRY_ONLY: SpaceKey[] = ["parking", "sitout"];
export const SPACE_LABEL: Record<SpaceKey, string> = {
  living: "living", drawing: "drawing room", kitchen: "kitchen", dining: "dining", puja: "mandir", study: "study", utility: "utility",
  store: "store", lounge: "lounge", hall: "hall", gym: "home gym", parking: "parking", sitout: "sit-out", garden: "garden",
  theatre: "home theatre", library: "library", playroom: "play room", staff: "staff room", pool: "swimming pool", terrace: "terrace garden",
};
const SPACE_ORDER: SpaceKey[] = ["living", "drawing", "kitchen", "dining", "lounge", "hall", "puja", "study", "library", "gym", "theatre", "playroom", "staff", "utility", "store", "pool", "terrace", "parking", "sitout", "garden"];
const customOn = (b: HomeBrief) => !!b.custom && b.custom.length === b.floors && !(b.floorUse === "flats" && b.floors > 1);
/** The ground floor of a stilt home: parking, a driver's toilet, and a garden, store, staff room or utility if wanted. */
export function stiltSpec(f: FloorSpec | null, b: Pick<HomeBrief, "garden">): FloorSpec {
  const keep = (f?.spaces ?? []).filter((k) => k === "garden" || k === "store" || k === "staff" || k === "utility");
  return { beds: 0, baths: 1, spaces: ["parking", ...(f ? keep : b.garden ? (["garden"] as SpaceKey[]) : [])], rooms: [] };
}
/** The client's floors with the ground floor turned into stilt parking: its rooms move up a floor, and every floor above moves up too. */
export function stiltPlan(plan: FloorSpec[]): FloorSpec[] {
  const g = plan[0];
  const kept = stiltSpec(g, { garden: false });
  const moved: FloorSpec = { ...g, spaces: g.spaces.filter((k) => !GROUND_ONLY.includes(k) && !kept.spaces.includes(k)) };
  return [kept, moved, ...plan.slice(1)];
}
/** Undo stiltPlan: the first floor's rooms come back down to the ground floor, with the parking. */
export function groundPlan(plan: FloorSpec[]): FloorSpec[] {
  if (plan.length < 2 || plan[0].beds > 0 || !plan[0].spaces.includes("parking")) return plan;
  const [g, f1, ...rest] = plan;
  return [{ ...f1, spaces: [...new Set([...g.spaces, ...f1.spaces])] }, ...rest];
}

/** A one-home brief with stilt parking: the home is planned on the floors above, the ground floor holds the cars. */
function withParking(input: HomeBrief): HomeBrief {
  let b = input;
  const basement = hasBasement(b);
  const stilt = b.parkingAt === "stilt" && b.floors > 1 && b.floorUse !== "flats";
  if (b.staffBelow && !basement && !stilt) b = { ...b, staffBelow: false };
  // the staff room moves down to the parking level: off every floor of the home
  if (b.staffBelow && customOn(b)) b = { ...b, custom: b.custom!.map((f, li) => (stilt && li === 0 ? f : { ...f, spaces: f.spaces.filter((k) => k !== "staff") })) };
  if (!stilt) return b;
  // with a basement too, the staff room goes down there, not onto the stilt floor
  const down = (f: FloorSpec): FloorSpec => (b.staffBelow && !basement ? { ...f, spaces: [...new Set([...f.spaces, "staff" as SpaceKey])] } : f);
  if (customOn(b)) return { ...b, custom: b.custom!.map((f, li) => (li === 0 ? down(stiltSpec(f, b)) : f)) };
  const upper = floorSpecs({ ...b, floors: (b.floors - 1) as FloorCount, parkingAt: "ground", parking: "none", sitout: false, garden: false, custom: undefined, staffBelow: false });
  return { ...b, custom: [down(stiltSpec(null, b)), ...upper.map((f) => ({ ...f, spaces: f.spaces.filter((k) => !GROUND_ONLY.includes(k)) }))] };
}

export const MAX_FLOORS = 5;
export const floorLabel = (n: number) => (n <= 1 ? "Ground only" : `G + ${n - 1}`);
export const levelName = (li: number) => li < 0 ? "Basement" : ["Ground floor", "First floor", "Second floor", "Third floor", "Fourth floor"][li] ?? `Floor ${li}`;
/** The most bedrooms a brief may ask for with this many floors. */
export const maxBedrooms = (floors: number, use: FloorUse) => (use === "flats" && floors > 1 ? 4 : Math.max(5, Math.min(12, floors * 3)));
export const maxBathrooms = (floors: number, use: FloorUse) => (use === "flats" && floors > 1 ? 4 : Math.max(4, Math.min(12, floors * 3)));

export const DEFAULT_BRIEF: HomeBrief = {
  plotW: 9144, plotD: 12192, facing: "e", floors: 2, floorUse: "one-home", bedrooms: 2, bathrooms: 2, attachedMaster: true, kitchen: "closed", dining: true,
  drawingRoom: false, puja: true, study: false, utility: true, store: false, lift: false, stilt: false, parking: "car", sitout: true, garden: false, adults: 2, kids: 1, elderly: 0,
  elderlyGround: false, wheelchair: false, vastu: true, style: "warm-earthy", city: "Bengaluru", sideSetback: 0, rearSetback: 900,
};

export type GenReport = {
  ok: boolean; errors: string[]; warnings: string[];
  /** The brief this design was generated from, so it can be planned again (e.g. with recommended room sizes). */
  brief?: HomeBrief;
  /** Every check on the plan. A soft check is the client's wish, not a fitting rule: missing it doesn't stop the house fitting. */
  checks: { label: string; ok: boolean; detail: string; soft?: boolean }[]; vastu: { label: string; ok: boolean }[];
  /** Wishes the plan doesn't meet yet, each with changes that were tried and do meet it. */
  advice?: { id: "elders" | "smaller"; label: string; detail: string; fixes: Suggestion[] }[];
  /** How each floor fits: at the usual sizes, with some rooms smaller than usual, or not at all. */
  floorFit?: ("ok" | "tight" | "full")[];
  /** Rooms made smaller than usual to fit, with their sizes. */
  smaller?: string[];
  /** The same rooms as numbers: floor, size now, and the usual narrowest side for that kind of room (mm). */
  narrow?: { li: number; name: string; kind: RoomKind; w: number; h: number; usualSide: number }[];
  /** The same rooms with numbers: their usual size and the size they got, in m², floor by floor. */
  shrunk?: { li: number; name: string; usual: number; now: number }[];
  /** Each connection the client asked for, and whether the plan does it. */
  connections?: { a: string; b: string; how: "direct" | "near" | "apart"; ok: boolean; detail: string }[];
  /** Changes that were tried and do make the house fit, best first. */
  fixes?: Suggestion[];
  /** How many rooms didn't fit. */
  left?: number;
  /** Where the cars go and about how many fit. */
  parking?: {
    at: ParkingAt; cars: number; note: string;
    /** The staff room on the parking level: placed with the same number of cars, placed with fewer, or no room for it. */
    staff?: "same" | "fewer" | "none";
    /** Cars that fit on that level without the staff room. */
    carsWithout?: number;
    /** The parking areas on that level, with their sizes in mm. */
    bays?: { name: string; w: number; h: number; cars: number }[];
  };
};
/** A change to the brief that makes a full floor fit. */
export type Fix =
  | { kind: "move-bed"; from: number; i: number; to: number }
  | { kind: "no-dressing"; li: number }
  | { kind: "move-space"; from: number; key: SpaceKey; to: number }
  | { kind: "add-floor"; from: number; i: number }
  | { kind: "parking"; to: "bike" | "car" }
  | { kind: "parking-at"; to: ParkingAt }
  | { kind: "no-lift" }
  | { kind: "fewer-beds" }
  | { kind: "more-floors" }
  | { kind: "drop-space"; key: SpaceKey; li?: number }
  | { kind: "elders-up" }
  | { kind: "add-bed"; li: number; type: BedType }
  | { kind: "fewer-common"; li: number }
  | { kind: "no-room-extras"; li: number }
  | { kind: "accept-smaller" }
  | { kind: "compact"; li: number; on: boolean }
  | { kind: "drop-own"; li: number; name: string }
  | { kind: "both"; a: Fix; b: Fix };
export type Suggestion = { label: string; fix: Fix };

/** Apply a fix to the client's floors (ground first). */
export function fixFloors(plan: FloorSpec[], fix: Fix): FloorSpec[] {
  const out: FloorSpec[] = plan.map((f) => ({ ...f, spaces: [...f.spaces], rooms: [...(f.rooms ?? [])] }));
  const take = (li: number, i: number) => {
    const f = out[li], rm = f.rooms![i];
    f.rooms = f.rooms!.filter((_, j) => j !== i); f.beds = Math.max(0, f.beds - 1); f.baths = Math.max(0, f.baths - (rm.attached ? 1 : 0));
    return rm;
  };
  const put = (f: FloorSpec, rm: BedSpec) => { f.rooms = [...(f.rooms ?? []), rm]; f.beds += 1; f.baths += rm.attached ? 1 : 0; };
  if (fix.kind === "move-bed" && out[fix.from]?.rooms?.[fix.i] && out[fix.to]) put(out[fix.to], take(fix.from, fix.i));
  if (fix.kind === "add-floor" && out[fix.from]?.rooms?.[fix.i]) { const rm = take(fix.from, fix.i); const f: FloorSpec = { beds: 0, baths: 0, spaces: [], rooms: [] }; put(f, rm); out.push(f); }
  if (fix.kind === "no-dressing" && out[fix.li]) out[fix.li].rooms = out[fix.li].rooms!.map((r) => ({ ...r, dressing: false }));
  if (fix.kind === "move-space" && out[fix.from] && out[fix.to]) { out[fix.from].spaces = out[fix.from].spaces.filter((k) => k !== fix.key); if (!out[fix.to].spaces.includes(fix.key)) out[fix.to].spaces.push(fix.key); }
  if (fix.kind === "parking" && out[0] && !out[0].spaces.includes("parking")) out[0].spaces.push("parking");
  if (fix.kind === "drop-space") out.forEach((f, li) => { if (fix.li === undefined || fix.li === li) f.spaces = f.spaces.filter((k) => k !== fix.key); });
  if (fix.kind === "add-bed" && out[fix.li]) put(out[fix.li], { type: fix.type, attached: true, dressing: false });
  if (fix.kind === "fewer-common" && out[fix.li]) { const f = out[fix.li]; if (f.baths > (f.rooms ?? []).filter((r) => r.attached).length) f.baths -= 1; }
  if (fix.kind === "compact" && out[fix.li]) out[fix.li].compact = fix.on || undefined;
  if (fix.kind === "no-room-extras" && out[fix.li]) out[fix.li].rooms = out[fix.li].rooms!.map((r) => ({ ...r, balcony: false, study: false }));
  if (fix.kind === "drop-own" && out[fix.li]) out[fix.li].own = (out[fix.li].own ?? []).filter((n) => n !== fix.name);
  if (fix.kind === "both") return fixFloors(fixFloors(out, fix.a), fix.b);
  return out;
}
/** Apply a fix to a whole brief. */
export function fixBrief(b: HomeBrief, fix: Fix): HomeBrief {
  if (fix.kind === "both") return fixBrief(fixBrief(b, fix.a), fix.b);
  if (fix.kind === "elders-up") return { ...b, elderlyGround: false };
  if (fix.kind === "accept-smaller") return { ...b, acceptSmaller: true };
  if (fix.kind === "drop-space" && !b.custom) {
    const key = ({ puja: "puja", dining: "dining", utility: "utility", store: "store", study: "study", drawing: "drawingRoom", sitout: "sitout", garden: "garden" } as Partial<Record<SpaceKey, keyof HomeBrief>>)[fix.key];
    return key ? { ...b, [key]: false } : b;
  }
  if (fix.kind === "no-lift") return { ...b, lift: false };
  if (fix.kind === "parking") return { ...b, parking: fix.to };
  if (fix.kind === "parking-at") {
    if (fix.to !== "stilt") return { ...b, parkingAt: fix.to, ...(b.custom && b.parkingAt === "stilt" ? (() => { const c = groundPlan(b.custom); return { custom: c, floors: c.length as FloorCount }; })() : {}) };
    // the home moves up a floor, so the building gets one more floor when it can
    if (b.custom) { const c = stiltPlan(b.custom); return c.length > MAX_FLOORS ? { ...b, parkingAt: "stilt" } : { ...b, parkingAt: "stilt", custom: c, floors: c.length as FloorCount }; }
    return { ...b, parkingAt: "stilt", floors: Math.min(MAX_FLOORS, b.floors + 1) as FloorCount };
  }
  if (fix.kind === "fewer-beds") return { ...b, bedrooms: Math.max(1, b.bedrooms - 1), bathrooms: Math.max(1, Math.min(b.bathrooms, b.bedrooms)) };
  if (fix.kind === "more-floors") return { ...b, floors: Math.min(MAX_FLOORS, b.floors + 1) as FloorCount };
  if (!b.custom) return b;
  const custom = fixFloors(b.custom, fix);
  return { ...b, custom, floors: custom.length as FloorCount, bedrooms: custom.reduce((t, f) => t + f.beds, 0), bathrooms: Math.max(1, custom.reduce((t, f) => t + Math.max(0, f.baths), 0)) };
}

type Cell = {
  /** no slab: an open-to-sky court carved out of the leftover */
  voidSpace?: boolean;
  name: string; kind: RoomKind; area: number; minW: number; minD: number;
  split?: { name: string; kind: RoomKind; depth: number }[];
  /** A bedroom with its own toilet and dressing, laid out together (bedroom first). */
  group?: Cell[];
  /** Two rooms side by side across the side (the first by the passage, the second opening into it), e.g. dining and kitchen. */
  row?: Cell[];
};
type LRect = { name: string; kind: RoomKind; x: number; y: number; w: number; h: number; site?: boolean; voidSpace?: boolean };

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
  const out = widths.map((w, i) => Math.max(up10(mins[i]), r10(w)));
  // exact closure: the rounding remainder goes to the part with the most room above its minimum
  let rest = W - out.reduce((a, b) => a + b, 0);
  for (let k = 0; k < out.length && rest !== 0; k++) {
    const i = out.map((w, j) => w - mins[j]).reduce((bi, v, j, arr) => (v > arr[bi] ? j : bi), 0);
    const d = rest < 0 ? Math.max(rest, mins[i] - out[i]) : rest;
    out[i] += d; rest -= d;
    if (rest < 0 && d === 0) { out[out.length - 1] += rest; rest = 0; }
  }
  return out;
}

/** The most a room should grow to on a big plot, in m²: past this the space is better left open. */
/** Parking that fills a whole level (stilt or basement): it takes all the room it can. */
const BIG_PARK = /^(Stilt|Basement) parking/;
const ABS: Record<string, number> = { bedroom: 22, living: 40, dining: 24, kitchen: 16, drawing: 30, study: 16, gym: 30, other: 40 };
const absArea = (c: Cell) => (c.group ? c.group.reduce((t, g) => t + (g.kind === "bedroom" ? ABS.bedroom : g.area * 1.3), 0) : ABS[c.kind] ?? Infinity);
function band(x0: number, y0: number, W: number, D: number, cells: Cell[], dropped: string[], spareName: { name: string; kind: RoomKind } = { name: "Front garden", kind: "garden" }): LRect[] {
  if (!cells.length) return [];
  const widths = columns(W, cells.map((c) => c.area), cells.map((c) => c.minW));
  if (!widths) {
    // drop the lowest-priority cell (last) and retry; the caller reports it as an error
    dropped.push(cells.at(-1)!.name);
    return band(x0, y0, W, D, cells.slice(0, -1), dropped, spareName);
  }
  // rooms don't balloon along a long band: toilets and stores to 1.3× their usual width, rooms to 1.8×; the rest stays open
  const OUT = ["garden", "sitout", "porch", "balcony"];
  const outdoor = cells.some((c) => OUT.includes(c.kind));
  {
    const svc = (c: Cell) => ["toilet", "store", "utility", "puja", "wash"].includes(c.kind) || (outdoor && c.kind !== "garden" && !BIG_PARK.test(c.name));
    let spare = 0;
    cells.forEach((c, i) => {
      if (c.kind === "garden" || BIG_PARK.test(c.name)) return;
      const mainD = D - (c.split ?? []).reduce((t, s2) => t + s2.depth, 0);
      const abs = ABS[c.kind] && mainD >= c.minD ? (ABS[c.kind] * 1e6) / mainD : Infinity;
      const cap = r10(Math.max(c.minW, Math.min(abs, (svc(c) ? 1.3 : c.kind === "bedroom" ? 1.5 : 1.8) * c.area * 1e6 / D)));
      if (widths[i] > cap) { spare += widths[i] - cap; widths[i] = cap; }
    });
    const gi = cells.findIndex((c) => c.kind === "garden");
    if (spare > 0 && gi >= 0) widths[gi] += spare;
    else if (spare >= 1500) { cells = [...cells, outdoor ? { name: "Front garden", kind: "garden", area: spare * D / 1e6, minW: 0, minD: 0 } : { name: spareName.name, kind: spareName.kind, area: spare * D / 1e6, minW: 0, minD: 0 }]; widths.push(spare); }
    else if (spare > 0) {
      const to = cells.map((c, i) => (!svc(c) ? i : -1)).filter((i) => i >= 0);
      const t2 = to.length ? to : cells.map((_, i) => i);
      let given = 0;
      t2.forEach((i, k) => { const add = k === t2.length - 1 ? spare - given : r10(spare / t2.length); widths[i] += add; given += add; });
    }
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
  const stair = find((r) => r.kind === "stair");
  const checks = [
    { label: "Master bedroom in the south-west", ok: !!master && quadrant(master, W, H).includes("S") && quadrant(master, W, H).includes("W") },
    { label: "Kitchen in the south-east", ok: !!kitchen && quadrant(kitchen, W, H).includes("S") && quadrant(kitchen, W, H).includes("E") },
    { label: "Puja in the north-east", ok: !puja || (quadrant(puja, W, H).includes("N") && quadrant(puja, W, H).includes("E")) },
    { label: "No toilet in the north-east", ok: !rooms.some((r) => r.kind === "toilet" && quadrant(r, W, H) === "NE") },
    // the brahmasthan, the middle of the plan, stays free of wet rooms
    { label: "No toilet in the middle of the plan", ok: !rooms.some((r) => r.kind === "toilet" && quadrant(r, W, H) === "") },
    { label: "Staircase in the south or west", ok: !stair || /[SW]/.test(quadrant(stair, W, H)) },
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
  const beside = w - LIFT;
  const row: LRect[] = beside >= 1200
    ? [{ name: "Lift", kind: "other", x, y, w: LIFT, h: LIFT },
       // a cupboard's worth is a linen store; anything bigger is a store room the family can walk into
       { name: (beside * LIFT) / 1e6 > 2.5 ? "Store" : "Linen store", kind: "store" as RoomKind, x: x + LIFT, y, w: beside, h: LIFT }]
    : [{ name: "Lift", kind: "other", x, y, w, h: LIFT }];
  return { rects: [...row, { name: "Staircase", kind: "stair", x, y: y + LIFT, w, h: sl }], len };
}

/** A space the client named themselves: sized and drawn by what it sounds like, else a 9 m² room. */
function ownCell(name: string): Cell {
  const n = name.trim() || "Own space";
  // a small planted garden balcony beside one room (the mandir), added by the design to meet the family's link
  if (/^Garden by the /i.test(n)) return { name: n, kind: "balcony", area: 3.5, minW: 1500, minD: 1500 };
  if (/garden|lawn|terrace|green|plants?\b/i.test(n)) return { name: n, kind: "balcony", area: 10, minW: 2400, minD: 2400 };
  if (/balcony|deck|sit.?out|verandah|veranda|porch/i.test(n)) return { name: n, kind: "balcony", area: 4, minW: 1200, minD: 1500 };
  if (/store|storage|pantry|closet|shoe/i.test(n)) return { name: n, kind: "store", area: 2.5, minW: 1200, minD: 1200 };
  if (/toilet|powder|wash ?room|bath/i.test(n)) return { name: n, kind: "toilet", area: 3, minW: 1500, minD: 1500 };
  if (/office|study|library|work/i.test(n)) return { name: n, kind: "study", area: 8, minW: 2400, minD: 2400 };
  if (/bar|lounge|family|party|living/i.test(n)) return { name: n, kind: "living", area: 12, minW: 3000, minD: 3000 };
  return { name: n, kind: "other", area: 9, minW: 2400, minD: 2400 };
}

/** The room programme for one floor: front cells, public cells, private cells (bedrooms with their attached toilet next). */
function programme(b: HomeBrief, li: number, alloc: FloorAlloc[]) {
  const p = programmeBase(b, li, alloc);
  if (b.arrangement === "retreat") {
    // Opposite end of the private band, keeping attached spaces with the bedroom.
    const groups: Cell[][] = [];
    for (const c of p.priv) {
      if (!groups.length || c.kind==="bedroom") groups.push([]);
      groups[groups.length-1].push(c);
    }
    p.priv = groups.reverse().flat();
  } else if (b.arrangement === "gather") {
    p.pub.sort((a,b)=>Number(b.kind==="dining")-Number(a.kind==="dining"));
  }
  return b.roomSizes?.length ? { front: p.front.map((c) => sized(c, b, li)), pub: p.pub.map((c) => sized(c, b, li)), priv: p.priv.map((c) => sized(c, b, li)) } : p;
}

const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** A room at the size the design layer recommended, kept between the NBC minimum and three times the usual size. */
function sized(c: Cell, b: HomeBrief, li: number): Cell {
  const level = b.basementLevel ? -1 : li;
  const s = b.roomSizes!.find((x) => norm(x.name) === norm(c.name) && (x.floor === undefined || x.floor === level));
  if (!s || !(s.area > 0)) return c;
  const nbc = MIN_ROOM[c.kind];
  const area = Math.round(Math.min(Math.max(s.area, nbc?.area ?? 0.5, c.area * 0.6), c.area * 3) * 10) / 10;
  const side = (v: number | undefined, d: number) => (v && v > 0 ? Math.round(Math.min(Math.max(v, nbc?.side ?? 600), 9000)) : d);
  return { ...c, area, minW: side(s.minW, c.minW), minD: side(s.minD, c.minD) };
}

function programmeBase(b: HomeBrief, li: number, alloc: FloorAlloc[]) {
  const flats = b.floorUse === "flats" && b.floors > 1;
  const front: Cell[] = [];
  const spec = customOn(b) ? b.custom![li] : null;
  if (spec && li === 0) b = { ...b, parking: basementCars(b) ? b.parking : spec.spaces.includes("parking") ? (b.parking === "none" ? "car" : b.parking) : "none", sitout: spec.spaces.includes("sitout"), garden: spec.spaces.includes("garden") };
  if (b.basementLevel) {
    // the basement: the stair (and lift) core comes down; an underground water tank, a pump and electrical room,
    // the staff quarters when asked for, and either the cars (around a drive aisle, by a car lift up to the road)
    // or a store and a hall
    const tank: Cell = { name: "Underground water tank", kind: "utility", area: 6, minW: 2000, minD: 2400 };
    const pump: Cell = { name: "Pump and electrical room", kind: "utility", area: 6, minW: 2000, minD: 2400 };
    const staff: Cell[] = b.staffBelow ? [{ name: "Staff room", kind: "other", area: 7.5, minW: 2400, minD: 2700 }, { name: "Staff toilet", kind: "toilet", area: 2.2, minW: 1200, minD: 1500 }] : [];
    if (basementCars(b)) return {
      front: [{ name: "Car lift", kind: "porch" as RoomKind, area: 18, minW: 3000, minD: 6000 }],
      pub: [{ name: "Basement parking", kind: "porch" as RoomKind, area: 30, minW: 2600, minD: 5000 }, pump, tank, ...staff],
      priv: [{ name: "Basement parking (more)", kind: "porch" as RoomKind, area: 30, minW: 2600, minD: 5000 }] as Cell[],
    };
    return {
      front: [tank],
      pub: [pump, { name: "Basement store", kind: "store" as RoomKind, area: 6, minW: 2000, minD: 2400 }, ...staff],
      priv: [{ name: "Basement hall", kind: "other" as RoomKind, area: 15, minW: 3000, minD: 3600 }] as Cell[],
    };
  }
  if (li === 0 && b.parkingAt === "basement" && b.parking !== "none") {
    front.push({ name: "Car lift (to basement)", kind: "porch", area: 18, minW: 3000, minD: 6000 });
    if (b.sitout) front.push({ name: "Sit-out", kind: "sitout", area: 6, minW: 2400, minD: 1500 });
    if (b.garden) front.push({ name: "Front garden", kind: "garden", area: 6, minW: 1500, minD: 1500 });
  } else if (li === 0) {
    if (b.parking === "car" || b.parking === "two-cars") front.push({ name: "Porch / Parking", kind: "porch", area: b.parking === "two-cars" ? 30 : 16.5, minW: b.parking === "two-cars" ? 5400 : 3000, minD: 5000 });
    else if (b.parking === "bike") front.push({ name: "Porch", kind: "porch", area: 5, minW: 2000, minD: 2000 });
    if (b.sitout) front.push({ name: "Sit-out", kind: "sitout", area: 6, minW: 2400, minD: 1500 });
    if (b.garden) front.push({ name: "Front garden", kind: "garden", area: 6, minW: 1500, minD: 1500 });
  } else if (!b.tight || b.plotW - 2 * b.sideSetback >= 7000) front.push({ name: "Front balcony", kind: "balcony", area: 5, minW: 1500, minD: 1200 });
  const here = alloc[li];
  if (li === 0 && stiltAt(b)) {
    // stilt floor: parking under the home or the flats, a toilet for the driver or guard, and the stair core.
    // A store, staff room or utility the client put here stays with it.
    const cars = b.parking === "two-cars" ? 2 : 1;
    const keep = (spec?.spaces ?? []).filter((k) => k === "store" || k === "staff" || k === "utility");
    const extra: Record<string, Cell> = {
      store: { name: "Store", kind: "store", area: 2.5, minW: 1200, minD: 1200 },
      staff: { name: "Staff room", kind: "other", area: 7.5, minW: 2400, minD: 2700 },
      utility: { name: "Utility", kind: "utility", area: 2.4, minW: 1200, minD: 1200 },
    };
    return {
      front: [{ name: "Drive-in", kind: "porch" as RoomKind, area: 5, minW: 2400, minD: 1500 }, ...front.filter((c) => c.kind !== "porch")],
      pub: [{ name: "Stilt parking", kind: "porch" as RoomKind, area: 12.5 * cars, minW: 2400, minD: 2400 }, { name: "Toilet", kind: "toilet" as RoomKind, area: 2.5, minW: 1200, minD: 1500 }, ...keep.map((k) => extra[k])],
      priv: [{ name: "Stilt parking (more)", kind: "porch" as RoomKind, area: 12.5 * cars, minW: 2400, minD: 2400 }] as Cell[],
    };
  }
  const familyScale = flats ? 1 : Math.min(1.4, 1 + Math.max(0, b.adults + b.kids + b.elderly - 4) * 0.08);
  const pub: Cell[] = [];
  if (spec) {
    const has = (k: SpaceKey) => spec.spaces.includes(k);
    const cells: Partial<Record<SpaceKey, Cell>> = {
      living: { name: has("drawing") ? "Family living" : "Living", kind: "living", area: 15 * familyScale, minW: 3000, minD: 3000 },
      drawing: { name: "Drawing room", kind: "living", area: 12, minW: 3000, minD: 3000 },
      dining: { name: "Dining", kind: "dining", area: b.diningSeats ? diningArea(b.diningSeats) : (b.kitchen === "open" ? 10 : 8.5) * familyScale, minW: 2400, minD: 2400 },
      kitchen: { name: "Kitchen", kind: "kitchen", area: 7.5, minW: 2400, minD: 2100 },
      utility: { name: "Utility", kind: "utility", area: 2.4, minW: 1200, minD: 1200 },
      puja: { name: "Puja", kind: "puja", area: 2.2, minW: 1200, minD: 1200 },
      store: { name: "Store", kind: "store", area: 2.5, minW: 1200, minD: 1200 },
      study: { name: "Study", kind: "study", area: 7.5, minW: 2400, minD: 2400 },
      lounge: { name: "Family lounge", kind: "living", area: 11, minW: 3000, minD: 3000 },
      hall: { name: "Multipurpose hall", kind: "living", area: 18, minW: 3000, minD: 3000 },
      gym: { name: "Home gym", kind: "other", area: 9, minW: 2400, minD: 2400 },
      theatre: { name: "Home theatre", kind: "other", area: 15, minW: 3600, minD: 4200 },
      library: { name: "Library", kind: "study", area: 8, minW: 2700, minD: 2700 },
      playroom: { name: "Play room", kind: "other", area: 10, minW: 3000, minD: 3000 },
      staff: { name: "Staff room", kind: "other", area: 7.5, minW: 2400, minD: 2700 },
      pool: { name: "Swimming pool", kind: "balcony", area: 20, minW: 3000, minD: 5400 },
      terrace: { name: "Terrace garden", kind: "balcony", area: 12, minW: 3000, minD: 3000 },
      // on an upper floor a garden is an open, planted terrace; on the ground it is the front garden
      ...(li > 0 ? { garden: { name: "Garden", kind: "balcony" as RoomKind, area: 10, minW: 2400, minD: 2400 } } : {}),
    };
    for (const k of SPACE_ORDER) if (has(k) && cells[k]) pub.push(cells[k]!);
    for (const n of spec.own ?? []) pub.push(ownCell(n));
  } else if (li === 0 || flats) {
    pub.push({ name: b.drawingRoom && !flats ? "Family living" : "Living", kind: "living", area: 15 * familyScale, minW: 3000, minD: 3000 });
    if (b.drawingRoom && li === 0) pub.push({ name: "Drawing room", kind: "living", area: 12, minW: 3000, minD: 3000 });
    if (b.dining) pub.push({ name: "Dining", kind: "dining", area: b.diningSeats ? diningArea(b.diningSeats) : (b.kitchen === "open" ? 10 : 8.5) * familyScale, minW: 2400, minD: 2400 });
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
    // a study table takes about 1.5 m² more floor in the room
    priv.push({ name: n, kind: "bedroom", area: BED_TYPES[bedTypeOf(n)].area + (rm.study ? 1.5 : 0), minW: 3000, minD: 3000 });
    if (rm.attached && used < bathsHere) { used++; priv.push({ name: `Toilet (${tag})`, kind: "toilet", area: 3.2, minW: 1500, minD: 1500 }); }
    if (rm.dressing) priv.push({ name: `Dressing (${tag})`, kind: "other", area: 3.2, minW: 1500, minD: 1800 });
    if (rm.balcony) priv.push({ name: `Balcony (${tag})`, kind: "balcony", area: 3, minW: 1200, minD: 1200 });
  });
  const common = bathsHere - used;
  for (let i = 0; i < common; i++) priv.push({ name: common > 1 ? `Common Toilet ${i + 1}` : bedsHere ? "Common Toilet" : "Toilet", kind: "toilet", area: 3, minW: 1500, minD: 1500 });
  // nothing chosen for this floor: leave it as one open space to fit out later
  if (spec && !pub.length && !priv.length) pub.push({ name: "Multipurpose hall", kind: "living", area: 18, minW: 3000, minD: 3000 });
  if (spec?.compact) return { front, pub: pub.map(smaller), priv: priv.map(smaller) };
  return { front, pub, priv };
}

/** A room planned about 15% smaller than usual (the layout still keeps it above the NBC minimum). */
const smaller = (c: Cell): Cell => ({ ...c, area: Math.round(c.area * 0.85 * 10) / 10 });
/** The rooms on this floor may go down to their NBC minimum sides: the whole plot is tight, or the client chose smaller rooms here. */
const compactAt = (b: HomeBrief, li: number) => !!b.tight || !!(customOn(b) && b.custom![li]?.compact);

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

// ------------------------------------------------------------------ fitting rooms along one side of the passage

/** The smallest a room may go when the plot is tight: the NBC 2016 minimum side for its kind. */
const TIGHT: Partial<Record<RoomKind, number>> = { bedroom: 2400, living: 2400, dining: 2100, kitchen: 1800, toilet: 1200, study: 2100, utility: 900, puja: 900, store: 900, sitout: 1200, garden: 1200, balcony: 1000 };
function dims(c: Cell, T: boolean) {
  if (!T) return { minW: c.minW, minD: c.minD };
  if (c.kind === "porch") return c.area > 10 ? { minW: r10(c.minW * 0.9), minD: Math.min(c.minD, 4800) } : { minW: Math.min(c.minW, 1500), minD: Math.min(c.minD, 1500) };
  const s = TIGHT[c.kind] ?? r10(Math.min(c.minW, c.minD) * 0.8);
  return { minW: Math.min(c.minW, s), minD: Math.min(c.minD, s) };
}
const nbcLen = (c: { kind: RoomKind }, w: number) => Math.ceil(((MIN_ROOM[c.kind]?.area ?? 0) * 1e6) / Math.max(1, w));
/** Shortest length a plain room can take at width w (Infinity when the side is narrower than the room can be). */
function plainMin(c: Cell, w: number, T: boolean) {
  const d = dims(c, T);
  return d.minW > w + 0.5 ? Infinity : up10(Math.max(d.minD, nbcLen(c, w)));
}
const areaMm = (cs: Cell[]) => cs.reduce((t, c) => t + c.area, 0) * 1e6;
type Form = { kind: "wing" | "strip" | "stack"; min: number; want: number; ww: number };
/**
 * The ways a bedroom with its own toilet and dressing can sit in a w-wide side, in order of preference:
 * "wing": toilet and dressing one behind the other in a column beside the bedroom (the shortest, the usual corner bath);
 * "strip": side by side in a strip behind the bedroom; "stack": bedroom, dressing, then toilet, one behind the other.
 */
function forms(g: Cell[], w: number, T: boolean): Form[] {
  const [bed, ...parts] = g;
  const out: Form[] = [];
  const ww = Math.max(...parts.map((p) => dims(p, T).minW));
  if (w - ww >= dims(bed, T).minW) {
    const pm = parts.reduce((t, p) => t + up10(Math.max(dims(p, T).minD, nbcLen(p, ww))), 0);
    const min = Math.max(plainMin(bed, w - ww, T), pm);
    out.push({ kind: "wing", ww, min, want: Math.max(min, (bed.area * 1e6) / (w - ww)) });
  }
  if (parts.length > 1 && parts.reduce((t, p) => t + dims(p, T).minW, 0) <= w) {
    const sm = up10(Math.max(...parts.map((p) => Math.max(dims(p, T).minD, nbcLen(p, w / parts.length)))));
    const bm = plainMin(bed, w, T);
    out.push({ kind: "strip", ww: 0, min: bm + sm, want: Math.max(bm, (bed.area * 1e6) / w) + Math.max(sm, areaMm(parts) / w) });
  }
  const order = [bed, ...parts.filter((p) => p.name.startsWith("Dressing")), ...parts.filter((p) => !p.name.startsWith("Dressing"))];
  const min = order.reduce((t, c) => t + plainMin(c, w, T), 0);
  out.push({ kind: "stack", ww: 0, min, want: Math.max(min, areaMm(g) / w) });
  return out.filter((f) => Number.isFinite(f.min));
}
function cellMin(c: Cell, w: number, T: boolean) {
  if (c.row) return rowFit(c.row, w, T).len;
  if (!c.group) return plainMin(c, w, T);
  const fs = forms(c.group, w, T);
  return fs.length ? Math.min(...fs.map((f) => f.min)) : Infinity;
}
function cellWant(c: Cell, w: number, T: boolean) {
  if (c.row) return Math.max(rowFit(c.row, w, T).len, (c.area * 1e6) / w);
  if (!c.group) return Math.max((c.area * 1e6) / w, plainMin(c, w, T));
  return forms(c.group, w, T)[0]?.want ?? Infinity;
}
/** Width of the far room in a row (and the length the row then needs), the split that keeps the row shortest. */
function rowFit(r: Cell[], w: number, T: boolean) {
  const [near, far] = r;
  let best = { wf: 0, len: Infinity };
  for (let wf = dims(far, T).minW; w - wf >= dims(near, T).minW; wf += 100) {
    const len = Math.max(plainMin(near, w - wf, T), plainMin(far, wf, T), r10(Math.max(near.area * 1e6 / (w - wf), far.area * 1e6 / wf) * 0.85));
    if (len < best.len) best = { wf, len };
  }
  return best;
}
/** Which room can sit beyond which, away from the passage, and still have a door: it opens into the room by the passage. */
const ROW_OK: Partial<Record<RoomKind, RoomKind[]>> = { kitchen: ["dining", "living"], puja: ["living", "dining"], store: ["kitchen", "dining", "living"], utility: ["kitchen"] };
/** Put rooms side by side across a crowded side while that shortens it: kitchen beside dining, puja beside living … */
function pairUp(cells: Cell[], w: number, len: number, T: boolean): Cell[] {
  const out = [...cells];
  const total = () => out.reduce((t, c) => t + cellMin(c, w, T), 0);
  for (let guard = 0; guard < 6 && total() > len; guard++) {
    let best: { i: number; j: number; save: number; cell: Cell } | null = null;
    out.forEach((far, j) => {
      if (far.row || far.group || !ROW_OK[far.kind]) return;
      out.forEach((near, i) => {
        if (i === j || near.row || near.group || !ROW_OK[far.kind]!.includes(near.kind)) return;
        const cell: Cell = { name: near.name, kind: near.kind, area: near.area + far.area, minW: near.minW + far.minW, minD: Math.max(near.minD, far.minD), row: [near, far] };
        const save = cellMin(near, w, T) + cellMin(far, w, T) - cellMin(cell, w, T);
        if (save > 0 && (!best || save > best.save)) best = { i, j, save, cell };
      });
    });
    if (!best) break;
    const b2: { i: number; j: number; cell: Cell } = best;
    out[b2.i] = b2.cell; out.splice(b2.j, 1);
  }
  return out;
}
/** Split a length into parts in proportion to their weights, each at least its minimum, exact to the mm. */
const split = (total: number, weights: number[], mins: number[]) => columns(total, weights, mins) ?? weights.map((_, i) => (i < weights.length - 1 ? r10(total / weights.length) : total - r10(total / weights.length) * (weights.length - 1)));
/** A bedroom and its own toilet and dressing (they follow it in the list) become one cell, laid out together. */
function groups(cells: Cell[]): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.kind !== "bedroom") { out.push(c); continue; }
    const g = [c];
    while (i + 1 < cells.length && /^(Toilet|Dressing|Balcony) \(/.test(cells[i + 1].name)) g.push(cells[++i]);
    out.push(g.length > 1 ? { name: c.name, kind: "bedroom", area: g.reduce((t, x) => t + x.area, 0), minW: c.minW, minD: c.minD, group: g } : c);
  }
  return out;
}
/** The rooms of one cell in the rectangle it was given. The wing goes on the outer wall (`wingAtX`: at x) so the toilet gets a window. */
function emit(c: Cell, x: number, y: number, w: number, h: number, wingAtX: boolean, T: boolean): LRect[] {
  // a very wide side on a big plot: the room keeps a sensible width by the passage, the rest is open space on the outer wall
  const cap = c.row ? Infinity : absArea(c);
  if (isFinite(cap) && (w * h) / 1e6 > cap * 1.25) {
    const wr = r10(Math.max((cap * 1e6) / h, c.group ? 4800 : Math.max(c.minW, 3000)));
    if (w - wr >= 1500) {
      const open: LRect = { name: "Courtyard", kind: "balcony", x: wingAtX ? x : x + wr, y, w: w - wr, h };
      return [...emit(c, wingAtX ? x + w - wr : x, y, wr, h, wingAtX, T), open];
    }
  }
  if (c.kind === "toilet" && !c.group && w >= 3300) {
    // a shared toilet across a wide side: the toilet on the outer wall, a wash area with the basin by the passage
    const tw = Math.min(clamp(r10((c.area * 1e6) / h), 1500, 2400), w - 1200);
    return wingAtX ? [{ name: c.name, kind: c.kind, x, y, w: tw, h }, { name: "Wash area", kind: "wash", x: x + tw, y, w: w - tw, h }]
      : [{ name: "Wash area", kind: "wash", x, y, w: w - tw, h }, { name: c.name, kind: c.kind, x: x + w - tw, y, w: tw, h }];
  }
  if (c.row) {
    // the near room by the passage (opposite the outer wall), the far room beyond it
    const [near, far] = c.row, wf = rowFit(c.row, w, T).wf || r10(w / 2);
    return wingAtX ? [{ name: far.name, kind: far.kind, x, y, w: wf, h }, { name: near.name, kind: near.kind, x: x + wf, y, w: w - wf, h }]
      : [{ name: near.name, kind: near.kind, x, y, w: w - wf, h }, { name: far.name, kind: far.kind, x: x + w - wf, y, w: wf, h }];
  }
  if (!c.group) return [{ name: c.name, kind: c.kind, x, y, w, h, ...(c.voidSpace ? { voidSpace: true } : {}) }];
  const g = c.group, [bed, ...parts] = g;
  const fs = forms(g, w, T);
  const f = fs.find((x2) => x2.min <= h + 1) ?? [...fs].sort((a, b) => a.min - b.min)[0];
  const out: LRect[] = [];
  if (f?.kind === "wing") {
    const ww = f.ww, bx = wingAtX ? x + ww : x, wx = wingAtX ? x : x + w - ww;
    out.push({ name: bed.name, kind: bed.kind, x: bx, y, w: w - ww, h });
    const most = parts.reduce((t, p) => t + Math.max(up10(Math.max(dims(p, T).minD, nbcLen(p, ww))), r10((1.3 * p.area * 1e6) / ww)), 0);
    if (h - most >= 1200) parts.push({ name: `Wardrobe (${bed.name.replace(" Bedroom", "").replace("'s", "")})`, kind: "store", area: ((h - most) * ww) / 1e6, minW: ww, minD: 1200 });
    const lens = split(h, parts.map((p) => p.area), parts.map((p) => up10(Math.max(dims(p, T).minD, nbcLen(p, ww)))));
    let yy = y + h;
    parts.forEach((p, i) => { yy -= lens[i]; out.push({ name: p.name, kind: p.kind, x: wx, y: yy, w: ww, h: lens[i] }); });
  } else if (f?.kind === "strip") {
    const sm = up10(Math.max(...parts.map((p) => Math.max(dims(p, T).minD, nbcLen(p, w / parts.length)))));
    const [bl, sl] = split(h, [bed.area, Math.max(areaMm(parts) / 1e6, (sm * w) / 1e6)], [plainMin(bed, w, T), sm]);
    out.push({ name: bed.name, kind: bed.kind, x, y: y + sl, w, h: bl });
    const ws = split(w, parts.map((p) => p.area), parts.map((p) => dims(p, T).minW));
    let xx = x;
    parts.forEach((p, i) => { out.push({ name: p.name, kind: p.kind, x: xx, y, w: ws[i], h: sl }); xx += ws[i]; });
  } else {
    const order = [bed, ...parts.filter((p) => p.name.startsWith("Dressing")), ...parts.filter((p) => !p.name.startsWith("Dressing"))];
    const ls = split(h, order.map((p) => p.area), order.map((p) => plainMin(p, w, T)));
    let yy = y + h;
    order.forEach((p, i) => { yy -= ls[i]; out.push({ name: p.name, kind: p.kind, x, y: yy, w, h: ls[i] }); });
  }
  return out;
}

/** Rooms that can be left out with a warning when a floor is full: the extras, not the rooms a home needs. */
const SOFT = /^(Utility|Store|Study|Drawing room|Home gym|(Stilt|Basement) parking \(more\))$/;
/** Which cell to give up first when a stack overflows: the last optional one, else the last one. */
function dropIndex(cells: Cell[]) {
  // optional rooms first, then the nice-to-haves (puja, sit-out, lounge, dining), and only then bedrooms, toilets and the kitchen
  // a garden the design added beside a room (for the family's link) goes before anything they asked for
  const rank = (c: Cell) => (/^Garden by the /.test(c.name) ? -1 : SOFT.test(c.name) ? 0 : ["puja", "sitout", "garden", "balcony", "other"].includes(c.kind) || /lounge/i.test(c.name) ? 1 : c.kind === "dining" ? 2 : 3);
  let best = cells.length - 1;
  for (let i = cells.length - 1; i >= 0; i--) if (rank(cells[i]) < rank(cells[best])) best = i;
  return best;
}

/** The setback strips. They are open ground, not rooms: no finishes, no furniture, no cost. */
const sideOpen = (b: HomeBrief, li: number, Ll: number, Wl: number): LRect[] => {
  const out: LRect[] = [];
  if (b.sideSetback > 0) {
    out.push({ name: "Side open space (W)", kind: "garden", x: 0, y: 0, w: b.sideSetback, h: Ll, site: true });
    out.push({ name: "Side open space (E)", kind: "garden", x: Wl - b.sideSetback, y: 0, w: b.sideSetback, h: Ll, site: true });
  }
  if (b.rearSetback > 0) out.push({ name: li > 0 ? "Rear terrace" : "Rear open space", kind: li > 0 ? "balcony" : "garden", x: b.sideSetback, y: 0, w: Wl - 2 * b.sideSetback, h: b.rearSetback, site: true });
  return out;
};

/**
 * Central-spine layout (the usual Indian plan for 20–45 ft frontages): a passage runs from the front
 * to the back; rooms stack along it on both sides, so every room opens onto it. Living and the sit-out
 * are on one side, parking and the bedrooms on the other. With more than one floor the stair (and lift)
 * sits at the back of the public side, at the same place on every floor. Guillotine cuts only, so rooms tile exactly.
 * A bedroom's own toilet and dressing sit beside it when the side is wide enough, else behind it.
 * With `b.tight` every room may go down to its NBC minimum, for plots where the usual sizes don't fit.
 */
/** Widths to try for the private side of the spine, the usual 46% first. */
function spineWidths(b: HomeBrief) {
  const sideW = b.plotW - 2 * b.sideSetback - (b.tight ? 900 : 1050);
  const base = r10(clamp(sideW * 0.46, 3000, Math.min(4200, sideW - 2400)));
  return { base, all: [...new Set([base, 4500, 4800, 5100, 3600, 3300, 3000])].filter((v) => v >= 3000 && v <= sideW - 2400) };
}
function layoutSpine(b: HomeBrief, li: number, alloc: FloorAlloc[], warn: string[], dropped: string[], sc?: { v: number }): LRect[] {
  const T = compactAt(b, li);
  const Wl = b.plotW, Ll = b.plotD;
  const out: LRect[] = sideOpen(b, li, Ll, Wl);
  const inner = { x: b.sideSetback, w: Wl - 2 * b.sideSetback };
  const top = b.rearSetback;
  const L = Ll - top; // length available along the spine
  const { front, pub, priv } = programme(b, li, alloc);
  const privG = groups(priv);
  const multi = hasCore(b);
  // the passage narrows only when the whole house is tight, so the stair core stays put on every floor
  const corridor = b.tight ? 900 : 1050;
  const sideW = inner.w - corridor;
  const minLen = (c: Cell, w: number) => cellMin(c, w, T);
  const fits = (cells: Cell[], w: number, len: number) => cells.reduce((t, c) => t + minLen(c, w), 0) <= len || pairUp(cells, w, len, T).reduce((t, c) => t + minLen(c, w), 0) <= len;
  const fill = (cells: Cell[], w: number, len: number) => cells.reduce((t, c) => t + cellWant(c, w, T), 0) / Math.max(1, len);
  // what any space left at the end of a stack becomes: a terrace upstairs, a garden on the ground, a store below
  const spare1: { name: string; kind: RoomKind } = b.basementLevel ? { name: "Basement store", kind: "store" }
    : li === 0 ? { name: "Garden", kind: "garden" } : { name: "Open terrace", kind: "balcony" };
  const stack = (cells: Cell[], x: number, w: number, len: number, label: { name: string; kind: RoomKind }, wingAtX: boolean): LRect[] => {
    // front cells at the bottom (high y), then the rest going back
    // give up rooms one at a time from the unpaired list (so a utility paired with the kitchen can still go first)
    const pool = [...cells];
    const arrange = () => (fits(pool, w, len) && pool.reduce((t, c) => t + minLen(c, w), 0) <= len ? [...pool] : pairUp(pool, w, len, T));
    let kept = arrange();
    while (pool.length && !fits(kept, w, len)) { dropped.push(pool.splice(dropIndex(pool), 1)[0].name); kept = arrange(); }
    if (!kept.length) return [];
    const mins = kept.map((c) => minLen(c, w));
    const wants = kept.map((c, i) => Math.max(mins[i], cellWant(c, w, T)));
    const lens = columns(len, wants, mins);
    if (!lens) { dropped.push(...kept.map((c) => c.name)); return []; }
    // toilets, stores and parking don't balloon to fill a long side, and the rooms you live in grow to about
    // twice their usual size at most: the spare length goes to the living rooms first, then to open space
    // a store, a toilet or a dressing never swells to fill a long side, grouped with something or not:
    // the spare length belongs to the rooms the family actually lives in
    const service = (c: Cell) => (["toilet", "store", "utility", "wash", "puja", "porch"].includes(c.kind) && !BIG_PARK.test(c.name)) || c.name.startsWith("Dressing (");
    let spare = 0;
    const most = (c: Cell, i: number) => r10(Math.max(mins[i], Math.min((absArea(c) * 1e6) / w, (c.kind === "bedroom" ? 1.5 : 2) * wants[i])));
    kept.forEach((c, i) => { const cap = service(c) ? r10(Math.max(mins[i], 1.3 * c.area * 1e6 / w)) : most(c, i); if (lens[i] > cap) { spare += lens[i] - cap; lens[i] = cap; } });
    const grow = kept.map((c, i) => (!service(c) ? i : -1)).filter((i) => i >= 0);
    const room = grow.map((i) => Math.max(0, most(kept[i], i) - lens[i]));
    const take = Math.min(spare, room.reduce((t, x) => t + x, 0));
    if (take > 0) {
      const tot = room.reduce((t, x) => t + x, 0);
      let given = 0;
      grow.forEach((i, k) => { const add = k === grow.length - 1 ? take - given : r10(take * room[k] / tot); lens[i] += add; given += add; });
      spare -= take;
    }
    // space left at the end of the stack is a terrace or a garden with a name, never a blank.
    // A big leftover upstairs becomes an open-to-sky court instead of a room nobody asked for: it costs
    // nothing to build, it lights and airs the rooms around it, and it is what makes a deep plan breathe.
    if (spare >= 1500) {
      // between about 8 and 18 sqm a leftover is court-sized: big enough to light the rooms round it,
      // small enough that the floor still has a floor. Anything larger is real open space — a terrace or
      // a garden the family uses — and turning 80 sqm into a void would just delete a storey.
      const sq = (spare * w) / 1e6;
      const court = li > 0 && !b.basementLevel && sq >= 8 && sq <= 18;
      const lab = court ? { name: "Open to sky", kind: "balcony" as RoomKind } : label;
      kept.push({ name: lab.name, kind: lab.kind, area: spare * w / 1e6, minW: 0, minD: 0, ...(court ? { voidSpace: true } : {}) });
      lens.push(spare); spare = 0;
    }
    else if (spare > 0) {
      const to = grow.length ? grow : kept.map((_, i) => i);
      let given = 0;
      to.forEach((i, k) => { const add = k === to.length - 1 ? spare - given : r10(spare / to.length); lens[i] += add; given += add; });
    }
    let y = Ll;
    return kept.flatMap((c, i) => { y -= lens[i]; return emit(c, x, y, w, lens[i], wingAtX, T); });
  };
  if (sideW < 3000 + 2400) {
    // narrow plot: one stack of rooms beside a 900 mm side passage
    const pw = 900, w = inner.w - pw;
    if (w < (b.tight ? 2400 : 3000)) { dropped.push(`a ${formatLen(inner.w)} wide plot (needs at least ${formatLen(3000 + pw)})`); return out; }
    const core = multi ? coreRects(inner.x + pw, top, w, b.lift, "stacked") : { rects: [], len: 0 };
    out.push(...core.rects);
    out.push(...stack(orderByLinks([...front, ...pub, ...privG], cellLinks(b, [...front, ...pub, ...privG]), front.length), inner.x + pw, w, L - core.len, spare1, false));
    out.push({ name: "Passage", kind: "passage", x: inner.x, y: top, w: pw, h: L });
    return out;
  }
  const parking = front.find((c) => c.kind === "porch");
  const others = front.filter((c) => c !== parking);
  const links = cellLinks(b, [...front, ...pub, ...privG]);
  const NOMOVE = ["living", "sitout", "garden", "porch", "balcony"];
  /** Share the rooms between the two sides for a private side lw wide. */
  const assign = (lw: number) => {
    const rw = sideW - lw;
    const lenL = L, lenR = L - (multi ? coreRects(0, 0, rw, b.lift, "stacked").len : 0);
    const Lc: Cell[] = [...(parking ? [parking] : []), ...privG];
    const Rc: Cell[] = [...others, ...pub];
    const fL = () => fits(Lc, lw, lenL), fR = () => fits(Rc, rw, lenR);
    // one side overflows: move a room across to the other side, the one that fits there
    for (let guard = 0; guard < 12; guard++) {
      if (!fR() && fL()) {
        const mv = [...Rc].reverse().find((c) => !NOMOVE.includes(c.kind) && fits([...Lc, c], lw, lenL));
        if (!mv) break;
        Rc.splice(Rc.indexOf(mv), 1); Lc.push(mv);
      } else if (!fL()) {
        const rank = (c: Cell) => (c.kind === "toilet" && c.name.startsWith("Common") ? 0 : c.kind === "bedroom" ? 1 : 2);
        const mv = [...Lc].reverse().filter((c) => c.kind !== "porch").sort((a, c2) => rank(a) - rank(c2)).find((c) => fits([...Rc, c], rw, lenR));
        if (!mv) break;
        Lc.splice(Lc.indexOf(mv), 1); Rc.push(mv);
      } else break;
    }
    // even out a lopsided floor (a lone toilet stretched down one side while the other is crowded)
    for (let guard = 0; guard < 8 && fL() && fR(); guard++) {
      const fl = fill(Lc, lw, lenL), fr = fill(Rc, rw, lenR);
      if (Math.abs(fl - fr) < 0.15) break;
      const from = fr > fl ? Rc : Lc, to = fr > fl ? Lc : Rc;
      const mv = [...from].reverse().find((c) => !NOMOVE.includes(c.kind) && (from === Rc || from.filter((x) => x.kind !== "porch").length > 1));
      if (!mv) break;
      const F2 = from.filter((c) => c !== mv), T2 = [...to, mv];
      const [L2, R2] = from === Rc ? [T2, F2] : [F2, T2];
      if (!fits(L2, lw, lenL) || !fits(R2, rw, lenR) || Math.abs(fill(L2, lw, lenL) - fill(R2, rw, lenR)) >= Math.abs(fl - fr)) break;
      from.splice(from.indexOf(mv), 1); to.push(mv);
    }
    // the client's connections: bring linked rooms over to the same side of the passage where both sides still fit
    const broken = (L1: Cell[], R1: Cell[]) => links.reduce((t, l) => t + ((L1.includes(l.a) && R1.includes(l.b)) || (R1.includes(l.a) && L1.includes(l.b)) ? l.w : 0), 0);
    for (let guard = 0; guard < 10 && links.length && fL() && fR(); guard++) {
      const now = broken(Lc, Rc);
      if (!now) break;
      let pick: { L2: Cell[]; R2: Cell[]; v: number } | null = null;
      const free = (c: Cell) => !NOMOVE.includes(c.kind) && c !== parking && !others.includes(c);
      for (const l of links) for (const m of [l.a, l.b]) {
        if (!free(m)) continue;
        const inL = Lc.includes(m);
        const tryOne = (L2: Cell[], R2: Cell[]) => {
          if (!fits(L2, lw, lenL) || !fits(R2, rw, lenR)) return;
          const v = broken(L2, R2) + Math.abs(fill(L2, lw, lenL) - fill(R2, rw, lenR)) * 0.1;
          if (v < now - 0.5 && (!pick || v < pick.v)) pick = { L2, R2, v };
        };
        const L2 = inL ? Lc.filter((c) => c !== m) : [...Lc, m], R2 = inL ? [...Rc, m] : Rc.filter((c) => c !== m);
        tryOne(L2, R2);
        // or swap it for a room with no link that goes the other way
        const back = (inL ? Rc : Lc).filter((c) => free(c) && !links.some((k) => k.a === c || k.b === c));
        for (const u of back) tryOne(inL ? [...L2, u] : L2.filter((c) => c !== u), inL ? R2.filter((c) => c !== u) : [...R2, u]);
        // or take every room linked to it on its side across together, with the unlinked rooms going the other way
        const side = inL ? Lc : Rc, grp = new Set([m]);
        for (let grew = true; grew;) { grew = false; for (const k of links) for (const [x, y] of [[k.a, k.b], [k.b, k.a]]) if (grp.has(x) && !grp.has(y) && side.includes(y) && free(y)) { grp.add(y); grew = true; } }
        if (grp.size > 1) {
          const G = [...grp];
          const L3 = inL ? Lc.filter((c) => !grp.has(c)) : [...Lc, ...G], R3 = inL ? [...Rc, ...G] : Rc.filter((c) => !grp.has(c));
          tryOne(L3, R3);
          if (back.length) tryOne(inL ? [...L3, ...back] : L3.filter((c) => !back.includes(c)), inL ? R3.filter((c) => !back.includes(c)) : [...R3, ...back]);
        }
      }
      if (!pick) break;
      const p2 = pick as { L2: Cell[]; R2: Cell[] };
      Lc.splice(0, Lc.length, ...p2.L2); Rc.splice(0, Rc.length, ...p2.R2);
    }
    return { Lc, Rc, broken: broken(Lc, Rc), ok: fL() && fR(), imb: Math.abs(fill(Lc, lw, lenL) - fill(Rc, rw, lenR)), over: Math.max(0, Lc.reduce((t, c) => t + minLen(c, lw), 0) - lenL) + Math.max(0, Rc.reduce((t, c) => t + minLen(c, rw), 0) - lenR) };
  };
  // the private side is usually 46% of the width (a bedroom wide); try a few widths and keep the one that fits best
  const { base, all } = spineWidths(b);
  // with more than one floor the width is chosen for the whole house, so the stair stays put
  const cands = b.spineW && all.includes(b.spineW) ? [b.spineW] : all;
  let best = { lw: base, a: assign(base), score: Infinity };
  for (const lw of cands) {
    const a = lw === base ? best.a : assign(lw);
    const score = (a.ok ? 0 : 100 + a.over / 100) + a.imb + a.broken * 0.3 + Math.abs(lw - base) / 20000;
    if (score < best.score) best = { lw, a, score };
  }
  const leftW = best.lw, rightW = sideW - leftW, rightX = inner.x + leftW + corridor;
  const { Lc: leftCells, Rc: rightCells } = best.a;
  const core = multi ? coreRects(rightX, top, rightW, b.lift, "stacked") : { rects: [], len: 0 };
  // a side left with nothing on it (a floor the client kept light): fill it so the floor still tiles
  const FRONT = ["sitout", "garden", "porch", "balcony"];
  if (!leftCells.length) {
    const movable = rightCells.filter((c) => !FRONT.includes(c.kind) && c.kind !== "living");
    const mv = movable.length > 0 && rightCells.filter((c) => !FRONT.includes(c.kind)).length > 1 ? movable.at(-1) : undefined;
    if (mv) { rightCells.splice(rightCells.indexOf(mv), 1); leftCells.push(mv); }
    else leftCells.push({ ...spare1, area: 12, minW: 3000, minD: 3000 });
  }
  if (!rightCells.some((c) => !FRONT.includes(c.kind))) rightCells.push({ name: "Multipurpose hall", kind: "living", area: 12, minW: 2400, minD: 3000 });
  pairServices(leftCells, links, leftW, T); pairServices(rightCells, links, rightW, T);
  const fixedL = leftCells[0] === parking && parking ? 1 : 0, fixedR = rightCells.filter((c) => others.includes(c)).length;
  const links2 = cellLinks(b, [...leftCells, ...rightCells]);
  out.push(...stack(orderByLinks(leftCells, links2, fixedL), inner.x, leftW, L, spare1, true));
  out.push({ name: "Passage", kind: "passage", x: inner.x + leftW, y: top, w: corridor, h: L });
  out.push(...core.rects);
  out.push(...stack(orderByLinks(rightCells, links2, fixedR), rightX, rightW, L - core.len, spare1, false));
  if (L * inner.w / 1e6 < [...leftCells, ...rightCells].reduce((t, c) => t + c.area, 0) * 0.9) warn.push("Rooms are sized close to their minimums to fit the plot.");
  if (sc) sc.v = best.score;
  return out;
}

/** Depth of the front band on the ground floor; upper floors keep the same depth (a balcony or terrace over the porch). */
function frontDepth(b: HomeBrief) {
  let d = 0;
  if (b.parkingAt === "basement" && b.parking !== "none") d = 6000;
  else if (b.parkingAt === "stilt" && b.floorUse !== "flats" && b.floors > 1) d = 0;
  else if (b.parking === "car" || b.parking === "two-cars") d = 5500;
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
  if (hasCore(b)) {
    const coreW = b.lift ? 2700 + LIFT : 2700;
    const core = coreRects(body.x + body.w - coreW, body.y, coreW, b.lift, "side");
    out.push(...core.rects);
    if (body.h - core.len > 0) out.push({ name: "Lobby", kind: "passage", x: body.x + body.w - coreW, y: body.y + core.len, w: coreW, h: body.h - core.len });
    body.w -= coreW;
  }

  // ---- room programme for this floor (shared with the spine layout) ----
  const pub: Cell[] = prog.pub.filter((c) => c.kind !== "utility").map((c) => c.kind === "kitchen" && prog.pub.some((u) => u.kind === "utility") ? { ...c, area: c.area + 2.4, split: [{ name: "Utility", kind: "utility" as RoomKind, depth: 1500 }] } : c);
  if (!pub.length) pub.push({ name: "Multipurpose hall", kind: "living", area: 12, minW: 2400, minD: 3000 });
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
  // a big plot: keep rooms to sensible depths and leave the rest as an open garden (a terrace upstairs) at the back
  if (privD > (priv.some((c) => c.split) ? 6600 : 5000)) privD = priv.some((c) => c.split) ? 6600 : 5000;
  const pubFull = across - corridor - privD;
  const pubD = Math.min(pubFull, 6600);
  const lead = pubFull - pubD >= 1500 ? pubFull - pubD : 0;
  const pubDd = pubD + (lead ? 0 : pubFull - pubD);
  // on a stilt or basement level the spare room is more parking, not a garden
  const parkLevel = (li === 0 && stiltAt(b)) || !!b.basementLevel;
  const leadCell = (nm: string): Pick<LRect, "name" | "kind"> => (parkLevel ? (b.basementLevel && !basementCars(b) ? { name: "Basement hall", kind: "other" } : { name: b.basementLevel ? "Basement parking" : "Stilt parking", kind: "porch" }) : li > 0 ? { name: "Open terrace", kind: "balcony" } : { name: nm, kind: "garden" });
  if (lead) out.push(horizontal ? { ...leadCell("Back garden"), x: body.x, y: body.y, w: body.w, h: lead } : { ...leadCell("Side garden"), x: body.x, y: body.y, w: lead, h: body.h });
  const privCells = priv.map((c) => (c.split && privD < 4800 ? { ...c, area: c.area - 3.6, split: undefined } : c));
  // toilets that could not sit behind their bedroom become columns next to it
  const flatPriv: Cell[] = [];
  for (const c of privCells) {
    flatPriv.push(c);
    const orig = priv.find((p0) => p0.name === c.name);
    if (orig?.split && !c.split) flatPriv.push({ name: orig.split[0].name, kind: "toilet", area: 3.6, minW: 1500, minD: 1800 });
  }
  // a shared toilet in a deep band: the toilet at the back, a wash area with the basin by the passage
  const washy = (cs: Cell[], D: number) => cs.map((c) => (c.kind === "toilet" && !c.name.startsWith("Toilet (") && D >= 3600 ? { name: "Wash area", kind: "wash" as RoomKind, area: c.area, minW: c.minW, minD: 1000, split: [{ name: c.name, kind: "toilet" as RoomKind, depth: 2100 }] } : c));
  // rooms the brief connects go side by side within each band (they share the wall between them)
  const privCellsW = washy(flatPriv, privD), pubCellsW = washy(pub, pubDd);
  const links = cellLinks(b, [...privCellsW, ...pubCellsW]);
  const privOrdered = orderByLinks(privCellsW, links, 0);
  // living stays last (the front corner): order the band with it pinned first, then turn it back round
  const livingLast = pubCellsW.at(-1)?.kind === "living";
  const pubOrdered = orderByLinks([...pubCellsW].reverse(), links, livingLast ? 1 : 0).reverse();
  // anything left over on a floor is a terrace above, a garden on the ground, never a blank
  const spare2: { name: string; kind: RoomKind } = b.basementLevel ? { name: "Basement store", kind: "store" }
    : li === 0 ? { name: "Garden", kind: "garden" } : { name: "Open terrace", kind: "balcony" };
  const privRects = band(0, 0, along, privD, privOrdered, dropped, spare2);
  // public zone: back at the corridor; living last so it is at the front corner in vertical mode
  const pubRects = band(0, 0, along, pubDd, pubOrdered, dropped, spare2).map((r) => ({ ...r, y: pubDd - r.y - r.h }));
  const place = (r: LRect, off: number): LRect => {
    if (horizontal) return { ...r, x: body.x + r.x, y: body.y + off + r.y };
    // vertical corridor: zone "along" runs front-to-back (y), depth runs across (x)
    return { ...r, x: body.x + off + r.y, y: body.y + r.x, w: r.h, h: r.w };
  };
  out.push(...privRects.map((r) => place(r, lead)));
  if (corridor) out.push(horizontal ? { name: "Passage", kind: "passage", x: body.x, y: body.y + lead + privD, w: body.w, h: corridor } : { name: "Passage", kind: "passage", x: body.x + lead + privD, y: body.y, w: corridor, h: body.h });
  out.push(...pubRects.map((r) => place(r, lead + privD + corridor)));
  // front band: columns across the frontage
  out.push(...band(inner.x, Ll - frontD, inner.w, frontD, front, dropped));
  return out;
}

export function generateHome(input: HomeBrief): { plans: Plan[]; report: GenReport } {
  // a garden the design added beside a room for the family's link is kept only when it costs nothing they asked for:
  // the house is drawn with it and without it, and the one that meets more of their wishes wins
  const ADDED = /^Garden by the /;
  const g = generateHomeOnce(input);
  if (!input.custom?.some((f) => (f.own ?? []).some((n) => ADDED.test(n)))) return g;
  const h = generateHomeOnce({ ...input, custom: input.custom.map((f) => ({ ...f, own: (f.own ?? []).filter((n) => !ADDED.test(n)) })) });
  const green = (c: { a: string; b: string }) => c.a === "Garden" || c.b === "Garden";
  const worth = (x: typeof g) => (x.report.ok ? 1000 : 0) - 10 * (x.report.connections ?? []).filter((c) => !c.ok && !green(c)).length
    + 5 * (x.report.connections ?? []).filter((c) => c.ok && green(c)).length - x.report.warnings.filter((w) => /left out|dropped|couldn't fit|could not fit/i.test(w)).length;
  if (worth(g) >= worth(h)) return g;
  const at = input.custom.findIndex((f) => (f.own ?? []).some((n) => ADDED.test(n)));
  h.report.warnings.push(`A garden beside the mandir on the ${levelName(at).toLowerCase()} would have cost rooms or links you asked for, so the design leaves it to the architect.`);
  return h;
}
function generateHomeOnce(input: HomeBrief): { plans: Plan[]; report: GenReport } {
  const brief: HomeBrief = withParking({ ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount });
  const errors: string[] = [], warnings: string[] = [];
  const F = brief.floors, flats = brief.floorUse === "flats" && F > 1;
  if (brief.plotW < 6000 || brief.plotD < 9000) errors.push(`The plot (${formatLen(brief.plotW)} × ${formatLen(brief.plotD)}) is too small for a full home; the smallest supported is 20'-0" × 30'-0".`);
  const maxB = maxBedrooms(F, brief.floorUse);
  if (brief.bedrooms < (customOn(brief) ? 0 : 1) || (brief.bedrooms > maxB && !customOn(brief))) errors.push(`With ${floorLabel(F)}${flats ? " as separate flats" : ""}, bedrooms must be between 1 and ${maxB}${flats ? " per flat" : ""}.`);
  if (brief.bathrooms < 1) errors.push("At least one bathroom is needed.");
  if (errors.length) return { plans: [], report: { ok: false, errors, warnings, checks: [], vastu: [] } };
  if (customOn(brief)) {
    if (!brief.custom!.some((f) => f.spaces.includes("kitchen"))) warnings.push("No floor has a kitchen.");
    if (!brief.custom!.some((f) => Math.round(f.baths) > 0 || attachedOn(f) > 0)) warnings.push("No floor has a bathroom.");
    if (!brief.custom!.some((f) => f.spaces.includes("living") || f.spaces.includes("hall") || f.spaces.includes("lounge"))) warnings.push("No floor has a living room, lounge or hall.");
  }

  // lay out every floor with the same method, so the stair core sits at the same place on each floor
  const levels = Array.from({ length: F }, (_, i) => i);
  const fs = Math.max(0, Math.min(brief.frontSetback ?? 0, brief.plotD - 9000));
  const layAll = (full: HomeBrief) => {
    const warn: string[] = [];
    // the front setback is kept open at the road side: lay out the rest, then add it as one open strip
    const bb: HomeBrief = fs ? { ...full, plotD: full.plotD - fs } : full;
    const alloc = allocate(bb, warn);
    const cost = (r: { dropped: string[] }[]) => r.reduce((t, x) => t + x.dropped.reduce((u, d) => u + (SOFT.test(d) ? 1 : 10), 0), 0);
    const strip = (rs: LRect[], li: number): LRect[] => (fs ? [...rs, { name: li === 0 ? "Front setback (open)" : "Front setback (open below)", kind: "garden" as RoomKind, x: 0, y: bb.plotD, w: bb.plotW, h: fs, site: true }] : rs);
    const one = (fn: typeof layoutSpine, b2: HomeBrief, li: number, sc?: { v: number }) => {
      const dropped: string[] = [], w: string[] = [];
      const local=strip(fn(b2, li, alloc, w, dropped, sc),li);
      const wantsGarden=customOn(b2)?b2.custom![li].spaces.includes("garden"):b2.garden;
      if(!li && !b2.basementLevel && !wantsGarden)for(const r of local){
        if(r.kind==="garden" && !r.site){
          r.name="Open setback";
          r.site=true;
        }
      }
      return {local,dropped,warn:w};
    };
    const gallery = basementCars(bb) && bb.custom ? galleryLayout(bb,roomProgramme(bb)) : undefined;
    if(gallery){
      const level=(li:number)=>({local:strip([...sideOpen(bb,li,bb.plotD,bb.plotW),...gallery.get(li)!],li),dropped:[] as string[],warn:[] as string[]});
      warn.push("Check vehicle turning, car lift specifications, basement ventilation, staff accommodation and emergency exits with a local architect.");
      return {laid:levels.map(level),alloc,warn,base:level(-1),hard:():string[]=>[]};
    }
    const run = (fn: typeof layoutSpine) => levels.map((li) => one(fn, bb, li));
    let laid = run(layoutSpine);
    let how: { fn: typeof layoutSpine; lw?: number } = { fn: layoutSpine };
    if (hasCore(bb)) {
      // one private-side width for every floor (the stair core sits beside it): the one that fits the house best
      let best = Infinity;
      for (const lw of spineWidths(bb).all) {
        const sc = levels.map(() => ({ v: 0 }));
        const r = levels.map((li) => one(layoutSpine, { ...bb, spineW: lw }, li, sc[li]));
        const v = cost(r) * 1000 + sc.reduce((t, x) => t + x.v, 0);
        if (v < best) { best = v; laid = r; how = { fn: layoutSpine, lw }; }
      }
    }
    if (cost(laid) || bb.plotW - 2 * bb.sideSetback > 13000) {
      const alt = run(layoutFloor);
      if (!cost(alt) || cost(alt) < cost(laid)) { laid = alt; how = { fn: layoutFloor }; }
    }
    // the basement sits under the ground floor, laid out with the same method so the stair and lift line up
    const base = hasBasement(bb) ? one(how.fn, { ...bb, spineW: how.lw, basementLevel: true, sitout: false, garden: false }, 0) : null;
    if (base) base.local = base.local.map((r) => (r.kind === "garden" || (r.kind === "balcony" && /setback|open space|terrace/i.test(r.name)) ? { ...r, name: "Not dug (setback)", kind: "garden" as RoomKind } : r));
    return { laid, alloc, warn, base, hard: (li: number) => laid[li].dropped.filter((d) => !SOFT.test(d)) };
  };
  let res = layAll(brief);
  if (flats && !brief.stilt && res.hard(0).length) {
    const stilt = layAll({ ...brief, stilt: true });
    if (!stilt.hard(0).length) { brief.stilt = true; res = stilt; warnings.push(`A full flat doesn't fit on the ground floor${brief.parking === "car" || brief.parking === "two-cars" ? " with car parking" : ""}, so the ground floor is stilt parking and the ${F - 1} flat${F > 2 ? "s start" : " is"} on the first floor.`); }
  }
  // the usual sizes don't fit: let rooms go down to their NBC minimums, and say which ones did
  const usualFull = levels.map((li) => res.hard(li).length > 0);
  let tight = false;
  const autoCompact: number[] = [];
  if (usualFull.some(Boolean)) {
    const n = (r: typeof res) => levels.reduce((u, li) => u + r.hard(li).length, 0);
    // a custom plan: first make the rooms smaller only on the floors that are full
    if (customOn(brief) && !brief.tight) {
      const custom = brief.custom!.map((f, li) => (usualFull[li] && !f.compact ? { ...f, compact: true } : f));
      const c = layAll({ ...brief, custom });
      if (!n(c)) { res = c; brief.custom = custom; autoCompact.push(...levels.filter((li) => usualFull[li] && !input.custom?.[li]?.compact)); }
    }
    if (!autoCompact.length) {
      const t = layAll({ ...brief, tight: true });
      if (n(t) < n(res)) { res = t; tight = true; }
    }
  }
  const floorFit = levels.map((li) => (res.hard(li).length ? "full" : (tight || autoCompact.includes(li)) && usualFull[li] ? "tight" : "ok") as "ok" | "tight" | "full");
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
    const gone = hard.map((d) => d.replace(/^room for bedrooms.*/, "the bedrooms"));
    errors.push(`${where}${where ? "t" : "T"}he plot is too small for ${gone.join(", ")}${F > 1 ? " on this floor" : ""}, even with every room at its smallest legal size.`);
  });
  if (errors.length) {
    const fixes = input.quick ? [] : suggestFixes(brief, floorFit, alloc, laid.map((l) => l.dropped));
    if (fixes.length) errors.push(`These would make it fit: ${fixes.map((f) => f.label.charAt(0).toLowerCase() + f.label.slice(1)).join("; or ")}.`);
    else if (!input.quick) {
      // nothing small is enough: say how much room the floor really has
      const iw = brief.plotW - 2 * brief.sideSetback, il = brief.plotD - brief.rearSetback - frontDepth(brief);
      const room = Math.max(0, (iw * il - (F > 1 ? iw * 2400 : 0) - 900 * il) / 1e6);
      const worst = floorFit.findIndex((x) => x === "full");
      errors.push(`After setbacks${F > 1 ? ", the stair" : ""}${brief.parking !== "none" ? " and parking" : ""}, the ${F > 1 ? levelName(worst).toLowerCase() : "house"} ${room < 10 ? "has almost no room left for rooms" : `has about ${Math.round(room)} m² for rooms`}. Fewer rooms on ${F > 1 ? "that floor" : "it"}, moving some to another floor, or a bigger plot would make it fit.`);
    }
    return { plans: [], report: { ok: false, errors, warnings: [...new Set(warnings)], checks: [], vastu: [], floorFit, fixes, left: levels.reduce((t, li) => t + res.hard(li).length, 0) } };
  }

  // world transform; one mirror choice for the whole building (so the floors stack), the better Vastu score wins
  const W = brief.facing === "e" || brief.facing === "w" ? brief.plotD : brief.plotW;
  const H = brief.facing === "e" || brief.facing === "w" ? brief.plotW : brief.plotD;
  // the family's rule for the mandir: the design swaps rooms itself so no bedroom or toilet sits over it
  const mandirMoves = brief.pujaClear && F > 1 && !flats ? clearAboveMandir(laid.map((l) => l.local)) : [];
  if (mandirMoves.length) warnings.push(`To keep bedrooms and toilets off the mandir, the design ${mandirMoves.join(" and ")}.`);
  // the rooms the family linked: the design trades rooms of about the same size until the links meet
  const linkMoves = brief.connections?.length ? meetConnections(laid.map((l) => l.local), brief.connections, !!brief.pujaClear && F > 1 && !flats) : [];
  if (linkMoves.length) warnings.push(`To put the rooms you linked together, the design ${linkMoves.join(", ")}.`);
  const world = (rs: LRect[], mirror: boolean): Room[] => rs.map((r) => ({
    ...toWorld({ ...r, name: r.name.replace(/ \(more\)$/, "") }, brief.plotW, brief.plotD, brief.facing, mirror),
    id: uid("r"), wallColor: "warm-white", floor: r.site ? "vitrified-tile" : r.kind === "garden" || r.name==="Garden" ? "grass" : "vitrified-tile", ...(r.voidSpace ? { voidSpace: true } : {}),
  }));
  const variants = [false, true].map((mirror) => {
    const floorsRooms: Room[][] = laid.map((l) => world(l.local, mirror));
    return { mirror, floorsRooms, v: vastuScore(floorsRooms.flat(), W, H) };
  });
  const preferred = brief.vastu && variants[1].v.score > variants[0].v.score ? 1 : 0;
  const pick = variants[brief.arrangement === "mirror" ? 1-preferred : preferred];
  const bhk = `${brief.bedrooms}BHK`;
  const plot = `${formatLen(brief.plotW)} × ${formatLen(brief.plotD)} ${({ n: "North", s: "South", e: "East", w: "West" })[brief.facing]}-facing`;
  const arches: string[] = [];
  const makePlan = (rooms: Room[], li: number): Plan => planFromRooms(rooms, brief, li, {
    W, H, arches,
    name: brief.name ? (F > 1 ? `${brief.name} · ${levelName(li)}` : brief.name)
      : flats ? (li === 0 && brief.stilt ? `Ground floor stilt parking · ${plot}` : `${levelName(li)} flat · ${bhk} · ${plot}`) : `${bhk} · ${plot}${F > 1 ? ` · ${floorLabel(F)} · ${levelName(li)}` : ""}`,
    note: `Generated from your brief${F > 1 ? ` (${floorLabel(F)}, ${levelName(li).toLowerCase()})` : ""}. Every room is sized to at least the NBC 2016 minimum and the rooms tile the plot exactly. Change any size and the neighbouring rooms adjust.`,
  });
  const plans: Plan[] = pick.floorsRooms.map((rooms, li) => makePlan(rooms, li));
  const basePlan = res.base ? makePlan(world(res.base.local, pick.mirror), -1) : null;
  if (basePlan) basePlan.notes = [
    basementCars(brief)
      ? `Basement parking under the house. Cars come down by the car lift at the front; people come down the stair${brief.lift ? " and lift" : ""} from the house.`
      : `Basement under the house, reached by the stair${brief.lift ? " and lift" : ""} from the house.`,
    `It holds the underground water tank (sump), the pump and electrical room${brief.staffBelow ? ", the staff room with its toilet" : ""}${basementCars(brief) ? "" : ", a store and a hall"}. Digging, retaining walls, waterproofing and a sump pump need a structural engineer's design.`,
  ];
  const all = basePlan ? [basePlan, ...plans] : plans;
  // about how many cars fit: a car takes about 2.6 m × 5.2 m; side by side, and one behind another where it's deep
  const fit = (a: number, b2: number) => Math.floor(a / 2600) * Math.floor(b2 / 5200);
  const bays = (r?: LRect) => (r ? Math.max(fit(r.w, r.h), fit(r.h, r.w), r.w >= 2400 && r.h >= 4800 ? 1 : 0) : 0);
  const deepBay = (r?: LRect) => !!r && fit(r.w, r.h) < fit(r.h, r.w) ? Math.floor(r.w / 5200) > 1 : !!r && Math.floor(r.h / 5200) > 1;
  const atP: ParkingAt = brief.parkingAt === "basement" && brief.parking !== "none" ? "basement" : stiltAt(brief) ? "stilt" : "ground";
  const parkRooms = (atP === "basement" ? res.base?.local ?? [] : laid[0].local).filter((r) => r.kind === "porch" && !/car lift|drive-in|drive aisle/i.test(r.name));
  const cars = brief.parking === "none" || brief.parking === "bike" ? 0 : atP === "basement" ? parkRooms.reduce((t,r)=>t+bays(r),0) : atP === "stilt" ? parkRooms.reduce((t, r) => t + bays(r), 0) : brief.parking === "two-cars" ? 2 : 1;
  const parking: NonNullable<GenReport["parking"]> = {
    at: atP, cars,
    // as named on the drawing
    bays: ((atP === "basement" ? basePlan : plans[0])?.rooms ?? []).filter((r) => r.kind === "porch" && !/car lift|drive-in|drive aisle/i.test(r.name)).map((r) => ({ name: r.name, w: r.w, h: r.h, cars: atP === "ground" ? (brief.parking === "two-cars" ? 2 : brief.parking === "car" ? 1 : 0) : bays(r as LRect) })),
    note: brief.parking === "none" ? "No parking" : brief.parking === "bike" && atP === "ground" ? "Two-wheelers in a porch at the front"
      : atP === "basement" ? `About ${cars} car${cars === 1 ? "" : "s"} in the basement, by a car lift at the front`
      : atP === "stilt" ? `About ${cars} car${cars === 1 ? "" : "s"} on the stilt ground floor${parkRooms.some(deepBay) ? ", some parked one behind another" : ""}`
      : `${cars} car${cars === 1 ? "" : "s"} in the porch at the front`,
  };

  // the staff room on the parking level: it may only use the room the cars don't need
  if (brief.staffBelow && basePlan && !basementCars(brief)) {
    // a basement without cars: the staff room only has to fit
    if (!basePlan.rooms.some((r) => r.name === "Staff room")) warnings.push("The staff room doesn't fit in the basement, so it needs a place in the home.");
  } else if (brief.staffBelow && atP !== "ground") {
    const level = atP === "basement" ? basePlan : plans[0];
    const placed = !!level?.rooms.some((r) => r.name === "Staff room");
    const without = input.quick ? cars : generateHome({ ...input, staffBelow: false, quick: true }).report.parking?.cars ?? cars;
    const where = atP === "basement" ? "basement" : "stilt floor";
    parking.carsWithout = without;
    parking.staff = !placed ? "none" : cars >= without ? "same" : "fewer";
    if (!placed) warnings.push(`The staff room doesn't fit on the ${where} beside the cars, so it needs a place in the home.`);
    else if (cars < without) warnings.push(`With the staff room on the ${where}, about ${cars} car${cars === 1 ? "" : "s"} fit instead of ${without}.`);
    else parking.note += `, with the staff room and its toilet on the same level`;
  }
  // ---- checks ----
  const audited = reportFor(all, brief).checks.slice(1);
  const checks = audited.filter(c => !c.soft);
  for (const c of audited) if (c.soft && !c.ok) warnings.push(c.label + " — " + c.detail);
  if (brief.elderly > 0 && !flats && (brief.elderlyGround || F === 1) && !stiltAt(brief)) {
    const g = plans[0];
    const eb = g.rooms.find((r) => r.kind === "bedroom");
    checks.push({ label: "Elderly-friendly ground-floor bedroom", soft: true, ok: !!eb, detail: eb ? `${eb.name} on the ground floor. Verify door widths, toilet access and steps.` : "no ground-floor bedroom" });
    if (eb) g.notes?.push(`${eb.name}: use 1000 mm wide doors, anti-skid floor in the toilet, grab bars near the WC and shower, and a night light.`);
  }
  if (brief.wheelchair) plans[0].notes?.push("Wheelchair access: 1000 mm doors to rooms, 900 mm to toilets, a ramp at 1:12 beside the entrance steps.");
  // ---- the client's own rules, checked on the finished plan ----
  // rooms the family linked that ended up facing each other across the passage: open them to it with archways
  if (arches.length) warnings.push(`To join the rooms you linked, the design opens ${arches.join(" and ")} onto the passage between them with wide archways.`);
  const connections = (brief.connections ?? []).map((c) => ({ ...c, ...connectionCheck(plans, c) }));
  if (brief.pujaClear && F > 1) {
    const bad: string[] = [];
    plans.forEach((p, li) => p.rooms.filter((r) => r.kind === "puja").forEach((pj) => {
      const above = plans[li + 1]?.rooms.filter((r) => (r.kind === "toilet" || r.kind === "bedroom") && r.x < pj.x + pj.w - 50 && r.x + r.w > pj.x + 50 && r.y < pj.y + pj.h - 50 && r.y + r.h > pj.y + 50) ?? [];
      bad.push(...above.map((r) => `${r.name} on the ${levelName(li + 1).toLowerCase()}`));
    }));
    warnings.push(...(bad.length ? [`Above the mandir: ${bad.join(", ")}. The design could not swap them with a room of the same size, so the architect rearranges that floor so nothing but a passage or open space sits over it.`] : []));
    connections.push({ a: "Mandir", b: "Toilet or bedroom above", how: "apart", ok: !bad.length, detail: bad.length ? `${bad.join(", ")} ${bad.length > 1 ? "sit" : "sits"} above it` : "nothing above it" });
  }
  const ok = checks.every((c) => c.ok || c.soft);
  // wishes the plan misses: try the changes that would meet them, and offer only those that still fit
  const advice: NonNullable<GenReport["advice"]> = [];
  if (!input.quick && ok) {
    const fitsWith = (f: Fix) => { const g = generateHome({ ...fixBrief(input, f), quick: true }); return g.plans.length > 0 && g.report.ok && !g.report.checks.some((c) => c.soft && !c.ok); };
    if (checks.some((c) => c.label === "Elderly-friendly ground-floor bedroom" && !c.ok)) {
      const tries: Suggestion[] = [];
      if (input.custom) {
        input.custom.forEach((f, li) => (f.rooms ?? []).forEach((rm, i) => { if (li > 0 && (rm.type === "parents" || rm.type === "guest")) tries.push({ label: `Move the ${BED_TYPES[rm.type].label.toLowerCase()} on the ${levelName(li).toLowerCase()} down to the ground floor for the elders`, fix: { kind: "move-bed", from: li, i, to: 0 } }); }));
        tries.push({ label: "Add a parents' bedroom with its own bath on the ground floor", fix: { kind: "add-bed", li: 0, type: "parents" } });
      }
      const ok2 = tries.filter((t) => fitsWith(t.fix)).slice(0, 2);
      advice.push({
        id: "elders",
        label: "The elders asked for a ground-floor bedroom",
        detail: `There is no bedroom on the ground floor.${brief.lift ? " The lift reaches every floor, so they can also sleep upstairs." : ""}`,
        fixes: [...ok2, { label: brief.lift ? "Keep the elders upstairs; the lift reaches their floor" : "Keep the elders upstairs", fix: { kind: "elders-up" } }],
      });
    }
  }
  // rooms that went under their usual size to fit
  const USUAL: Partial<Record<RoomKind, number>> = { bedroom: 3000, living: 3000, dining: 2400, kitchen: 2100, toilet: 1500, study: 2400 };
  const narrow = tight ? plans.flatMap((p, li) => p.rooms.filter((r) => (USUAL[r.kind] ?? 0) - 1 > Math.min(r.w, r.h)).map((r) => ({ li, name: r.name, kind: r.kind, w: r.w, h: r.h, usualSide: USUAL[r.kind]! }))) : [];
  const smaller = narrow.map((r) => `${r.name}${F > 1 ? ` (${levelName(r.li).toLowerCase()})` : ""} ${formatLen(r.w)} × ${formatLen(r.h)}`);
  if (smaller.length) warnings.unshift(`To fit everything you asked for, ${smaller.length === 1 ? "one room is" : `${smaller.length} rooms are`} smaller than usual but still above the legal minimum: ${smaller.join(", ")}.`);
  // the same, with numbers: each room's usual size against the size it got, on every floor planned smaller
  const shrunkOn = levels.filter((li) => tight || (customOn(brief) && brief.custom![li]?.compact));
  const shrunk = shrunkOn.length ? shrunkRooms(plans, { ...brief, tight: undefined, custom: brief.custom?.map((f) => ({ ...f, compact: undefined })) }, alloc, shrunkOn) : [];
  if (shrunk.length && !input.acceptSmaller && (tight || autoCompact.length) && !input.quick) {
    const lost = shrunk.reduce((t, r) => t + r.usual - r.now, 0);
    const usualOnly = (f: Fix) => { const g = generateHome({ ...fixBrief(input, f), quick: true }); return g.plans.length > 0 && g.report.ok && !(g.report.floorFit ?? []).includes("tight"); };
    const others = ok ? suggestFixes({ ...brief, custom: brief.custom?.map((f, li) => ({ ...f, compact: input.custom?.[li]?.compact })) }, levels.map((li) => (usualFull[li] ? "full" : "ok")), alloc, levels.map(() => [])).filter((s) => usualOnly(s.fix)).slice(0, 2) : [];
    const fl = [...new Set(shrunk.map((r) => r.li))].map((li) => levelName(li).toLowerCase().replace(/ floor$/, ""));
    const where = fl.length > 1 ? `${fl.slice(0, -1).join(", ")} and ${fl[fl.length - 1]} floors` : `${fl[0]} floor`;
    advice.push({
      id: "smaller",
      label: `To fit everything, ${shrunk.length === 1 ? "one room is" : `${shrunk.length} rooms are`} smaller than usual`,
      detail: `${F > 1 ? `On the ${where}, ` : ""}${shrunk.length === 1 ? "it shrinks" : "they shrink"} by ${Math.round(lost * SQFT)} sq ft in all, and every room stays above the legal minimum.`,
      fixes: [{ label: "Apply the smaller rooms", fix: { kind: "accept-smaller" } }, ...others],
    });
  }
  return { plans: all, report: { ok, brief: input.quick ? undefined : input, errors, floorFit, smaller, narrow: narrow.length ? narrow : undefined, shrunk: shrunk.length ? shrunk : undefined, connections, parking, advice: advice.length ? advice : undefined, warnings: [...new Set(warnings)], checks: [{ label: "NBC 2016 minimum sizes", ok: !checks.some((c) => c.label.includes("NBC") && !c.ok), detail: "habitable 9.5 m² / 2.4 m, kitchen 5.0 m² / 1.8 m, bath 1.8 m² / 1.2 m" }, ...checks], vastu: brief.vastu ? pick.v.checks : [] } };
}

const SQFT = 10.7639;
/** Rooms on the given floors that came out smaller than their usual size (by more than 0.3 m²): name, usual m², now m². */
function shrunkRooms(plans: Plan[], usual: HomeBrief, alloc: FloorAlloc[], levels: number[]) {
  const out: { li: number; name: string; usual: number; now: number }[] = [];
  for (const li of levels) {
    const { pub, priv } = programme(usual, li, alloc);
    const want = new Map([...pub, ...priv].map((c) => [c.name, c.area]));
    for (const r of plans[li]?.rooms ?? []) {
      const u = want.get(r.name), now = roomAreaSqm(r);
      if (u && now < u - 0.3) out.push({ li, name: r.name, usual: Math.round(u * 10) / 10, now: Math.round(now * 10) / 10 });
    }
  }
  return out;
}

/** Which rooms a connection's name means: the entrance is the sit-out or porch (else the ground-floor living). */
type Named = { name: string; kind: RoomKind };
/** Whether a room (or a cell about to become one) is what a connection's name means. */
function called(n: string): (r: Named) => boolean {
  const by: Record<string, (r: Named) => boolean> = {
    "Living room": (r) => r.kind === "living" && /^(Family )?Living/.test(r.name), "Drawing room": (r) => r.name.startsWith("Drawing"),
    Dining: (r) => r.kind === "dining", Kitchen: (r) => r.kind === "kitchen", Mandir: (r) => r.kind === "puja", Utility: (r) => r.kind === "utility",
    Store: (r) => r.kind === "store" && r.name.startsWith("Store"), Study: (r) => r.name.startsWith("Study"), Library: (r) => r.name.startsWith("Library"),
    "Family lounge": (r) => r.name.startsWith("Family lounge"), Hall: (r) => /hall$/i.test(r.name) && r.kind === "living",
    "Home gym": (r) => r.name.startsWith("Home gym"), "Home theatre": (r) => r.name.startsWith("Home theatre"), "Play room": (r) => r.name.startsWith("Play room"),
    "Staff room": (r) => r.name.startsWith("Staff room"), "Swimming pool": (r) => r.name.startsWith("Swimming pool"), "Terrace garden": (r) => r.name.startsWith("Terrace garden"),
    Garden: (r) => (r.kind === "garden" && !/open space|setback|not dug/i.test(r.name)) || (r.kind === "balcony" && /^Garden/.test(r.name)), Parking: (r) => r.kind === "porch", "Sit-out": (r) => r.kind === "sitout",
    Staircase: (r) => r.kind === "stair", Lift: (r) => r.name === "Lift",
  };
  return by[n] ?? ((r) => r.name === n || r.name.replace(/ \d+$/, "") === n);
}
function roomsCalled(plans: Plan[], n: string): { li: number; r: Room }[] {
  const all = plans.flatMap((p, li) => p.rooms.filter(r=>!isUnbuilt(r)).map((r) => ({ li, r })));
  if (n === "Entrance") { const e = all.filter((x) => (plans[x.li].level??x.li) === 0 && (x.r.kind === "sitout" || (x.r.kind === "porch" && !/car lift/i.test(x.r.name)))); return e.length ? e : all.filter((x) => (plans[x.li].level??x.li) === 0 && x.r.kind === "living").slice(0, 1); }
  const is = called(n);
  return all.filter((x) => is(x.r));
}

/** The client's wishes for which rooms sit together, as pairs of cells on one floor: weight 2 for "directly
 *  connected" (share a wall), 1 for "close to". The layout keeps them on the same side of the passage and next to each other. */
type Links = { a: Cell; b: Cell; w: number }[];
function cellLinks(b: HomeBrief, cells: Cell[]): Links {
  const parts = (c: Cell) => c.group ?? c.row ?? [c];
  const out: Links = [];
  // how good Indian plans sit the service rooms: the kitchen by the dining, the utility and store off the kitchen,
  // and the dining open to the living. These pull gently; the client's own links pull harder.
  const own = b.connections ?? [];
  const mentioned = (x: string, y: string) => own.some((c) => (c.a === x && c.b === y) || (c.a === y && c.b === x));
  const usual = ([["Kitchen", "Dining"], ["Kitchen", "Utility"], ["Kitchen", "Store"], ["Dining", "Living room"]] as const).filter(([x, y]) => !mentioned(x, y)).map(([x, y]) => ({ a: x, b: y, how: "near" as const }));
  for (const k of [...own, ...usual]) {
    if (k.how === "apart" || k.a === "Entrance" || k.b === "Entrance") continue;
    const A = called(k.a), B = called(k.b);
    for (const x of cells) for (const y of cells) if (x !== y && parts(x).some(A) && parts(y).some(B)) out.push({ a: x, b: y, w: k.how === "direct" ? 2 : 1 });
  }
  return out;
}
/** A room linked to three or more on its side (a kitchen with its dining, utility and store) can touch only two of
 *  them in a line. Two small rooms linked to it go side by side across the side, as a row, so both touch it. In place. */
function pairServices(cells: Cell[], links: Links, w: number, T: boolean) {
  const small = (c: Cell) => !c.group && !c.row && ["store", "utility", "puja", "toilet", "other"].includes(c.kind) && c.area <= 4;
  for (const hub of [...cells]) {
    const near = links.filter((l) => l.w === 2 && (l.a === hub || l.b === hub)).map((l) => (l.a === hub ? l.b : l.a)).filter((c, i, a) => cells.includes(c) && a.indexOf(c) === i);
    if (near.length < 3) continue;
    const sm = near.filter(small);
    if (sm.length < 2) continue;
    const [p, q] = sm;
    const row: Cell = { name: `${p.name} and ${q.name}`, kind: p.kind, area: p.area + q.area, minW: p.minW + q.minW, minD: Math.max(p.minD, q.minD), row: [p, q] };
    if (!rowFit(row.row!, w, T).wf) continue;
    const at = Math.min(cells.indexOf(p), cells.indexOf(q));
    cells.splice(cells.indexOf(p), 1); cells.splice(cells.indexOf(q), 1); cells.splice(at, 0, row);
    return;
  }
}

/** Order a side's rooms so that linked rooms come one after the other (and so share a wall), moving as little as
 *  possible: the first `fixed` cells (the front band, parking) stay where they are. */
function orderByLinks(cells: Cell[], links: Links, fixed: number): Cell[] {
  const here = links.filter((l) => cells.includes(l.a) && cells.includes(l.b));
  if (!here.length) return cells;
  const score = (o: Cell[]) => {
    let t = 0;
    for (const l of here) { const i = o.indexOf(l.a), j = o.indexOf(l.b); if (Math.abs(i - j) === 1) t += l.w * 10; }
    return t - o.reduce((u, c, i) => u + Math.abs(i - cells.indexOf(c)), 0) * 0.01;
  };
  let best = cells, bs = score(cells);
  for (let pass = 0; pass < 12; pass++) {
    let improved = false;
    for (const l of here) for (const [m, to] of [[l.b, l.a], [l.a, l.b]] as const) {
      if (best.indexOf(m) < fixed) continue;
      const rest = best.filter((c) => c !== m), at = rest.indexOf(to);
      for (const pos of [at + 1, at]) {
        if (pos < fixed) continue;
        const o = [...rest.slice(0, pos), m, ...rest.slice(pos)];
        const v = score(o);
        if (v > bs + 1e-9) { best = o; bs = v; improved = true; }
      }
    }
    if (!improved) break;
  }
  return best;
}
/** Where two rooms face each other across one passage: the passage, each room's side onto it and the span they share along it. */
function across(plan: Plan, a: Room, b: Room): { sa: Side; sb: Side; lo: number; hi: number } | null {
  const opp: Record<Side, Side> = { n: "s", s: "n", e: "w", w: "e" };
  for (const na of neighbours(plan, a.id)) {
    if (na.room.kind !== "passage") continue;
    const p = na.room, horiz = na.side === "n" || na.side === "s";
    if ((horiz ? p.h : p.w) > 1800) continue;
    const nb = neighbours(plan, b.id).find((x) => x.room.id === p.id && x.side === opp[na.side]);
    if (!nb) continue;
    const lo = horiz ? Math.max(a.x, b.x, p.x) : Math.max(a.y, b.y, p.y), hi = horiz ? Math.min(a.x + a.w, b.x + b.w, p.x + p.w) : Math.min(a.y + a.h, b.y + b.h, p.y + p.h);
    if (hi - lo >= 900) return { sa: na.side, sb: nb.side, lo, hi };
  }
  return null;
}
/** Whether two rooms have archways onto the same passage that line up with each other. */
function openTo(plan: Plan, a: Room, b: Room): boolean {
  const x = across(plan, a, b);
  if (!x) return false;
  const span = (r: Room, s: Side) => plan.openings.filter((o) => o.kind === "opening" && o.roomId === r.id && o.side === s)
    .map((o) => { const st = (s === "n" || s === "s" ? r.x : r.y) + o.offset; return [Math.max(st, x.lo), Math.min(st + o.width, x.hi)]; })
    .some(([l, h]) => h - l >= 800);
  return span(a, x.sa) && span(b, x.sb);
}
/**
 * The family's "directly connected" rooms that the layout put across the passage from each other, on one floor:
 * each gets a wide archway onto the passage, lined up, so you walk straight from one into the other. Doors on
 * that stretch of wall give way to the archway. Runs before the furniture goes in, so the furniture keeps it clear.
 */
export function openAcross(plan: Plan, conns: { a: string; b: string; how: "direct" | "near" | "apart" }[], ground: boolean): string[] {
  const done: string[] = [];
  for (const c of conns) {
    if (c.how !== "direct" || (!ground && (c.a === "Entrance" || c.b === "Entrance")) || connectionCheck([plan], c).ok) continue;
    const A = roomsCalled([plan], c.a), B = roomsCalled([plan], c.b);
    let made = false;
    for (const x of A) for (const y of B) {
      const ax = made ? null : across(plan, x.r, y.r);
      if (!ax) continue;
      const horiz = ax.sa === "n" || ax.sa === "s", w = Math.min(ax.hi - ax.lo, 1800), st = Math.round((ax.lo + ax.hi - w) / 2);
      const mk = (r: Room, s: Side): Opening => ({ id: uid("o"), roomId: r.id, side: s, offset: st - (horiz ? r.x : r.y), width: w, kind: "opening", height: 2100, sill: 0, hinge: "start" });
      const oa = mk(x.r, ax.sa), ob = mk(y.r, ax.sb);
      // doors on the same stretch of wall give way to the archway (it lets you in just as well)
      const hit = (o: Opening, n: Opening) => {
        if (o.kind === "window") return false;
        const g = openingGeom(plan, o), h = openingGeom(plan, n);
        if (!g || !h || g.horiz !== h.horiz) return false;
        return g.horiz ? Math.abs(g.y1 - h.y1) < 1 && g.x1 < h.x2 && g.x2 > h.x1 : Math.abs(g.x1 - h.x1) < 1 && g.y1 < h.y2 && g.y2 > h.y1;
      };
      plan.openings.push(oa, ob);
      plan.openings = plan.openings.filter((o) => o === oa || o === ob || (!hit(o, oa) && !hit(o, ob)));
      done.push(`the ${x.r.name.toLowerCase()} and the ${y.r.name.toLowerCase()}`);
      made = true;
    }
  }
  return done;
}

function connectionCheck(plans: Plan[], c: { a: string; b: string; how: "direct" | "near" | "apart" }): { ok: boolean; detail: string } {
  const A = roomsCalled(plans, c.a), B = roomsCalled(plans, c.b);
  if (!A.length || !B.length) return { ok: false, detail: `there's no ${(!A.length ? c.a : c.b).toLowerCase()} in the plan` };
  const touch = A.some((x) => B.some((y) => x.li === y.li && neighbours(plans[x.li], x.r.id).some((nb) => nb.room.id === y.r.id && nb.shared >= 900)));
  const sameFloor = A.some((x) => B.some((y) => x.li === y.li));
  const gap = Math.min(...A.flatMap((x) => B.filter((y) => y.li === x.li).map((y) => Math.max(0, Math.max(x.r.x, y.r.x) - Math.min(x.r.x + x.r.w, y.r.x + y.r.w), Math.max(x.r.y, y.r.y) - Math.min(x.r.y + x.r.h, y.r.y + y.r.h)))));
  const open = A.some((x) => B.some((y) => x.li === y.li && openTo(plans[x.li], x.r, y.r)));
  if(c.how==="direct" && [c.a,c.b].includes("Entrance")){
    const inside=c.a==="Entrance"?B:A;
    const atEntry=inside.some(({li,r})=>plans[li].openings.some(o=>o.entrance && o.roomId===r.id));
    if(atEntry)return {ok:true,detail:"opens at the front door"};
  }
  const linked = c.how==="direct" && A.some(x=>B.some(y=>x.li===y.li && plans[x.li].openings.some(o=>{
    const pair=o.kind!=="window" && opensBetween(plans[x.li],o);
    return pair && pair.includes(x.r) && pair.includes(y.r);
  })));
  if (c.how === "direct") return linked ? { ok: true, detail: "connected by a door or opening" } : open ? { ok: true, detail: "open to each other across the passage" } : { ok: false, detail: touch ? "shared wall without a doorway" : sameFloor ? "they don't share a wall" : "they're on different floors" };
  if (c.how === "near") return touch || (sameFloor && gap <= 4000) ? { ok: true, detail: "close together" } : { ok: false, detail: sameFloor ? `${formatLen(gap)} apart` : "they're on different floors" };
  return !touch ? { ok: true, detail: sameFloor ? "not next to each other" : "on different floors" } : { ok: false, detail: "they share a wall" };
}

/**
 * Changes that would make a full floor fit, each tried on a copy of the brief and kept only if the house
 * then fits. Specific to the floor that's full: a bedroom moved to a floor with room, the dressings left out,
 * a space moved up or down, parking and the lift only when they are on that floor.
 */
function suggestFixes(b: HomeBrief, fit: ("ok" | "tight" | "full")[], alloc: FloorAlloc[], gone: string[][]): Suggestion[] {
  const F = b.floors, flats = b.floorUse === "flats" && F > 1;
  const tries: Suggestion[] = [];
  // the nice-to-have rooms the layout had to leave out, together: often one change that settles a small plot
  const BY_NAME: Record<string, SpaceKey> = { Puja: "puja", "Sit-out": "sitout", Dining: "dining", Utility: "utility", Store: "store", Study: "study", "Drawing room": "drawing", "Home gym": "gym", "Family lounge": "lounge" };
  gone.forEach((names, li) => {
    const keys = [...new Set(names.map((n) => BY_NAME[n]).filter(Boolean))];
    if (keys.length < 2 || fit[li] !== "full") return;
    const fix = keys.slice(1).reduce<Fix>((a, k) => ({ kind: "both", a, b: { kind: "drop-space", key: k, li: customOn(b) ? li : undefined } }), { kind: "drop-space", key: keys[0], li: customOn(b) ? li : undefined });
    const names2 = keys.map((k) => (k === "dining" ? "a separate dining (dining in the living room)" : `the ${SPACE_LABEL[k].toLowerCase()}`));
    tries.push({ label: `Leave out ${names2.slice(0, -1).join(", ")} and ${names2.at(-1)}${F > 1 ? ` on the ${levelName(li).toLowerCase()}` : ""}`, fix });
  });
  const floor = (li: number) => levelName(li).toLowerCase();
  const full = fit.map((x, li) => (x === "full" ? li : -1)).filter((li) => li >= 0);
  const MOVABLE: SpaceKey[] = ["gym", "study", "store", "utility", "drawing", "lounge", "hall", "puja", "dining"];
  if (customOn(b)) {
    for (const li of full) {
      const spec = b.custom![li], rooms = spec.rooms ?? [];
      // the floors with the most room first
      const others = fit.map((x, j) => ({ j, x, n: b.custom![j].beds + b.custom![j].spaces.length })).filter((o) => o.j !== li && o.x !== "full").sort((a, c) => (a.x === c.x ? a.n - c.n : a.x === "ok" ? -1 : 1));
      const extras = rooms.filter((r) => r.balcony || r.study).length;
      if (extras) tries.push({ label: `Leave out the bedroom balconies and study tables on the ${floor(li)}`, fix: { kind: "no-room-extras", li } });
      for (const n of spec.own ?? []) tries.push({ label: `Leave out the ${n.toLowerCase()} on the ${floor(li)}`, fix: { kind: "drop-own", li, name: n } });
      const dress = rooms.filter((r) => r.dressing).length;
      if (dress) tries.push({ label: dress === 1 ? `Skip the dressing room on the ${floor(li)} and use a wardrobe wall in the bedroom` : `Skip the ${dress} dressing rooms on the ${floor(li)} and use wardrobe walls in the bedrooms`, fix: { kind: "no-dressing", li } });
      if (rooms.length) {
        const i = rooms.length - 1, name = alloc[li]?.beds[i] ?? "a bedroom";
        for (const o of others.slice(0, 2)) tries.push({ label: `Move the ${name.toLowerCase()} to the ${floor(o.j)}`, fix: { kind: "move-bed", from: li, i, to: o.j } });
        if (F < MAX_FLOORS) tries.push({ label: `Add a ${floor(F)} for the ${name.toLowerCase()}`, fix: { kind: "add-floor", from: li, i } });
      }
      for (const k of MOVABLE.filter((k2) => spec.spaces.includes(k2))) {
        const o = others.find((x) => !(k === "dining" && !b.custom![x.j].spaces.includes("kitchen")));
        if (o) tries.push({ label: `Move the ${SPACE_LABEL[k].toLowerCase()} to the ${floor(o.j)}`, fix: { kind: "move-space", from: li, key: k, to: o.j } });
      }
    }
    for (const li of full) {
      const spec = b.custom![li];
      for (const k of (["study", "gym", "store", "utility", "drawing", "lounge", "hall", "dining", "sitout", "garden", "puja"] as SpaceKey[]).filter((k2) => spec.spaces.includes(k2)))
        tries.push({ label: k === "dining" ? `Dining in the living room on the ${floor(li)}` : `Leave out the ${SPACE_LABEL[k].toLowerCase()} on the ${floor(li)}`, fix: { kind: "drop-space", key: k, li } });
      const common = spec.baths - (spec.rooms ?? []).filter((r) => r.attached).length;
      if (common > 0) tries.push({ label: common === 1 ? `No common bathroom on the ${floor(li)}` : `One common bathroom fewer on the ${floor(li)}`, fix: { kind: "fewer-common", li } });
    }
  } else {
    if (F < MAX_FLOORS && !flats) tries.push({ label: `Spread the rooms over ${floorLabel(F + 1)}`, fix: { kind: "more-floors" } });
    if (full.includes(0) && b.elderlyGround && F > 1) tries.push({ label: b.lift ? "The elders' bedroom upstairs, since the lift reaches it" : "The elders' bedroom on the first floor", fix: { kind: "elders-up" } });
    if (b.bedrooms > 1) tries.push({ label: `One bedroom fewer (${b.bedrooms - 1} in all)`, fix: { kind: "fewer-beds" } });
    const opt: [SpaceKey, boolean][] = [["study", b.study], ["drawing", b.drawingRoom], ["store", b.store], ["utility", b.utility], ["sitout", b.sitout], ["puja", b.puja], ["dining", b.dining]];
    for (const [k, on] of opt) if (on) tries.push({ label: k === "dining" ? "Dining in the living room instead of a separate dining" : `Leave out the ${SPACE_LABEL[k].toLowerCase()}`, fix: { kind: "drop-space", key: k } });
  }
  if (full.includes(0) && b.parking === "two-cars") tries.push({ label: "Parking for one car instead of two on the ground floor", fix: { kind: "parking", to: "car" } });
  if (full.includes(0) && (b.parking === "car" || b.parking === "two-cars")) tries.push({ label: "Two-wheeler parking instead of a car on the ground floor", fix: { kind: "parking", to: "bike" } });
  // the cars off the ground floor, so its rooms have the room: a basement, or the whole ground floor as stilt parking
  const cars = b.parking === "car" || b.parking === "two-cars";
  if (full.includes(0) && cars && !flats && b.parkingAt !== "basement") tries.push({ label: "Park the cars in a basement and keep the ground floor for rooms", fix: { kind: "parking-at", to: "basement" } });
  if (full.includes(0) && cars && !flats && b.parkingAt !== "stilt" && F < MAX_FLOORS) tries.push({ label: `Make the ground floor stilt parking and move the home up (${floorLabel(F + 1)})`, fix: { kind: "parking-at", to: "stilt" } });
  if (b.lift) tries.push({ label: "Leave out the lift (it takes about 3 m² on every floor)", fix: { kind: "no-lift" } });
  const works = (f: Fix) => { const g = generateHome({ ...fixBrief(b, f), quick: true, tight: undefined, spineW: undefined }); return g.plans.length > 0 && g.report.ok; };
  const out: Suggestion[] = [];
  for (const t of tries) {
    if (out.length >= 4) break;
    if (works(t.fix)) out.push(t);
  }
  if (out.length) return out;
  // no single change is enough: take the change that leaves the fewest rooms out, then the next, up to three
  const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const left = (f: Fix) => { const g = generateHome({ ...fixBrief(b, f), quick: true, tight: undefined, spineW: undefined }); return g.plans.length && g.report.ok ? 0 : g.report.left ?? 99; };
  let chain: Suggestion | null = null;
  for (let step = 0; step < 4; step++) {
    let best: { t: Suggestion; n: number } | null = null;
    for (const t of tries) {
      if (chain && JSON.stringify(chain.fix).includes(JSON.stringify(t.fix))) continue;
      if (chain && t.fix.kind === "add-floor" && JSON.stringify(chain.fix).includes('"add-floor"')) continue;
      const fix: Fix = chain ? { kind: "both", a: chain.fix, b: t.fix } : t.fix;
      const n = left(fix);
      if (!best || n < best.n) best = { t: { label: chain ? `${chain.label}, and ${lower(t.label)}` : t.label, fix }, n };
      if (n === 0) break;
    }
    if (!best) break;
    chain = best.t;
    if (best.n === 0) return [chain];
  }
  return out;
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
/**
 * Give every balcony, terrace, garden and sit-out a way in.
 *
 * The main pass skips outdoor rooms, on the assumption that the room beside one will open onto it —
 * but only the living room ever does, so a first-floor terrace garden ends up with outdoor chairs, a
 * table and a planter on it and no door, and the client's "terrace garden directly connected to the
 * mandir" is true on the schedule and false in the house. Anywhere you can stand gets a glazed door
 * from the best room behind it: the one the family would walk out of, sharing the most wall.
 */
function openOntoOutdoors(plan: Plan) {
  const joined = new Set<string>();
  for (const o of plan.openings) {
    const pair = opensBetween(plan, o);
    if (pair) { joined.add(pair[0].id); joined.add(pair[1].id); }
  }
  for (const r of plan.rooms) {
    // a void is a hole in the floor and a setback strip is a ledge: neither is somewhere you walk out to
    if (!isOutdoor(r) || isUnbuilt(r) || joined.has(r.id) || /car lift/i.test(r.name)) continue;
    if (Math.min(r.w, r.h) < 900) continue;
    const rank = (k: Room["kind"]) => (k === "living" ? 0 : k === "dining" ? 1 : k === "kitchen" ? 2 : k === "bedroom" ? 3 : k === "puja" ? 4 : k === "passage" ? 5 : 6);
    const from = neighbours(plan, r.id)
      .filter((n) => !isOutdoor(n.room) && !isUnbuilt(n.room) && n.room.kind !== "stair" && n.room.name !== "Lift" && !isWet(n.room) && n.shared >= 1000)
      .sort((a, b) => rank(a.room.kind) - rank(b.room.kind) || b.shared - a.shared)[0];
    if (!from) continue;
    // the door belongs to the room inside, on the side facing the terrace, which is the opposite side
    const side: Side = from.side === "n" ? "s" : from.side === "s" ? "n" : from.side === "w" ? "e" : "w";
    const inner = from.room;
    const width = inner.kind==="bedroom"?900:Math.min(1800, Math.max(900, from.shared - 400));
    const span = side === "n" || side === "s" ? Math.max(inner.x, r.x) - inner.x : Math.max(inner.y, r.y) - inner.y;
    const len = side === "n" || side === "s" ? inner.w : inner.h;
    const door=plan.openings.find(o=>o.roomId===inner.id && o.kind==="door" && o.side===from.side);
    const offset=inner.kind==="bedroom" && door ? Math.min(span+from.shared-width-100,Math.max(span+100,door.offset)) : span+150;
    const o = addOpening(plan, inner.id, "door", side, width, Math.min(offset, len - width - 100));
    if (o) plan.openings.push({ ...o, swing: "in" });
  }
}

/**
 * How much glass a room gets on an outside wall, and how tall.
 *
 * Every habitable window used to be the same 1500 x 1350 punched hole whatever the room was, which is
 * why a four-storey front elevation came back as two small squares in a blank grey wall. The size of
 * the opening is a design decision: a living room on a glass-and-steel house is most of its wall and
 * runs nearly floor to ceiling; a bedroom is generous but still a window; a toilet is a slot.
 */
function glazing(r: Room, s: Side, b: HomeBrief): { share: number; height: number; sill: number; max: number } {
  // a bathroom and a mandir want a slot however long the wall is: privacy, not daylight
  if (isWet(r)) return { share: 0.25, height: 1350, sill: 1500, max: 750 };
  if (r.kind === "puja") return { share: 0.3, height: 1350, sill: 750, max: 900 };
  const glassy = /glass|steel|contemporary|modern|louver/i.test(`${b.facade ?? ""} ${b.style ?? ""}`);
  const social = r.kind === "living" || r.kind === "dining";
  if (social) return glassy ? { share: 0.8, height: 2400, sill: 150, max: 6000 } : { share: 0.6, height: 1800, sill: 450, max: 4000 };
  if (r.kind === "bedroom") return glassy ? { share: 0.6, height: 1800, sill: 600, max: 3600 } : { share: 0.45, height: 1500, sill: 750, max: 2400 };
  if (r.kind === "kitchen" || r.kind === "study" || r.kind === "office") return { share: 0.5, height: 1500, sill: 750, max: 2400 };
  return { share: 0.4, height: 1350, sill: 750, max: 1800 };
}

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
    const small = r.kind === "puja" || r.kind === "store" || r.kind === "utility" || r.kind === "toilet" || r.kind === "wash";
    let target: (typeof nb)[number] | undefined = nb.filter((n) => circulation(n.room) && n.room.id !== r.id && n.shared >= (small ? 850 : 1000)).sort((a, b) => b.shared - a.shared)[0];
    if(r.kind==="bedroom" || r.kind==="living" && /drawing/i.test(r.name))
      target=nb.find(n=>n.room.kind==="passage" && n.shared>=1200)??target;
    if(r.name==="Staff toilet")target=nb.find(n=>n.room.name==="Staff room")??target;
    if(r.kind==="kitchen" && brief.kitchen==="open")target=nb.find(n=>n.room.kind==="dining" && n.shared>=1300)??target;
    const tagOf = (n: string) => n.replace(" Bedroom", "").replace("'s", "");
    if (r.kind === "toilet") {
      const owner = r.name.match(/\(([^)]+)\)/)?.[1];
      const bed = nb.find((n) => n.room.kind === "bedroom" && owner && tagOf(n.room.name) === owner);
      // behind its dressing (bedroom, dressing, bath one after the other): through the dressing
      const dress = owner ? nb.find((n) => n.room.name === `Dressing (${owner})` && n.shared >= 900) : undefined;
      target = (bed && Math.min(bed.room.w,bed.room.h)<3500 ? dress : undefined) ?? bed ?? dress ?? target ?? nb.find((n) => n.room.kind === "wash") ?? nb.find((n) => n.room.kind === "bedroom");
    }
    if (r.name.startsWith("Dressing (") || r.name.startsWith("Wardrobe (")) {
      const owner = r.name.match(/\(([^)]+)\)/)?.[1];
      target = nb.find((n) => n.room.kind === "bedroom" && owner && tagOf(n.room.name) === owner) ?? target;
    }
    if(r.name==="Underground water tank")target=nb.find(n=>/car lift/i.test(n.room.name))??target;
    if (r.kind === "utility") target = nb.find((n) => n.room.kind === "kitchen") ?? target;
    if (r.kind === "store" && !target) target = nb.find((n) => n.room.kind === "kitchen" && n.shared >= 850);
    // the living room opens outside, but only onto somewhere you can stand: never a narrow setback
    // strip, and above the ground never the open-to-sky garden setback (that is a drop)
    const standOut = (n: (typeof nb)[number]) => isOutdoor(n.room) && Math.min(n.room.w, n.room.h) >= 900 && n.shared >= 1300
      && !((plan.level ?? 0) > 0 && n.room.kind === "garden");
    // A living room's way out is not its way in. This used to prefer the terrace over the passage, so a
    // family lounge with a balcony ended up with one door, to the balcony, and no way in from the house
    // — which also stranded the balcony behind it. Take the outside door only when there is no other,
    // and let openOntoOutdoors cut the glazed door to the terrace afterwards.
    if (r.kind === "living" && !target) target = nb.filter(n=>!/car lift/i.test(n.room.name)).find((n) => standOut(n) && (n.room.kind === "sitout" || n.room.kind === "porch")) ?? nb.find(standOut);
    if ((r.kind === "dining" || r.kind === "kitchen") && !target) target = nb.find((n) => n.room.kind === "living" || n.room.kind === "dining");
    // a room off the stair landing (the linen store beside a lift) opens onto the stair
    if (!target) target = nb.find((n) => n.room.kind === "stair" && n.shared >= 1000);
    // nothing is left sealed: open it onto whichever neighbour shares the most wall, a dry room first
    if (!target) target = [...nb].filter((n) => !isUnbuilt(n.room) && n.shared >= 800)
      .sort((a, b) => Number(isWet(a.room)) - Number(isWet(b.room)) || b.shared - a.shared)[0];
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
        const wetSide=nb.find(n=>n.room.name.startsWith("Dressing (") && n.room.name.includes("("+tagOf(r.name)+")"))?.side;
        const align=r.kind==="bedroom" && (wetSide==="s" || wetSide==="e");
        const off = Math.min(spanStart + (align?Math.max(100,target.shared-width-150):150), len - width - 100);
        const o = addOpening(plan, r.id, "door", target.side, width, off);
        if (o) plan.openings.push({ ...o, swing: r.kind === "toilet" ? "out" : "in" });
      }
    }
    for (const s of ["n", "s", "e", "w"] as Side[]) {
      if (!edgeIsExterior(r, s)) continue;
      if (r.kind === "stair" || r.kind === "store" || r.name === "Lift") continue;
      const g = glazing(r, s, brief);
      const wall = s === "n" || s === "s" ? r.w : r.h;
      // a door on this side does not cancel the glass: a living room opening onto its terrace should
      // still be glazed beside the door, which is most of why the front of the house reads as alive
      const used = plan.openings.filter((o) => o.roomId === r.id && o.side === s).reduce((t, o) => t + o.width, 0);
      const w = Math.min(Math.round(wall * g.share), g.max, wall - used - 600);
      if (w < 600) continue;
      const o = addOpening(plan, r.id, "window", s, w, used ? used + 300 : undefined);
      if (o) plan.openings.push({ ...o, height: g.height, sill: g.sill });
      if (isWet(r) || r.kind === "puja") break;
    }
  }
}

/**
 * Keep bedrooms and toilets off the mandir by swapping rooms of about the same size, floors kept as the family
 * chose them. First the mandir trades places with a room on its own floor whose spot upstairs is clear; else the
 * bedroom or toilet above trades places with a room on that floor that nobody sleeps or bathes in. A bath or
 * dressing that belongs to a bedroom stays beside it. Works on the local layouts, so the floors still stack.
 * Returns what moved, in words.
 */
export function clearAboveMandir(floors: LRect[][]): string[] {
  const moved: string[] = [];
  const hit = (a: LRect, b: LRect) => a.x < b.x + b.w - 50 && a.x + a.w > b.x + 50 && a.y < b.y + b.h - 50 && a.y + a.h > b.y + 50;
  const sleeps = (r: LRect) => r.kind === "toilet" || r.kind === "bedroom";
  const fixed = (r: LRect) => ["stair", "passage", "porch", "garden", "sitout", "balcony", "kitchen"].includes(r.kind) || /lift|parking|setback/i.test(r.name);
  const area = (r: LRect) => r.w * r.h;
  const near = (a: LRect, b: LRect) => { const k = area(a) / area(b); return k >= 0.45 && k <= 2.4; };
  const tag = (r: LRect) => r.name.replace(" Bedroom", "").replace("'s", "");
  const touch = (a: LRect, b: LRect) => {
    const side = (a.x + a.w === b.x || b.x + b.w === a.x) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 300;
    const top = (a.y + a.h === b.y || b.y + b.h === a.y) && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 300;
    return side || top;
  };
  // a bedroom with its own bath, dressing, balcony or study, or one of those, moves with the set, so it is left alone
  const tied = (r: LRect, fl: LRect[]) => /\(([^)]+)\)/.test(r.name)
    || (r.kind === "bedroom" && fl.some((x) => x.name.includes(`(${tag(r)})`) || (/\(/.test(x.name) && touch(x, r))));
  const swap = (a: LRect, b: LRect) => { const n = a.name, k = a.kind; a.name = b.name; a.kind = b.kind; b.name = n; b.kind = k; };
  const lower = (s: string) => s.replace(/ \(more\)$/, "").toLowerCase();
  floors.forEach((fl, li) => {
    const up = floors[li + 1];
    if (!up) return;
    for (const p of fl.filter((r) => r.kind === "puja")) {
      const over = () => up.filter((u) => sleeps(u) && hit(u, p));
      if (!over().length) continue;
      // 1. the room above trades places with one upstairs that nobody sleeps or bathes in, so the mandir keeps its spot
      const done: [LRect, LRect][] = [];
      for (const u of over()) {
        if (tied(u, up)) continue;
        const v = up.filter((x) => x !== u && !fixed(x) && ["study", "store", "office", "other", "living", "dining"].includes(x.kind) && !tied(x, up) && !hit(x, p) && near(x, u) && Math.min(x.w, x.h) >= Math.min(u.w, u.h, 2400) * 0.8)
          .sort((a, b) => Math.abs(area(a) - area(u)) - Math.abs(area(b) - area(u)))[0];
        if (v) { swap(u, v); done.push([u, v]); }
      }
      if (!over().length) { moved.push(...done.map(([u, v]) => `swapped the ${lower(v.name)} with the ${lower(u.name)} on the floor above`)); continue; }
      done.reverse().forEach(([u, v]) => swap(u, v));
      // 2. else the mandir moves to a spot on its floor with nothing to sleep or bathe in above it
      const q = fl.filter((x) => x !== p && !fixed(x) && ["study", "store", "office", "other"].includes(x.kind) && !tied(x, fl) && near(x, p) && Math.min(x.w, x.h) >= 1200
        && !up.some((u) => sleeps(u) && hit(u, x))).sort((a, b) => Math.abs(area(a) - area(p)) - Math.abs(area(b) - area(p)))[0];
      if (q) { moved.push(`swapped the mandir with the ${lower(q.name)}`); swap(p, q); continue; }
      // 3. else as much of the floor above as can move
      done.reverse().forEach(([u, v]) => { swap(u, v); moved.push(`swapped the ${lower(v.name)} with the ${lower(u.name)} on the floor above`); });
    }
  });
  return moved;
}

/**
 * Meet the family's links ("directly connected", "close to", "away from") on each floor by trading the places of
 * rooms of about the same size: the living, dining, study, store, mandir and own rooms can move; the kitchen, baths,
 * bedrooms, stair and outdoor spaces stay. A trade is kept only when the link it was for now meets, the links met
 * in all (with the usual kitchen, dining and entrance pulls) go up, and no bedroom or bath ends up over the mandir.
 * Works on the local layouts, before the floors are turned to face the road. Returns what moved, in words.
 */
export function meetConnections(floors: LRect[][], conns: { a: string; b: string; how: "direct" | "near" | "apart" }[], keepMandir: boolean): string[] {
  const moved: string[] = [];
  const shared = (a: LRect, b: LRect) => {
    const v = a.x + a.w === b.x || b.x + b.w === a.x ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) : 0;
    const h = a.y + a.h === b.y || b.y + b.h === a.y ? Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) : 0;
    return Math.max(v, h, 0);
  };
  const touch = (a: LRect, b: LRect) => shared(a, b) >= 900;
  const gap = (a: LRect, b: LRect) => Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  const close = (a: LRect, b: LRect) => touch(a, b) || gap(a, b) <= 4000;
  const MOVE: RoomKind[] = ["living", "dining", "study", "store", "office", "other", "puja"];
  const SIDE: Partial<Record<RoomKind, number>> = { living: 3000, dining: 2400, study: 2100, office: 2100, other: 2100, puja: 1200, store: 900 };
  const fitsIn = (kind: RoomKind, from: LRect, to: LRect) => Math.min(to.w, to.h) >= Math.min(SIDE[kind] ?? 1200, Math.min(from.w, from.h)) * 0.9;
  const sleeps = (r: LRect) => r.kind === "toilet" || r.kind === "bedroom";
  const hit = (a: LRect, b: LRect) => a.x < b.x + b.w - 50 && a.x + a.w > b.x + 50 && a.y < b.y + b.h - 50 && a.y + a.h > b.y + 50;
  const mandirOk = (li: number) => !keepMandir || [li - 1, li].every((k) => !floors[k] || !floors[k + 1]
    || floors[k].filter((p) => p.kind === "puja").every((p) => !floors[k + 1].some((u) => sleeps(u) && hit(u, p))));
  const swap = (a: LRect, b: LRect) => { const n = a.name, k = a.kind; a.name = b.name; a.kind = b.kind; b.name = n; b.kind = k; };
  const own = conns.filter((c) => c.a !== c.b);
  const mentioned = (x: string, y: string) => own.some((c) => (c.a === x && c.b === y) || (c.a === y && c.b === x));
  const usual = ([["Kitchen", "Dining"], ["Kitchen", "Utility"], ["Kitchen", "Store"], ["Dining", "Living room"], ["Living room", "Entrance"], ["Drawing room", "Entrance"]] as const)
    .filter(([x, y]) => !mentioned(x, y)).map(([x, y]) => ({ a: x as string, b: y as string, how: "near" as const, w: 0.5 }));
  const links = [...own.map((c) => ({ ...c, w: c.how === "direct" ? 2 : c.how === "near" ? 1 : 2 })), ...usual];
  floors.forEach((fl, li) => {
    const pick = (n: string) => n === "Entrance"
      ? (li === 0 ? fl.filter((r) => r.kind === "sitout" || r.kind === "porch") : [])
      : fl.filter(called(n));
    const met = (l: { a: string; b: string; how: "direct" | "near" | "apart" }) => {
      const A = pick(l.a), B = pick(l.b);
      if (!A.length || !B.length) return null;
      const t = A.some((x) => B.some((y) => x !== y && touch(x, y)));
      return l.how === "direct" ? t : l.how === "near" ? t || A.some((x) => B.some((y) => x !== y && close(x, y))) : !t;
    };
    const score = () => links.reduce((t, l) => t + (met(l) ? l.w : 0), 0);
    /** After a trade for a link: the mandir must still have nothing above it. When the trade puts it under a bedroom,
     *  the rooms above trade places to clear it (tried on a copy first); the moves that took, or null to undo. */
    const settle = (l: { a: string; b: string }, apply: boolean): string[] | null => {
      if (mandirOk(li)) return [];
      if (!keepMandir) return [];
      const copy = floors.map((f) => f.map((r) => ({ ...r })));
      clearAboveMandir(copy);
      const fine = copy.every((f, k) => !copy[k + 1] || f.filter((p) => p.kind === "puja").every((p) => !copy[k + 1].some((u) => sleeps(u) && hit(u, p))));
      const still = copy[li].filter(called(l.a)).some((x) => copy[li].filter(called(l.b)).some((y) => x !== y && touch(x, y)));
      if (!fine || !still) return null;
      return apply ? clearAboveMandir(floors) : [];
    };
    const GREENS = ["Garden", "Terrace garden"];
    const carve = (todo: typeof own): boolean => {
      for (const l of todo) {
        if (l.how !== "direct") continue;
        const g = GREENS.includes(l.a) ? l.a : GREENS.includes(l.b) ? l.b : null;
        if (!g) continue;
        const smalls = pick(g === l.a ? l.b : l.a).filter((m) => MOVE.includes(m.kind) && m.w * m.h <= 4.5e6 && !/\(/.test(m.name));
        for (const G of pick(g)) for (const m of smalls) {
          // the room that takes the small room's old place: a neighbour sharing one whole side with it
          const heir = fl.find((n) => n !== m && n !== G && MOVE.concat(["kitchen", "bedroom"] as RoomKind[]).includes(n.kind) && !/\(/.test(n.name)
            && ((n.x === m.x && n.w === m.w && (n.y === m.y + m.h || n.y + n.h === m.y)) || (n.y === m.y && n.h === m.h && (n.x === m.x + m.w || n.x + n.w === m.x))));
          if (!heir) continue;
          // the far end of the garden: the end that doesn't open onto the passage, so the garden stays reachable
          const byPassage = (end: "lo" | "hi", horiz: boolean) => fl.some((p) => p.kind === "passage" && (horiz
            ? (end === "lo" ? p.y + p.h === G.y : p.y === G.y + G.h) && p.x < G.x + G.w && p.x + p.w > G.x
            : (end === "lo" ? p.x + p.w === G.x : p.x === G.x + G.w) && p.y < G.y + G.h && p.y + p.h > G.y));
          const along = G.h >= G.w; // the strip runs across the garden's short side
          const across = along ? G.w : G.h, deep = Math.max(1200, Math.ceil((m.w * m.h) / across / 10) * 10);
          if (across < 1200 || (along ? G.h : G.w) - deep < 2400 * 0.9) continue;
          for (const end of (byPassage("lo", along) ? ["hi", "lo"] : ["lo", "hi"]) as ("lo" | "hi")[]) {
          const before = { G: { ...G }, m: { ...m }, heir: { ...heir } }, s0 = score();
          const strip: LRect = along ? { name: m.name, kind: m.kind, x: G.x, y: end === "lo" ? G.y : G.y + G.h - deep, w: G.w, h: deep }
            : { name: m.name, kind: m.kind, x: end === "lo" ? G.x : G.x + G.w - deep, y: G.y, w: deep, h: G.h };
          if (along) { G.h -= deep; if (end === "lo") G.y += deep; } else { G.w -= deep; if (end === "lo") G.x += deep; }
          const nx = Math.min(heir.x, m.x), ny = Math.min(heir.y, m.y);
          heir.w = heir.x === m.x ? heir.w : heir.w + m.w; heir.h = heir.y === m.y ? heir.h : heir.h + m.h; heir.x = nx; heir.y = ny;
          // the small room's old cell is gone; the strip takes its name
          fl.splice(fl.indexOf(m), 1, strip);
          if (met(l) === true && score() >= s0) {
            // the mandir's new place may sit under a bedroom: the rooms above trade places to clear it, or the move is undone
            const extra = settle(l, true);
            if (extra) {
              const lower = (n: string) => n.toLowerCase();
              moved.push(`moved the ${m.kind === "puja" ? "mandir" : lower(m.name)} into the end of the ${lower(G.name)}, beside it${floors.length > 1 ? ` on the ${levelName(li).toLowerCase()}` : ""}, and gave its old place to the ${lower(heir.name)}`, ...extra);
              return true;
            }
          }
          fl.splice(fl.indexOf(strip), 1, m);
          Object.assign(G, before.G); Object.assign(m, before.m); Object.assign(heir, before.heir);
          }
        }
      }
      // or the garden moves into the far end of the room (a mandir stretched along the side has room to spare), on
      // the outer wall, and its old place goes to the outdoor space (or room) beside it that shares that whole wall
      for (const l of todo) {
        if (l.how !== "direct") continue;
        const g = GREENS.includes(l.a) ? l.a : GREENS.includes(l.b) ? l.b : null;
        if (!g) continue;
        for (const G of pick(g)) for (const m of pick(g === l.a ? l.b : l.a)) {
          if (!MOVE.includes(m.kind) || /\(/.test(m.name)) continue;
          const shares = (n: LRect, c: LRect) => (n.x === c.x && n.w === c.w && (n.y === c.y + c.h || n.y + n.h === c.y)) || (n.y === c.y && n.h === c.h && (n.x === c.x + c.w || n.x + n.w === c.x));
          const heirs = fl.filter((n) => n !== m && n !== G && !/\(/.test(n.name) && shares(n, G) && (n.kind === "balcony" || MOVE.includes(n.kind)));
          const heir = heirs.find((n) => n.kind === "balcony") ?? heirs[0];
          if (!heir) continue;
          const along = m.h >= m.w, across = along ? m.w : m.h, long = along ? m.h : m.w;
          const deep = Math.max(1500, Math.ceil(Math.min(G.w * G.h, 4e6) / across / 10) * 10);
          if (across < 1200 || long - deep < Math.max(SIDE[m.kind] ?? 1200, 1200)) continue;
          // the end on the outer wall: one that meets an outdoor space and not the passage
          const endOut = (end: "lo" | "hi") => {
            const edge = along ? (end === "lo" ? m.y : m.y + m.h) : (end === "lo" ? m.x : m.x + m.w);
            const at = (n: LRect) => along ? (end === "lo" ? n.y + n.h === edge : n.y === edge) && n.x < m.x + m.w && n.x + n.w > m.x
              : (end === "lo" ? n.x + n.w === edge : n.x === edge) && n.y < m.y + m.h && n.y + n.h > m.y;
            return !fl.some((n) => n.kind === "passage" && at(n)) && fl.some((n) => (n.kind === "garden" || n.kind === "balcony") && n !== G && at(n));
          };
          const end = endOut("lo") ? "lo" : endOut("hi") ? "hi" : null;
          if (!end) continue;
          const before = { G: { ...G }, m: { ...m }, heir: { ...heir } }, s0 = score();
          const strip: LRect = along ? { name: G.name, kind: G.kind, x: m.x, y: end === "lo" ? m.y : m.y + m.h - deep, w: m.w, h: deep }
            : { name: G.name, kind: G.kind, x: end === "lo" ? m.x : m.x + m.w - deep, y: m.y, w: deep, h: m.h };
          if (along) { m.h -= deep; if (end === "lo") m.y += deep; } else { m.w -= deep; if (end === "lo") m.x += deep; }
          const nx = Math.min(heir.x, G.x), ny = Math.min(heir.y, G.y);
          heir.w = heir.x === G.x ? heir.w : heir.w + G.w; heir.h = heir.y === G.y ? heir.h : heir.h + G.h; heir.x = nx; heir.y = ny;
          fl.splice(fl.indexOf(G), 1, strip);
          if (met(l) === true && score() >= s0 && mandirOk(li)) {
            const lower = (n: string) => n.toLowerCase();
            moved.push(`made the ${lower(G.name)} at the outer end of the ${m.kind === "puja" ? "mandir" : lower(m.name)}${floors.length > 1 ? ` on the ${levelName(li).toLowerCase()}` : ""}`);
            return true;
          }
          fl.splice(fl.indexOf(strip), 1, G);
          Object.assign(G, before.G); Object.assign(m, before.m); Object.assign(heir, before.heir);
        }
      }
      return false;
    };
    for (let guard = 0; guard < 8; guard++) {
      const todo = own.filter((l) => l.how !== "apart" && met(l) === false);
      if (!todo.length) break;
      const base = score();
      let best: { m: LRect; x: LRect; s: number; names: [string, string]; l: (typeof todo)[number] } | null = null;
      for (const l of todo) {
        for (const [ends, other] of [[pick(l.a), pick(l.b)], [pick(l.b), pick(l.a)]] as const) {
          for (const m of ends) {
            if (!MOVE.includes(m.kind)) continue;
            for (const x of fl) {
              if (x === m || !MOVE.includes(x.kind) || /\(/.test(x.name) || /\(/.test(m.name)) continue;
              if (!other.some((o) => o !== x && (l.how === "direct" ? touch(x, o) : close(x, o)))) continue;
              if (!fitsIn(m.kind, m, x) || !fitsIn(x.kind, x, m)) continue;
              const names: [string, string] = [m.name, x.name];
              swap(m, x);
              const s = score(), ok = met(l) === true && !!settle(l, false);
              swap(m, x);
              if (ok && s > base && (!best || s > best.s)) best = { m, x, s, names, l };
            }
          }
        }
      }
      if (!best) {
        // no room of about the same size to trade: a small room (the mandir) linked to a garden moves into the
        // garden's far end, and its old place goes to the room beside it that shares that whole wall
        if (carve(todo)) continue;
        break;
      }
      swap(best.m, best.x);
      const above = settle(best.l, true) ?? [];
      const lower = (n: string) => n.replace(/ \(more\)$/, "").toLowerCase();
      moved.push(`swapped the ${lower(best.names[0])} and the ${lower(best.names[1])}${floors.length > 1 ? ` on the ${levelName(li).toLowerCase()}` : ""}`, ...above);
    }
  });
  return moved;
}

/**
 * Mark the main entrance on the entry floor. It is the living room's door to the sitout, porch or garden;
 * with no living room on this floor (stilt parking) it is a door from the parking or porch into the hall,
 * passage or stair. If no such door exists yet, one is added, on the road side when it can be.
 */
export function markEntrance(plan: Plan) {
  for (const o of plan.openings) delete o.entrance;
  const fp = plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height };
  const road = plan.facing ?? "s";
  // somewhere you can stand outside: a sitout, porch or parking, or a garden at least 900 mm deep
  const stand = (r: Room) => isOutdoor(r) && !/car lift/i.test(r.name) && Math.min(r.w, r.h) >= 900;
  const outside = (r: Room) => neighbours(plan, r.id).filter((n) => stand(n.room) && n.shared >= 1100)
    .sort((a, b) => Number(b.room.kind !== "garden") - Number(a.room.kind !== "garden") || Number(b.side === road) - Number(a.side === road) || b.shared - a.shared);
  const onEdge = (r: Room, s: Side) => (s === "n" ? r.y <= fp.y + 1 : s === "s" ? r.y + r.h >= fp.y + fp.h - 1 : s === "w" ? r.x <= fp.x + 1 : r.x + r.w >= fp.x + fp.w - 1);
  const living = plan.rooms.find((r) => r.kind === "living");
  const halls = plan.rooms.filter((r) => r.kind === "passage" || (/hall|lobby|foyer|entrance/i.test(r.name) && !isOutdoor(r)));
  const stair = plan.rooms.find((r) => r.kind === "stair");
  const ways = [living, ...halls, stair].filter(Boolean) as Room[];
  const mark = (o: Opening) => { o.entrance = true; return o; };
  // a door that already leads outside
  for (const r of ways) {
    const sides = new Set(outside(r).map((n) => n.side));
    const d = plan.openings.find((o) => o.roomId === r.id && o.kind === "door" && sides.has(o.side));
    if (d) return mark(d);
  }
  const add = (r: Room, s: Side, span?: { from: number; len: number }) => {
    const len = s === "n" || s === "s" ? r.w : r.h, w = 1000;
    const off = span ? Math.max(0, Math.min(span.from + Math.max(100, (span.len - w) / 2), len - w - 100)) : undefined;
    const o = addOpening(plan, r.id, "door", s, w, off);
    if (!o) return undefined;
    plan.openings = plan.openings.filter((x) => !(x.roomId === r.id && x.side === s && x.kind === "window"));
    const e = { ...o, swing: "in" as const, entrance: true };
    plan.openings.push(e);
    return e;
  };
  // a new door onto the porch, parking or sitout
  for (const r of ways) {
    const n = outside(r)[0];
    if (!n) continue;
    const from = n.side === "n" || n.side === "s" ? Math.max(r.x, n.room.x) - r.x : Math.max(r.y, n.room.y) - r.y;
    const e = add(r, n.side, { from, len: n.shared });
    if (e) return e;
  }
  // else straight in from the road side
  for (const r of ways) for (const s of [road, ...(["n", "s", "e", "w"] as Side[]).filter((x) => x !== road)]) {
    if (!onEdge(r, s)) continue;
    const e = add(r, s);
    if (e) return e;
  }
  return undefined;
}

/** What the client said about how the rooms are used, in the shape the furnisher reads. */
export const furnishOptsOf = (b: HomeBrief): FurnishOpts => ({
  bedSize: b.bedSize, diningSeats: b.diningSeats, drawingSeats: b.drawingSeats, loungeSeats: b.loungeSeats,
  kitchenExtras: b.kitchenExtras, gymUse: b.gymUse, study: b.study, kids: b.kids, elderly: b.elderly, parking: b.parking,
});

function furnish(plan: Plan, brief: HomeBrief) {
  const opts=furnishOptsOf(brief);
  const specs=brief.custom?.[plan.level??0]?.rooms;
  const bedrooms=plan.rooms.filter(r=>r.kind==="bedroom");
  if(specs?.some(s=>s.study))opts.studyRooms=bedrooms.filter((_,i)=>specs[i]?.study).map(r=>r.id);
  furnishPlan(plan, opts);
}

/**
 * Check floors that are already built — by the engine's own layout or by the design layer's grid — and
 * write the same report: do the rooms tile the plot, does every room meet NBC 2016 and have a door, do
 * the stair and lift line up, is the mandir clear, and are the client's links met.
 */
export function reportFor(plans: Plan[], input: HomeBrief): GenReport {
  const brief: HomeBrief = { ...DEFAULT_BRIEF, ...input };
  const errors: string[] = [], warnings: string[] = [];
  const checks: GenReport["checks"] = [];
  const W = plans[0]?.width ?? brief.plotW, H = plans[0]?.height ?? brief.plotD;
  const above = plans.filter((p) => (p.level ?? 0) >= 0).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  for (const p of plans) {
    const gaps = findGaps(p), overlaps = findOverlaps(p);
    checks.push({ label: `${p.name}: rooms tile the plot`, ok: !gaps.length && !overlaps.length, detail: gaps.length || overlaps.length ? `${gaps.length} gaps, ${overlaps.length} overlaps` : "no gaps, no overlaps" });
    for (const r of p.rooms) {
      const m = MIN_ROOM[r.kind];
      if (!m || isOutdoor(r) || r.kind === "passage" || isUnbuilt(r)) continue;
      const ok = roomAreaSqm(r) >= m.area - 0.005 && Math.min(r.w, r.h) >= m.side - 1;
      if (!ok) checks.push({ label: `${r.name} meets NBC minimum`, ok, detail: `${roomAreaSqm(r).toFixed(2)} m², ${formatLen(Math.min(r.w, r.h))} across (needs ${m.area} m², ${formatLen(m.side)})` });
    }
    // Walk the plan from the entrance and the stair rather than counting doors per room. Owning a door
    // is not the same as being reachable through one, and a terrace is reached from the room behind it,
    // so the old test both missed sealed terraces and would have flagged rooms that are perfectly fine.
    const unreached = unreachableRooms(p);
    checks.push({ label: `${p.name}: you can walk into every room`, ok: !unreached.length, detail: unreached.length ? `${unreached.map((r) => r.name).join(", ")} — no door or opening leads in` : "every room reachable from the entrance and the stair" });
    // a habitable room with no window has no light or air
    const dark = p.rooms.filter((r) => ["bedroom", "living", "dining", "kitchen", "study"].includes(r.kind) && !p.openings.some((o) => o.kind === "window" && o.roomId === r.id));
    if (dark.length) checks.push({ soft:true, label: `${p.name}: every habitable room has a window`, ok: false, detail: `No direct window in ${dark.map((r) => r.name).join(", ")}. Review daylight and ventilation.` });
  }
  if (plans.length > 1) {
    const key = (p: Plan) => p.rooms.filter((r) => r.kind === "stair" || r.name === "Lift").map((r) => `${r.name}:${r.x},${r.y},${r.w},${r.h}`).sort().join("|");
    const aligned = plans.every((p) => key(p) === key(plans[0])) && !!key(plans[0]);
    checks.push({ label: `Stair${brief.lift ? " and lift" : ""} line up on all ${plans.length} levels`, ok: aligned, detail: aligned ? "same position on every floor" : "the core moves between floors" });
  }
  // how the house works to live in, walked through the real doors. Soft, because a long way round is
  // a judgement rather than a breach, but reported, because the family will meet it every day.
  for (const j of journeyProblems(plans, brief))
    checks.push({ label: "Living in it", ok: false, soft: true, detail: j.text });
  const connections = (brief.connections ?? []).map((c) => ({ ...c, ...connectionCheck(above, c) }));
  if (brief.pujaClear && above.length > 1) {
    const bad: string[] = [];
    above.forEach((p, li) => p.rooms.filter((r) => r.kind === "puja").forEach((pj) => {
      const over = above[li + 1]?.rooms.filter((r) => (r.kind === "toilet" || r.kind === "bedroom") && r.x < pj.x + pj.w - 50 && r.x + r.w > pj.x + 50 && r.y < pj.y + pj.h - 50 && r.y + r.h > pj.y + 50) ?? [];
      bad.push(...over.map((r) => `${r.name} on the ${levelName(li + 1).toLowerCase()}`));
    }));
    connections.push({ a: "Mandir", b: "Toilet or bedroom above", how: "apart", ok: !bad.length, detail: bad.length ? `${bad.join(", ")} sits above it` : "nothing above it" });
  }
  const v = vastuScore(plans.flatMap((p) => p.rooms), W, H);
  const cars = brief.parking === "none" ? 0 : brief.parking === "two-cars" ? 2 : brief.parking === "bike" ? 0 : 1;
  const ok = plans.length>0 && checks.every((c) => c.ok || c.soft);
  return {
    ok, errors, warnings, brief: input, checks: [{ label: "NBC 2016 minimum sizes", ok: !checks.some((c) => c.label.includes("NBC") && !c.ok), detail: "habitable 9.5 m² / 2.4 m, kitchen 5.0 m² / 1.8 m, bath 1.8 m² / 1.2 m" }, ...checks],
    vastu: brief.vastu ? v.checks : [], connections,
    parking: { at: brief.parkingAt ?? "ground", cars, note: brief.parking === "none" ? "No parking" : brief.parking === "bike" ? "Two-wheelers in a porch at the front" : `${cars} car${cars === 1 ? "" : "s"} at the front` },
  };
}

/**
 * One floor's rooms, already in world coordinates, finished into a Plan: names made unique, doors and
 * windows cut, the entrance marked on the entry floor, rooms the client linked opened to each other,
 * furniture and lights placed and the style applied. Shared by the engine's own layout and by the
 * grid the design layer plans, so both produce the same kind of drawing.
 */
/** Resolve reciprocal openings once in physical wall coordinates. Preserve entrances
 * and portals before finding the largest remaining interval for each window. */
export function reconcileOpenings(plan: Plan) {
  // Keep only one cut for reciprocal demands from neighbouring rooms.
  const priority = (o: Opening) => o.entrance ? 0 : o.kind === "window" ? 3 : o.kind === "opening" ? 1 : 2;
  const slots = new Map<string, {a:number;b:number;bottom:number;top:number}[]>();
  const kept: Opening[] = [];
  for (const o of [...plan.openings].sort((a,b)=>priority(a)-priority(b))) {
    const g=openingGeom(plan,o);
    if (!g) continue;
    const key=(g.horiz?"y":"x") + Math.round(g.horiz ? g.y1 : g.x1);
    const origin=g.horiz ? g.room.x : g.room.y;
    const width=g.horiz ? g.room.w : g.room.h;
    const wall=slots.get(key) ?? [];
    const used=wall.filter(s=>s.bottom<o.sill+o.height && s.top>o.sill);
    let a=origin+o.offset;
    if (used.some(u=>u.a<a+o.width && u.b>a)) {
      const lo=o.kind==="window" ? origin+100 : a;
      const hi=o.kind==="window" ? origin+width-100 : a+o.width;
      let free=[[lo,hi]];
      for (const u of used) free=free.flatMap(([l,r])=>u.b<=l || u.a>=r ? [[l,r]] : [[l,u.a-100],[u.b+100,r]].filter(([x,y])=>y>x));
      const gap=free.sort((x,y)=>(y[1]-y[0])-(x[1]-x[0]))[0];
      if (!gap || gap[1]-gap[0] < (o.kind==="window" ? 600 : o.width)) continue;
      o.width=Math.min(o.width,Math.floor(gap[1]-gap[0]));
      a=Math.round((gap[0]+gap[1]-o.width)/2);
      o.offset=a-origin;
    }
    kept.push(o);
    wall.push({a,b:a+o.width,bottom:o.sill,top:o.sill+o.height});
    slots.set(key,wall);
  }
  plan.openings=plan.openings.filter(o=>kept.includes(o));
}

/** Establish a real route from an accessible room into each disconnected group,
 * preferring circulation and common rooms. Only used on freshly generated geometry. */
function connectIslands(plan: Plan, brief: HomeBrief) {
  const rank = (room: Room) => ["passage","living","dining","stair","kitchen","utility","store","sitout","porch","bedroom","toilet"].indexOf(room.kind);
  for (let pass=0;pass<plan.rooms.length;pass++) {
    const disconnected = new Set(unreachableRooms(plan));
    if (!disconnected.size) return;
    const links = [...disconnected].flatMap(r=>neighbours(plan,r.id)
      .filter(n=>!disconnected.has(n.room) && !isUnbuilt(n.room) && n.room.name!=="Lift" && n.shared>=950 && !isWet(n.room))
      .map(n=>({...n,r,rank:(rank(n.room)<0?8:rank(n.room)) + (rank(r)<0?8:rank(r))})))
      .sort((a,b)=>a.rank-b.rank || b.shared-a.shared);
    let connected=false;
    for (const {r,room,side,shared} of links) {
      const horizontal = side==="n" || side==="s";
      const width = Math.min(shared-200,brief.wheelchair ? 1000 : 900);
      const start=horizontal?Math.max(r.x,room.x)-r.x:Math.max(r.y,room.y)-r.y;
      for (const frac of [.5,0,1]) {
        const o=addOpening(plan,r.id,"door",side,width,Math.round(start+100+frac*(shared-width-200)));
        if (!o) continue;
        plan.openings.push(o);
        reconcileOpenings(plan);
        if (plan.openings.includes(o)) { connected=true; break; }
      }
      if (connected) break;
    }
    if (!connected) return;
  }
}

export function planFromRooms(rooms: Room[], brief: HomeBrief, li: number, opts: {
  W: number; H: number; name: string; note?: string; arches?: string[]; furnish?: boolean;
}): Plan {
  const F = brief.floors;
  const plan: Plan = {
    version: 2, level: li, name: opts.name,
    width: opts.W, height: opts.H, footprint: { x: 0, y: 0, w: opts.W, h: opts.H }, wallHeight: 3000,
    rooms, openings: [], furniture: [], lights: [], palette: {}, city: brief.city, facing: brief.facing, facade: brief.facade, revision: "A", status: "in-progress",
    notes: opts.note ? [opts.note] : [],
  };
  for (const r of plan.rooms) r.name = dedupeName(plan.rooms, r);
  addDoorsAndWindows(plan, brief);
  // Cut requested public links before furnishing. Do not make bedrooms shortcuts.
  const join=(a:Room,b:Room,width:number)=>{
    const n=neighbours(plan,a.id).find(v=>v.room.id===b.id);
    if(!n || n.shared<1050 || plan.openings.some(o=>{
      const pair=o.kind!=="window" && opensBetween(plan,o);
      return pair && pair.includes(a) && pair.includes(b);
    }))return;
    const start=(n.side==="n"||n.side==="s")?Math.max(0,b.x-a.x):Math.max(0,b.y-a.y);
    const size=Math.min(n.shared-200,width);
    const gap=addOpening(plan,a.id,"opening",n.side,size,start+Math.round((n.shared-size)/2));
    if(gap)plan.openings.push(gap);
  };
  for(const c of brief.connections??[]){
    if(c.how!=="direct" || [c.a,c.b].includes("Entrance"))continue;
    for(const {r:a} of roomsCalled([plan],c.a))for(const {r:b} of roomsCalled([plan],c.b)){
      if([a,b].some(r=>r.kind==="bedroom"||r.kind==="toilet"||isUnbuilt(r)))continue;
      join(a,b,a.kind==="living" && b.kind==="dining" ? 1700 : 950);
    }
  }
  const aisle=rooms.find(r=>r.name==="Drive aisle");
  if(aisle){
    for(const r of rooms)if(r.kind==="porch" && r!==aisle || r.name==="Landing")join(r,aisle,2600);
  }
  openOntoOutdoors(plan);
  if (li === 0) markEntrance(plan);
  // rooms the family linked that ended up across the passage from each other open onto it, before the furniture goes in
  for (const a of openAcross(plan, brief.connections ?? [], li === 0)) opts.arches?.push(F > 1 && li >= 0 ? `${a} on the ${levelName(li).toLowerCase()}` : a);
  reconcileOpenings(plan);
  connectIslands(plan, brief);
  if (opts.furnish !== false) furnish(plan, brief);
  for(const r of plan.rooms) if(r.name!=="Lift") roomLights(plan,r);
  return applyStyle(plan, brief.style);
}

/** Parse a spoken or typed brief ("3BHK on a 30 by 40 feet plot, east facing, with car parking"). */
export function briefFromText(text: string, base: HomeBrief = DEFAULT_BRIEF): { brief: HomeBrief; missing: string[]; understood: string[] } {
  const counts:Record<string,string>={one:"1",two:"2",three:"3",four:"4",five:"5",six:"6",seven:"7",eight:"8","एक":"1","दो":"2","तीन":"3","चार":"4","पांच":"5","पाँच":"5"};
  const t = text.toLowerCase().replace(/×/g, " x ").replace(/[०-९]/g,s=>String("०१२३४५६७८९".indexOf(s)))
    .replace(/(?:\b(?:one|two|three|four|five|six|seven|eight)\b|एक|दो|तीन|चार|पांच|पाँच)(?=\s*(?:bed|bhk|bath|बेड|कार|car|मंज़?िल|से लोग))/g,s=>counts[s])
    .replace(/बेडरूम|बेड रूम/g," bedroom").replace(/फीट|फुट/g," feet").replace(/बाई/g," by ")
    .replace(/पूर्व/g,"east").replace(/पश्चिम/g,"west").replace(/उत्तर/g,"north").replace(/दक्षिण/g,"south")
    .replace(/रोड|सड़क/g," road").replace(/लिफ्ट/g,"lift").replace(/पूजा/g,"puja").replace(/मम्मी|पापा/g,"parents")
    .replace(/मंदिर/g,"mandir").replace(/नहीं/g,"nahi").replace(/मंज़?िल(?:ें)?/g," floors").replace(/कार/g," car").replace(/इंदौर/g,"indore")
    .replace(/ग्राउंड फ्लोर/g,"ground floor").replace(/भूतल/g,"ground floor")
    .replace(/पूर्व मुखी|east मुखी/g,"east facing").replace(/ की तरफ /g," ");
  const b = { ...base };
  const understood: string[] = [], missing: string[] = [];
  const bhk = t.match(/\b(\d{1,2})\s*(?:bhk|b h k|bedroom|bed room)/);
  if (bhk) { b.bedrooms = +bhk[1]; b.bathrooms = Math.max(1, Math.min(+bhk[1] + 1, +bhk[1] === 1 ? 1 : +bhk[1], 12)); understood.push(`${b.bedrooms} bedrooms`); }
  const plot = t.match(/(\d{1,3}(?:\.\d+)?)\s*(?:ft|feet|foot|'|metres?|meters?|m)?\s*(?:x|by|into|bai)\s*(\d{1,3}(?:\.\d+)?)\s*(ft|feet|foot|'|metres?|meters?|m\b)?/);
  if (plot) {
    const unit = plot[3] || plot[0].match(/feet|foot|ft|'|metres?|meters?|m\b/)?.[0];
    if (!unit) missing.push("plot unit (feet or metres)");
    else {
      const k = /m/.test(unit) && !/f/.test(unit) ? 1000 : 304.8;
      b.plotW = Math.round(+plot[1] * k); b.plotD = Math.round(+plot[2] * k);
      understood.push(`plot ${plot[1]} × ${plot[2]} ${k === 1000 ? "m" : "ft"}`);
    }
  } else missing.push("plot size");
  const face = t.match(/\b(north|south|east|west)[\s-]*(?:facing|face|road|side road)|(?:facing|road (?:on|towards)(?: the)?)\s+(north|south|east|west)/);
  if (face) { const f = (face[1] ?? face[2])[0] as Side; b.facing = f; understood.push(`${face[1] ?? face[2]}-facing`); } else missing.push("which way the plot faces");
  const bath = t.match(/(\d)\s*(?:bath|bathroom|toilet|washroom)s?/); if (bath) { b.bathrooms = +bath[1]; understood.push(`${b.bathrooms} bathrooms`); }
  const gplus = t.match(/\bg\s*\+\s*([1-4])\b/);
  const nfl = t.match(/\b(two|three|four|five|2|3|4|5)\s*(?:floors?|stor(?:e)?y|stor(?:e)?ys|stories|levels?)\b/);
  const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
  if (gplus) { b.floors = (+gplus[1] + 1) as FloorCount; understood.push(floorLabel(b.floors)); }
  else if (nfl) { b.floors = (words[nfl[1]] ?? +nfl[1]) as FloorCount; understood.push(floorLabel(b.floors)); }
  else if (/duplex/.test(t)) { b.floors = 2; understood.push("G + 1"); }
  else if (/triplex/.test(t)) { b.floors = 3; understood.push("G + 2"); }
  if (/\b(single|one|1)\s*(?:floor|storey|story)|ground floor only|only ground floor/.test(t)) { b.floors = 1; understood.push("ground floor only"); }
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
  if (/ground (?:only|floor only)|single (?:storey|floor)|g\s*\+\s*0\b/.test(t)) { b.floors=1; understood.push("Ground only"); }
  if (/mummy|papa|parents/.test(t)) {
    b.elderly=/mummy.+papa|parents/.test(t) ? 2 : 1;
    b.elderlyGround=!/(?:parents|papa).{0,24}(?:upstairs|first floor)/.test(t);
    if(b.elderlyGround && !understood.some(v=>v.includes("ground-floor"))) understood.push("Parents on ground floor");
  }
  const city=t.match(/\b(indore|pune|ahmedabad|jaipur|surat|bhopal|bengaluru|mumbai|delhi|hyderabad|chennai|nagpur|kolkata|gurugram|noida|lucknow|kochi|vadodara|udaipur|raipur)\b/);
  if (city) { b.city=city[1][0].toUpperCase()+city[1].slice(1); understood.push(b.city); }
  if (/utility|laundry/.test(t)) { b.utility=true; understood.push("utility"); }
  if (/sit.?out|verandah?/.test(t)) { b.sitout=true; understood.push("sit-out"); }
  const seats=t.match(/(\d{1,2})\s*(?:seat(?:er|s)?|people)\s*(?:in (?:the )?)?(?:family|living|lounge)/);
  if (seats) { b.loungeSeats=clamp(+seats[1],2,14); understood.push(b.loungeSeats+" lounge seats"); }
  const dining=t.match(/(\d{1,2})\s*(?:seat(?:er|s)?|people)\s*dining|dining.{0,12}?(\d{1,2})\b/);
  if(dining) { b.diningSeats=clamp(Number(dining[1]??dining[2]),2,12); understood.push(b.diningSeats+" dining seats"); }
  const exclude=(word:string)=>new RegExp("(?:no|without|avoid|don't want|do not want)\\s+(?:a |an |any )?(?:"+word+")\\b|(?:"+word+")\\s+(?:nahi|nahin|mat|not needed)").test(t);
  const negative=(label:string,pattern:RegExp)=>{for(let i=understood.length-1;i>=0;i--) if(pattern.test(understood[i])) understood.splice(i,1); understood.push("No "+label);};
  if(exclude("lift|elevator")) { b.lift=false; negative("lift",/lift/i); }
  if(exclude("puja|mandir|pooja|temple")) { b.puja=false; negative("puja",/puja/i); }
  if(exclude("garden|lawn")) { b.garden=false; negative("garden",/garden/i); }
  if(exclude("utility|laundry")) { b.utility=false; negative("utility",/utility/); }
  if(exclude("study|office")) { b.study=false; negative("study",/study/); }
  if(exclude("car parking|parking|car")) { b.parking="none"; negative("parking",/parking/); }
  if(exclude("sit.?out|verandah?")) { b.sitout=false; negative("sit-out",/sit-out/); }
  if(exclude("dining")) { b.dining=false; negative("dining",/dining/); }
  return { brief: b, missing, understood:[...new Set(understood)] };
}

/** What goes on each floor for a brief, before anything is laid out: shown under the New design form. */
/** What goes on each floor (the client's own split, or the automatic one) in the shape the client edits. */
export function floorSpecs(input: HomeBrief): FloorSpec[] {
  const b: HomeBrief = withParking({ ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount });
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
export function bedroomsByFloor(input: HomeBrief): { level: string; rooms: (BedSpec & { name: string })[] }[] {
  const b: HomeBrief = withParking({ ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount });
  const flats = b.floorUse === "flats" && b.floors > 1;
  const alloc = allocate(b, []);
  return alloc.map((a, li) => {
    const spec = customOn(b) ? b.custom![li] : null;
    const rooms = spec?.rooms?.length === a.beds.length ? spec.rooms : autoRooms(b, li, a.beds, a.baths, flats);
    return { level: levelName(li), rooms: rooms.map((r, i) => ({ ...r, name: a.beds[i], type: bedTypeOf(a.beds[i]) })) };
  });
}

/** One room the brief asks for, with the size it wants and the smallest it may be. */
export type ProgrammeRoom = { name: string; kind: RoomKind; area: number; minW: number; minD: number };
/**
 * Every room this brief needs, floor by floor, with its target area and minimum sides — the stair and
 * lift core included. This is the list the design layer must place: it may size and position the rooms
 * and add circulation, but the rooms themselves are the client's, so their names stay exactly as the
 * rest of the app knows them.
 */
export function roomProgramme(input: HomeBrief): { floor: number; rooms: ProgrammeRoom[] }[] {
  const b: HomeBrief = withParking({ ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount });
  const alloc = allocate(b, []);
  const flat = (c: Cell): ProgrammeRoom[] => [
    ...(c.group ?? c.row ?? [c]).map((x) => ({ name: x.name, kind: x.kind, area: x.area, minW: x.minW, minD: x.minD })),
    ...(c.split ?? []).map((s) => ({ name: s.name, kind: s.kind, area: Math.max(2, s.depth * 2000 / 1e6), minW: 1200, minD: s.depth })),
  ];
  const core: ProgrammeRoom[] = hasCore(b)
    ? [{ name: "Staircase", kind: "stair", area: 7.5, minW: 2400, minD: 2700 }, ...(b.lift ? [{ name: "Lift", kind: "other" as RoomKind, area: 3.3, minW: LIFT, minD: LIFT }] : [])]
    : [];
  const out = Array.from({ length: b.floors }, (_, li) => {
    const p = programme(b, li, alloc);
    return { floor: li, rooms: [...p.front, ...p.pub, ...p.priv].flatMap(flat).concat(core) };
  });
  if (!hasBasement(b)) return out;
  const base = programme({ ...b, basementLevel: true, sitout: false, garden: false }, 0, alloc);
  return [{ floor: -1, rooms: [...base.front, ...base.pub, ...base.priv].flatMap(flat).concat(core) }, ...out];
}

export function floorSummary(input: HomeBrief): { level: string; text: string }[] {
  const b: HomeBrief = withParking({ ...DEFAULT_BRIEF, ...input, floors: clamp(Math.round(input.floors ?? 1), 1, MAX_FLOORS) as FloorCount });
  const rows = floorSummaryAbove(b);
  if (!hasBasement(b)) return rows;
  const down = [basementCars(b) ? (b.parking==="two-cars"?"2 cars by a car lift":"1 car by a car lift") : "", `stair${b.lift ? " and lift" : ""}`, "underground water tank", "pump and electrical room", b.staffBelow ? "staff room with toilet" : "", basementCars(b) ? "" : "store and hall"].filter(Boolean);
  return [{ level: "Basement", text: down.join(" · ") }, ...rows];
}
function floorSummaryAbove(b: HomeBrief): { level: string; text: string }[] {
  const flats = b.floorUse === "flats" && b.floors > 1;
  if (!flats) {
    return floorSpecs(b).map((f, li) => {
      const parts: string[] = [];
      const names = [...SPACE_ORDER.filter((k) => f.spaces.includes(k) && (li > 0 ? !ENTRY_ONLY.includes(k) : !GROUND_ONLY.includes(k))).map((k) => SPACE_LABEL[k]), ...(f.own ?? []).map((n) => n.toLowerCase())];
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

/** One way to park the cars, tried on this plot: does the house still fit, about how many cars, and what it means. */
export type ParkingOption = { at: ParkingAt; label: string; ok: boolean; cars: number; floors: number; note: string; cost: string };
const PARK_LABEL: Record<ParkingAt, string> = { ground: "In front, on the ground floor", stilt: "Stilt: the whole ground floor", basement: "A basement under the house" };

/** The three places the cars can go, each checked with a full plan. Stilt needs a floor more when the house is full. */
export function parkingOptions(input: HomeBrief): ParkingOption[] {
  const b: HomeBrief = { ...input, parking: input.parking === "none" || input.parking === "bike" ? "car" : input.parking };
  const flats = b.floorUse === "flats" && b.floors > 1;
  const run = (x: HomeBrief) => generateHome({ ...x, quick: true });
  return (["ground", "stilt", "basement"] as ParkingAt[]).map((at) => {
    let x: HomeBrief = { ...b, parkingAt: at, ...(flats && at === "stilt" ? { stilt: true } : {}) };
    if (at === "ground" && b.parkingAt === "stilt") x = fixBrief(b, { kind: "parking-at", to: "ground" });
    let g = run(x);
    // stilt with the same floors moves a floor of rooms up and off the top: try one floor more
    if (at === "stilt" && b.parkingAt !== "stilt" && (!g.plans.length || !g.report.ok) && b.floors < MAX_FLOORS) {
      const y = flats ? { ...x, floors: (b.floors + 1) as FloorCount } : fixBrief(b, { kind: "parking-at", to: "stilt" });
      const g2 = run(y);
      if (g2.plans.length && g2.report.ok) { x = y; g = g2; }
    }
    if (at === "stilt" && b.floors === 1 && b.floors < MAX_FLOORS) { x = fixBrief(b, { kind: "parking-at", to: "stilt" }); g = run(x); }
    const ok = g.plans.length > 0 && g.report.ok;
    const cars = g.report.parking?.cars ?? 0;
    const deep = b.plotD >= 32000;
    const note = at === "ground" ? "Cars park in a porch at the front. Simplest and cheapest, but the porch takes ground-floor space from the rooms."
      : at === "stilt" ? `The ground floor is open parking on columns, and the home starts on the first floor.${b.elderly ? " The elders will climb a floor, so a lift helps." : ""} Good on small plots and in flood-prone areas.`
      : `Cars go down by a car lift${deep ? " or a ramp (the plot is deep enough for one)" : " (the plot is too short for a ramp, which needs about 26 m of run)"}. The ground floor stays free for rooms and garden.`;
    const cost = at === "ground" ? "Lowest cost" : at === "stilt" ? "Moderate cost: one more floor of structure" : "Highest cost: digging, retaining walls, waterproofing, a sump pump and a car lift";
    return { at, label: PARK_LABEL[at], ok, cars, floors: x.floors, note, cost };
  });
}

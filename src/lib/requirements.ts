// The client's answers to the New design questions, kept as a requirements brief.
// toBrief() turns them into what the floor-plan generator understands, and requirementsText()
// writes everything out as a detailed plain-text document the client can read and download.
import { DEFAULT_BRIEF, ENTRY_ONLY, MAX_FLOORS, generateHome, stiltPlan, groundPlan, type ParkingAt, attachedOn, bedroomsByFloor, fixFloors, floorLabel, floorSpecs, floorSummary, levelName, maxBedrooms, type Fix, type FloorCount, type FloorSpec, type FloorUse, type GenReport, type HomeBrief, type SpaceKey } from "./generator";
import { STYLES, type StyleId } from "./styles";
import { formatFtIn, MM_PER_FT } from "./units";
import { costPlan, formatINR } from "./cost";
// discovery reads requirements too; it is only used inside functions here, so the two modules load in either order.
import { reviewSections } from "./discovery";
import type { Plan, Side } from "./plan";

export type Creating = "new-house" | "apartment" | "renovate" | "redesign";
export type Neighbour = "house" | "open" | "road";
export type Rear = Neighbour | "garden";
export type KitchenType = "open" | "closed" | "convertible" | "dual" | "architect";
export type VastuLevel = "strict" | "balanced" | "basic" | "none";
export type LivingType = "family" | "formal" | "double";
export type Parking = HomeBrief["parking"];
export type Connection = { a: string; b: string; how: "direct" | "near" | "apart" };
export type SideKey = "left" | "right" | "rear";
/** What may sit above the mandir: open to the sky, only its own roof, no occupied rooms (a terrace or store is fine), or the family's own rule. */
export type MandirAbove = "open-sky" | "own-roof" | "no-rooms" | "custom" | "undecided";
export type StaffToilet = "own" | "shared" | "undecided";
export type MemberKind = "elders" | "grandparent" | "couple" | "man" | "woman" | "child" | "help";
/** One person or family unit who will live in the house, e.g. "Parents" (2) or "Brother 1's family" (3). */
export type Member = { id: string; kind: MemberKind; label: string; people: number; groundFloor?: boolean };

export type Requirements = {
  creating: Creating;
  name: string;
  city: string;
  plotW: number; plotD: number; // mm
  facing: Side;
  left: Neighbour; right: Neighbour; rear: Rear;
  floors: FloorCount;
  floorUse: FloorUse;
  stilt: boolean;
  lift: boolean;
  members: Member[];
  guests: "often" | "sometimes" | "rarely";
  pets: boolean;
  needs: { elderly: boolean; childSafety: boolean; wheelchair: boolean; wfh: boolean };
  bedrooms: number; bathrooms: number; attachedMaster: boolean;
  bedroomExtras: string[];
  livingType: LivingType;
  drawingRoom: boolean; dining: boolean; mandir: boolean; garden: boolean; sitout: boolean;
  utility: boolean; store: boolean; study: boolean;
  customSpaces: string[];
  /** What goes on each floor, set by the client (one home only). null = planned automatically. */
  floorPlan: FloorSpec[] | null;
  /** The client agreed to rooms smaller than usual where that is what makes everything fit. */
  smallerOk?: boolean;
  parking: Parking; ev: boolean;
  kitchen: KitchenType;
  kitchenExtras: string[];
  mandirKind: "dedicated" | "integrated";
  mandirPrefs: { lowFloor: boolean; nothingAbove: boolean; nearGarden: boolean };
  style: StyleId;
  facade: string;
  flooring: string;
  connections: Connection[];
  vastu: VastuLevel;
  vastuNotes: string;
  prefs: string[];
  priorities: string[];
  budget: [number, number]; // lakhs
  include: string[];
  timeline: string;
  notes: string;

  // ---- what was missing from the first questions (null or empty = not answered yet, never assumed) ----
  /** Where the cars go: a porch in front, the whole ground floor as stilt parking, or a basement. */
  parkingAt: ParkingAt;
  /** Width of the road in front, in feet. */
  roadFt: number | null;
  corner: boolean | null;
  /** Floors on each neighbouring building (0 = ground only). */
  nFloors: Partial<Record<SideKey, number>>;
  /** Neighbours whose windows or terraces look into the plot. */
  overlooks: SideKey[];
  /** What may happen to open land next door. */
  openFuture: "unknown" | "stays-open" | "may-build";
  /** Setbacks the client gave from the approved plan or bye-laws, in mm (null = not known). */
  setbackMm: { front: number | null; side: number | null; rear: number | null; verified: boolean };
  staffToilet: StaffToilet;
  /** Where the staff room goes: in the home, or on the parking level (the basement, or part of the stilt floor). */
  staffAt?: "home" | "parking";
  /** A basement under the house for staff, water storage and services, even when the cars aren't down there. */
  basement?: boolean;
  diningSeats: number | null;
  drawingSeats: number | null;
  loungeSeats: number | null;
  bedSize: "queen" | "king" | "mixed" | null;
  hallUse: string[];
  gymUse: string[];
  mandirAbove: MandirAbove;
  access: { set: boolean; stepFree: boolean; grabBars: boolean; wideDoors: boolean; seatShower: boolean; nightLights: boolean };
  facadeLikes: string[];
  budgetTarget: number | null; // lakhs
  /** Which bedroom each family member sleeps in: member id → "floor:index" in the floor plan, or "share:<member id>". */
  sleeps: Record<string, string>;
  /** The client's answer to each check on the review screen, by check id ("later" = to confirm later). */
  resolved: Record<string, string>;
  /** The decisions made in the final check, in order, with what each was about. */
  decisions: { id: string; title: string; answer: string }[];
  /** The answers the client set themselves; the rest are still the starting values. */
  touched: string[];
};

export const CREATING: Record<Creating, { label: string; sub: string }> = {
  "new-house": { label: "Build a new house", sub: "Empty plot, villa, G + floors" },
  apartment: { label: "Design an apartment", sub: "Flat, duplex or penthouse" },
  renovate: { label: "Renovate my home", sub: "Redesign and upgrade an existing house" },
  redesign: { label: "Redesign some rooms", sub: "Kitchen, bedroom, living and so on" },
};
export const MEMBER_KINDS: Record<MemberKind, { label: string; sub: string; people: number }> = {
  elders: { label: "Parents", sub: "Elders", people: 2 },
  grandparent: { label: "Grandparent", sub: "Elder", people: 1 },
  couple: { label: "Couple", sub: "Family", people: 2 },
  man: { label: "Son or brother", sub: "Adult", people: 1 },
  woman: { label: "Daughter or sister", sub: "Adult", people: 1 },
  child: { label: "Child", sub: "Kid", people: 1 },
  help: { label: "Live-in help", sub: "Staff", people: 1 },
};
export const KITCHEN: Record<KitchenType, { label: string; sub: string }> = {
  open: { label: "Open kitchen", sub: "Connected to dining" },
  closed: { label: "Closed kitchen", sub: "Separate and private" },
  convertible: { label: "Convertible", sub: "Open, with a sliding partition" },
  dual: { label: "Dual kitchen", sub: "Main kitchen plus a wet kitchen" },
  architect: { label: "Architect decides", sub: "What suits the plan best" },
};
export const LIVING: Record<LivingType, { label: string; sub: string }> = {
  family: { label: "Family lounge", sub: "TV and relaxed seating" },
  formal: { label: "Formal living", sub: "For guests and occasions" },
  double: { label: "Double-height", sub: "A tall space with a big window" },
};
export const VASTU: Record<VastuLevel, { label: string; sub: string }> = {
  strict: { label: "Yes, strictly", sub: "Follow all the key rules" },
  balanced: { label: "Yes, with flexibility", sub: "Vastu for key rooms, practical for the rest" },
  basic: { label: "Basic preferences", sub: "Main entrance, kitchen and mandir only" },
  none: { label: "Not required", sub: "Plan for light and flow only" },
};
export const BEDROOM_EXTRAS = ["Walk-in wardrobe", "Balcony", "Dressing area", "Study table", "Bath with every bedroom", "Guest bedroom"];
export const KITCHEN_EXTRAS = ["Chimney and hob", "Built-in oven", "Dishwasher", "Pantry", "Breakfast counter", "Water purifier point", "Big fridge space"];
export const FACADES = ["Modern box", "Contemporary with louvers", "Traditional with jaali", "Modern classic", "Architect decides"];
export const FLOORING = ["Vitrified tiles", "Italian marble", "Indian marble or granite", "Wood in bedrooms", "Architect decides"];
export const PREFS = ["Natural light and ventilation", "Privacy for family areas", "Separate guest access", "Rainwater harvesting", "Solar-ready roof", "Terrace garden"];
export const PRIORITIES = ["Spacious layout", "Vastu", "Natural light", "Premium look", "More storage", "Low maintenance"];
export const INCLUDE = ["Construction", "Interiors", "Furniture", "Appliances", "Landscape", "Approvals"];
export const TIMELINES = ["6 to 9 months", "9 to 12 months", "12 to 14 months", "14 to 18 months", "More than 18 months", "Not decided"];
export const HOW: Record<Connection["how"], string> = { direct: "directly connected to", near: "close to", apart: "kept away from" };
export const SPACE_NAMES = ["Entrance", "Living room", "Drawing room", "Dining", "Kitchen", "Mandir", "Master bedroom", "Elders' bedroom", "Kids' room", "Study", "Utility", "Staircase", "Garden", "Parking"];
/** The name each space goes by in a connection, as the client sees it. */
export const SPACE_CONN_NAME: Partial<Record<SpaceKey, string>> = {
  living: "Living room", drawing: "Drawing room", dining: "Dining", kitchen: "Kitchen", puja: "Mandir", study: "Study", utility: "Utility",
  store: "Store", lounge: "Family lounge", hall: "Hall", gym: "Home gym", parking: "Parking", sitout: "Sit-out", garden: "Garden",
  theatre: "Home theatre", library: "Library", playroom: "Play room", staff: "Staff room", pool: "Swimming pool", terrace: "Terrace garden",
};
/** Only the spaces this house will have: the entrance, the spaces on each floor, each bedroom by its name, the stair and lift. */
export function connectionSpaces(r: Requirements): string[] {
  const b = toBrief(r);
  const specs = floorSpecs(b);
  const keys = [...new Set(specs.flatMap((f) => f.spaces))];
  const order = Object.keys(SPACE_CONN_NAME) as SpaceKey[];
  const beds = bedroomsByFloor(b).flatMap((f) => f.rooms.map((x) => x.name));
  // a garden the design adds beside a room (or one of the family's own) counts as the garden
  const ownGarden = !keys.includes("garden") && specs.some((f) => (f.own ?? []).some((n) => /^Garden/.test(n)));
  return [
    "Entrance",
    ...order.filter((k) => keys.includes(k)).map((k) => SPACE_CONN_NAME[k]!),
    ...(ownGarden ? ["Garden"] : []),
    ...new Set(beds),
    ...(r.floors > 1 ? ["Staircase"] : []), ...(r.floors > 1 && r.lift ? ["Lift"] : []),
  ];
}
/** The floors each connectable space is on (by its name in connectionSpaces): the entrance on the ground floor,
 *  the stair and lift on every floor, a bedroom on its own floor, any other space on each floor that has it. */
export function connectionFloors(r: Requirements): Record<string, number[]> {
  const b = toBrief(r);
  const specs = floorSpecs(b);
  const out: Record<string, number[]> = { Entrance: [0] };
  const all = specs.map((_, i) => i);
  if (r.floors > 1) { out.Staircase = all; if (r.lift) out.Lift = all; }
  specs.forEach((f, li) => f.spaces.forEach((k) => { const n = SPACE_CONN_NAME[k]; if (n) out[n] = [...new Set([...(out[n] ?? []), li])]; }));
  specs.forEach((f, li) => { if ((f.own ?? []).some((n) => /^Garden/.test(n))) out.Garden = [...new Set([...(out.Garden ?? []), li])]; });
  bedroomsByFloor(b).forEach((f, li) => f.rooms.forEach((x) => { out[x.name] = [...new Set([...(out[x.name] ?? []), li])]; }));
  return out;
}
/** Two spaces can sit together only on a floor they share. */
export const sameFloor = (at: Record<string, number[]>, a: string, b: string) => !at[a] || !at[b] || at[a].some((li) => at[b].includes(li));
/** Suggested connections that only name spaces this house has. */
export function connectionIdeas(r: Requirements): Connection[] {
  const names = connectionSpaces(r);
  const bed = (re: RegExp) => names.find((n) => re.test(n));
  const master = bed(/^Master/), elders = bed(/^Parents|^Elders/), kids = bed(/^Kids/);
  const ideas: (Connection | false)[] = [
    { a: "Kitchen", b: "Dining", how: "direct" },
    { a: "Kitchen", b: "Utility", how: "direct" },
    { a: "Drawing room", b: "Entrance", how: "direct" },
    { a: "Living room", b: "Entrance", how: "direct" },
    !!elders && { a: elders, b: "Mandir", how: "near" },
    !!master && { a: master, b: "Drawing room", how: "apart" },
    !!master && !!kids && { a: master, b: kids, how: "near" },
    { a: "Home gym", b: "Terrace garden", how: "near" },
    { a: "Parking", b: "Entrance", how: "direct" },
  ];
  const at = connectionFloors(r);
  return ideas.filter((c): c is Connection => !!c && names.includes(c.a) && names.includes(c.b) && (c.how === "apart" || sameFloor(at, c.a, c.b)));
}
export const CONNECTION_IDEAS: Connection[] = [
  { a: "Kitchen", b: "Dining", how: "direct" },
  { a: "Drawing room", b: "Entrance", how: "direct" },
  { a: "Elders' bedroom", b: "Mandir", how: "near" },
  { a: "Kitchen", b: "Utility", how: "direct" },
  { a: "Master bedroom", b: "Drawing room", how: "apart" },
];

let seq = 0;
export const memberId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;
export const newMember = (kind: MemberKind, label?: string): Member => ({ id: memberId(), kind, label: label ?? MEMBER_KINDS[kind].label, people: MEMBER_KINDS[kind].people });

export const DEFAULT_REQUIREMENTS: Requirements = {
  creating: "new-house", name: "", city: DEFAULT_BRIEF.city,
  plotW: DEFAULT_BRIEF.plotW, plotD: DEFAULT_BRIEF.plotD, facing: DEFAULT_BRIEF.facing,
  left: "house", right: "house", rear: "house",
  floors: 2, floorUse: "one-home", stilt: false, lift: false,
  members: [{ id: "m-you", kind: "couple", label: "You and spouse", people: 2 }, { id: "m-kid", kind: "child", label: "Child", people: 1 }],
  guests: "sometimes", pets: false,
  needs: { elderly: false, childSafety: false, wheelchair: false, wfh: false },
  bedrooms: 3, bathrooms: 3, attachedMaster: true, bedroomExtras: [],
  livingType: "family",
  drawingRoom: false, dining: true, mandir: true, garden: false, sitout: true, utility: true, store: false, study: false, customSpaces: [], floorPlan: null,
  parking: "car", ev: false, kitchen: "closed", kitchenExtras: ["Chimney and hob"],
  mandirKind: "dedicated", mandirPrefs: { lowFloor: true, nothingAbove: false, nearGarden: false },
  style: "warm-earthy", facade: "Contemporary with louvers", flooring: "Vitrified tiles",
  connections: [{ a: "Kitchen", b: "Dining", how: "direct" }], vastu: "balanced", vastuNotes: "",
  prefs: ["Natural light and ventilation"], priorities: ["Spacious layout"],
  budget: [75, 150], include: ["Construction", "Interiors"], timeline: "12 to 14 months", notes: "",
  parkingAt: "ground", roadFt: null, corner: null, nFloors: {}, overlooks: [], openFuture: "unknown",
  setbackMm: { front: null, side: null, rear: null, verified: false }, staffToilet: "undecided",
  diningSeats: null, drawingSeats: null, loungeSeats: null, bedSize: null, hallUse: [], gymUse: [], mandirAbove: "undecided",
  access: { set: false, stepFree: false, grabBars: false, wideDoors: false, seatShower: false, nightLights: false },
  facadeLikes: [], budgetTarget: null, sleeps: {}, resolved: {}, decisions: [], touched: [],
};
export const HALL_USES = ["Family gatherings", "Pooja and festivals", "Parties", "Kids' play", "Home theatre", "Yoga or dance"];
export const GYM_USES = ["Cardio machines", "Free weights", "Yoga and stretching", "Cycling", "Sauna or steam", "Mirror wall"];
export const FACADE_LIKES = ["Exposed brick", "Stone cladding", "Wood panels", "White plaster", "Glass and steel", "Vertical gardens", "Jaali screens", "Big balconies", "Flat roof", "Sloping roof"];
export const ROAD_WIDTHS = [20, 30, 40, 60, 80];

// ------------------------------------------------------------------ the household, worked out
export function household(r: Pick<Requirements, "members">) {
  const sum = (kinds: MemberKind[]) => r.members.filter((m) => kinds.includes(m.kind)).reduce((t, m) => t + m.people, 0);
  const elders = sum(["elders", "grandparent"]), children = sum(["child"]), help = sum(["help"]), adults = sum(["couple", "man", "woman"]);
  const couples = r.members.filter((m) => m.kind === "couple").length;
  const total = elders + adults + children;
  const type = (elders && adults) || couples >= 2 ? "Joint family" : total <= 1 ? "Living alone" : couples === 1 && adults === 2 && !children && !elders ? "Couple" : "Nuclear family";
  return { elders, children, adults, help, total, couples, type };
}

/** Bedrooms the family needs: one per couple, adult or elder unit, one per two children, plus a guest room if guests stay often. */
export function suggestedBedrooms(r: Pick<Requirements, "members" | "guests" | "floors" | "floorUse">) {
  let beds = 0, kids = 0;
  for (const m of r.members) {
    if (m.kind === "help") continue;
    if (m.kind === "child") kids += m.people;
    else if (m.kind === "man" || m.kind === "woman") beds += m.people;
    else beds += 1;
  }
  beds += Math.ceil(kids / 2) + (r.guests === "often" ? 1 : 0);
  return Math.max(1, Math.min(beds, maxBedrooms(r.floors, r.floorUse)));
}

/** Until the client sets the bedroom count or plans the floors, the count follows the family: one per couple,
 *  adult or elder unit, one per two children, a guest room if guests stay often. It is not marked as theirs. */
export function autoBedrooms(next: Requirements, prev: Requirements): Requirements {
  if (next.touched.includes("bedrooms") || next.floorPlan) return next;
  if (next.members === prev.members && next.guests === prev.guests && next.floors === prev.floors && next.floorUse === prev.floorUse) return next;
  const beds = suggestedBedrooms(next);
  return beds === next.bedrooms ? next : { ...next, bedrooms: beds };
}

/** Space left at the sides and back of the plot, from what is next to it. */
export function setbacks(r: Pick<Requirements, "left" | "right" | "rear"> & Partial<Pick<Requirements, "setbackMm">>) {
  const side = r.setbackMm?.side ?? (r.left === "house" && r.right === "house" ? 0 : 600);
  const rear = r.setbackMm?.rear ?? (r.rear === "garden" ? 1500 : 900);
  return { sideSetback: side, rearSetback: rear };
}

const OPP: Record<Side, Side> = { n: "s", s: "n", e: "w", w: "e" };
const LEFT_OF: Record<Side, Side> = { n: "w", e: "n", s: "e", w: "s" };
export const SIDE_NAME: Record<Side, string> = { n: "North", s: "South", e: "East", w: "West" };
/** Compass direction of each side of the plot, as seen standing on the road looking at the plot. */
export function compass(facing: Side) {
  const left = LEFT_OF[OPP[facing]];
  return { front: facing, rear: OPP[facing], left, right: OPP[left] };
}
/** Which sides are open to light and air, and what that means for the layout. */
export function daylight(r: Pick<Requirements, "facing" | "left" | "right" | "rear">) {
  const c = compass(r.facing);
  const open: Side[] = [c.front];
  if (r.left !== "house") open.push(c.left);
  if (r.right !== "house") open.push(c.right);
  if (r.rear !== "house") open.push(c.rear);
  const good = open.filter((s) => s === "n" || s === "e").map((s) => SIDE_NAME[s]);
  const names = open.map((s) => SIDE_NAME[s]);
  const text = open.length === 1
    ? `Only the road side (${names[0]}) is open, so the living spaces and big windows go at the front. A skylight over the stair brings light into the middle of the house.`
    : `Light and air come from ${names.join(" and ")}.${good.length ? ` The best daylight is from ${good.join(" and ")}, so` : " So"} the living spaces and big windows go on those sides.`;
  return { open, names, text };
}

/** The level that holds only cars: a basement, or the whole ground floor as stilt parking. null when the cars are in a porch. */
export function parkingLevel(r: Pick<Requirements, "parking" | "parkingAt" | "floors" | "floorUse">): "basement" | "stilt" | null {
  if (r.parking !== "car" && r.parking !== "two-cars") return null;
  if (r.parkingAt === "basement") return "basement";
  if (r.parkingAt === "stilt" && r.floors > 1 && r.floorUse !== "flats") return "stilt";
  return null;
}
/** The level below the home: a basement (for the cars, or for staff, water and services), else a stilt floor. */
export function lowerLevel(r: Pick<Requirements, "parking" | "parkingAt" | "floors" | "floorUse" | "basement">): "basement" | "stilt" | null {
  if (r.basement) return "basement";
  return parkingLevel(r);
}
/** The staff room sits on the level below the home: the basement or the stilt floor. */
export const staffBelow = (r: Requirements) => r.staffAt === "parking" && !!lowerLevel(r);

/** What the floor-plan generator needs from the answers. */
export const customFloors = (r: Requirements) => !!r.floorPlan && r.floorPlan.length === r.floors && !(r.floors > 1 && r.floorUse === "flats");

export function toBrief(r: Requirements): HomeBrief {
  const b = baseBrief(r);
  // the family's links to a garden (and the mandir that should sit by one): the floors are theirs, so when the room
  // they want beside a garden is on a floor that has none, the design adds one there (a garden on the ground floor,
  // a planted garden balcony above) instead of asking them to move the room. A space on more than one floor is left
  // to the layout
  const GREEN = ["Garden", "Terrace garden", "Sit-out"];
  const wants: Connection[] = r.connections.map((c) => ({ ...c }));
  if (r.mandir && !(r.touched.includes("garden") && !r.garden) && r.mandirPrefs.nearGarden && !wants.some((c) => [c.a, c.b].includes("Mandir") && [c.a, c.b].some((n) => GREEN.includes(n))))
    wants.push({ a: "Mandir", b: "Garden", how: "direct" });
  const keyOf = (n: string) => (Object.keys(SPACE_CONN_NAME) as SpaceKey[]).find((k) => SPACE_CONN_NAME[k] === n);
  if (!(r.touched.includes("garden") && !r.garden) && wants.some((c) => c.how !== "apart" && (GREEN.includes(c.a) || GREEN.includes(c.b)))) {
    const specs = floorSpecs(b);
    const custom = b.custom ? b.custom.map((f) => ({ ...f, spaces: [...f.spaces] })) : undefined;
    const has = (li: number, k: SpaceKey) => (custom ? custom[li]?.spaces : specs[li]?.spaces)?.includes(k) || (li === 0 && !custom && k === "garden" && b.garden);
    const ownGarden = (li: number) => (custom?.[li]?.own ?? []).find((n) => /^Garden/.test(n));
    // the green space on a floor, by its name in the links, or null when the floor has none
    const greenOn = (li: number): string | null => li === 0 ? (has(0, "garden") ? "Garden" : has(0, "sitout") ? "Sit-out" : null)
      : has(li, "terrace") ? "Terrace garden" : has(li, "garden") || ownGarden(li) ? "Garden" : null;
    let changed = false;
    for (const c of wants) {
      if (c.how === "apart") continue;
      const g = GREEN.includes(c.b) ? "b" : GREEN.includes(c.a) ? "a" : null;
      if (!g) continue;
      const other = g === "b" ? c.a : c.b, k = keyOf(other);
      if (!k || GREEN.includes(other)) continue;
      const floors = specs.map((f, li) => (f.spaces.includes(k) ? li : -1)).filter((li) => li >= 0);
      if (floors.length !== 1) continue;
      const li = floors[0];
      let here = greenOn(li);
      if (!here && custom?.some((_,i)=>greenOn(i))) continue;
      if (!here) {
        if (li === 0) { if (custom) custom[0].spaces.push("garden"); else b.garden = true; here = "Garden"; }
        else if (custom) { custom[li].own = [...(custom[li].own ?? []), `Garden by the ${other.toLowerCase()}`]; here = "Garden"; }
        else continue;
        changed = true;
      }
      if (c[g] !== here) { c[g] = here; changed = true; }
    }
    if (custom) b.custom = custom;
    if (changed || wants.length !== r.connections.length) {
      const seen = new Set<string>();
      b.connections = wants.filter((c) => { const id = `${c.a}|${c.b}|${c.how}`; if (seen.has(id)) return false; seen.add(id); return true; });
    }
  }
  return b;
}
function baseBrief(r: Requirements): HomeBrief {
  const multi = r.floors > 1;
  const h = household(r);
  const custom = customFloors(r) ? r.floorPlan! : undefined;
  return {
    ...DEFAULT_BRIEF,
    name: r.name.trim() || undefined,
    city: r.city, plotW: r.plotW, plotD: r.plotD, facing: r.facing,
    floors: r.floors, floorUse: multi ? r.floorUse : "one-home", stilt: multi && r.floorUse === "flats" && r.stilt, lift: multi && r.lift,
    bedrooms: r.bedrooms, bathrooms: r.bathrooms, attachedMaster: r.attachedMaster,
    // convertible is open with a partition; dual keeps a closed kitchen and uses the utility as the wet kitchen
    kitchen: r.kitchen === "open" || r.kitchen === "convertible" ? "open" : "closed",
    dining: r.dining, drawingRoom: r.drawingRoom || r.livingType === "formal", puja: r.mandir,
    study: r.study || r.needs.wfh, utility: r.utility || r.kitchen === "dual", store: r.store,
    parking: r.parking, sitout: r.sitout, garden: r.garden,
    parkingAt: r.parking === "car" || r.parking === "two-cars" ? r.parkingAt : "ground",
    frontSetback: r.setbackMm.front ?? undefined,
    diningSeats: r.diningSeats ?? undefined,
    // what the rooms are used for, so they are furnished for this family and not to a default
    bedSize: r.bedSize ?? undefined, drawingSeats: r.drawingSeats ?? undefined, loungeSeats: r.loungeSeats ?? undefined,
    kitchenExtras: r.kitchenExtras?.length ? r.kitchenExtras : undefined, gymUse: r.gymUse?.length ? r.gymUse : undefined,
    adults: Math.max(1, h.adults), kids: h.children, elderly: h.elders,
    elderlyGround: h.elders > 0 && multi && r.members.some((m) => (m.kind === "elders" || m.kind === "grandparent") && m.groundFloor),
    wheelchair: r.needs.wheelchair,
    vastu: r.vastu !== "none", vastuLevel: r.vastu === "none" ? undefined : r.vastu,
    staffBelow: staffBelow(r) || undefined,
    basement: r.basement || undefined,
    connections: r.connections, pujaClear: r.mandir && (r.mandirPrefs.nothingAbove || r.vastu !== "none"),
    style: r.style,
    acceptSmaller: r.smallerOk || undefined,
    facade: r.facade === "Architect decides" ? undefined : r.facade,
    ...setbacks(r),
    ...(custom ? { custom, bedrooms: custom.reduce((t, f) => t + f.beds, 0), bathrooms: Math.max(1, custom.reduce((t, f) => t + Math.max(0, f.baths), 0)) } : {}),
  };
}

/** Where an extra (gym, pool …) would go: the floor it is already on, else the first floor where the house still
 *  fits with it added, tried in the order that suits it (a pool or terrace garden on the roof floor first, a staff
 *  room on the ground). null when it fits nowhere. Each try is a full plan, so this is exact, not a guess. */
export function amenityFloor(r: Requirements, k: SpaceKey): { li: number; already: boolean } | null {
  const plan = r.floorPlan && customFloors(r) ? r.floorPlan : startFloorPlan(r);
  const at = plan.findIndex((f) => f.spaces.includes(k));
  if (at >= 0) return { li: at, already: true };
  const F = plan.length, all = Array.from({ length: F }, (_, i) => i);
  const order = k === "pool" || k === "terrace" ? [F - 1, ...all.slice(0, -1).reverse()] : k === "staff" ? all : [...all.slice(1).sort((a, b) => plan[a].beds + plan[a].spaces.length - (plan[b].beds + plan[b].spaces.length)), 0];
  for (const li of order) {
    const next = plan.map((f, i) => (i === li ? { ...f, spaces: [...f.spaces, k] } : f));
    const g = generateHome({ ...toBrief(syncFloorPlan({ ...r, floorPlan: next })), quick: true });
    if (g.plans.length && g.report.ok) return { li, already: false };
  }
  return null;
}

/** Apply one of the generator's suggested changes to the answers, so the next plan fits. */
export function applyFix(r: Requirements, fix: Fix): Requirements {
  if (fix.kind === "both") return applyFix(applyFix(r, fix.a), fix.b);
  if (fix.kind === "no-lift") return { ...r, lift: false };
  if (fix.kind === "parking") return syncFloorPlan({ ...r, parking: fix.to });
  if (fix.kind === "parking-at") return setParkingAt(r, fix.to);
  if (fix.kind === "elders-up") return { ...r, members: r.members.map((m) => ({ ...m, groundFloor: false })) };
  if (fix.kind === "accept-smaller") return { ...r, smallerOk: true };
  if (fix.kind === "compact" && !customFloors(r)) {
    const plan = fixFloors(startFloorPlan(r), fix);
    return syncFloorPlan({ ...r, floorPlan: plan });
  }
  if (fix.kind === "fewer-beds") return { ...r, bedrooms: Math.max(1, r.bedrooms - 1), bathrooms: Math.max(1, Math.min(r.bathrooms, r.bedrooms)) };
  if (fix.kind === "more-floors") return syncFloorPlan({ ...r, floors: Math.min(MAX_FLOORS, r.floors + 1) as FloorCount });
  if (customFloors(r)) {
    const plan = fixFloors(r.floorPlan!, fix);
    return syncFloorPlan({ ...r, floors: plan.length as FloorCount, floorPlan: plan });
  }
  if (fix.kind === "drop-space") {
    const k = fix.key;
    if (k === "puja") return { ...r, mandir: false };
    if (k === "drawing") return { ...r, drawingRoom: false, livingType: r.livingType === "formal" ? "family" : r.livingType };
    if (k === "study") return { ...r, study: false, needs: { ...r.needs, wfh: false } };
    if (k === "dining" || k === "utility" || k === "store" || k === "sitout" || k === "garden") return { ...r, [k]: false };
  }
  return r;
}

// ------------------------------------------------------------------ the client's own split of spaces over the floors

/** Start editing floors from what would be planned automatically. */
export const startFloorPlan = (r: Requirements): FloorSpec[] => floorSpecs({ ...toBrief(r), custom: undefined });

/** Move the cars. Stilt parking takes the whole ground floor, so the rooms the client put there move up a floor
 *  (the building gets a floor more when it can); going back brings them down again. */
export function setParkingAt(r: Requirements, at: ParkingAt): Requirements {
  if (at === r.parkingAt && (r.parking==="car" || r.parking==="two-cars")) return r;
  const flats = r.floors > 1 && r.floorUse === "flats";
  const parking = r.parking === "none" || r.parking === "bike" ? "car" : r.parking;
  if (flats) return { ...r, parkingAt: at, parking, stilt: at === "stilt" };
  if (at === "stilt") {
    if (customFloors(r) && r.floors < MAX_FLOORS) { const plan = stiltPlan(r.floorPlan!); return syncFloorPlan({ ...r, parkingAt: at, parking, floors: plan.length as FloorCount, floorPlan: plan }); }
    return syncFloorPlan({ ...r, parkingAt: at, parking, floors: Math.min(MAX_FLOORS, Math.max(2, r.floors + 1)) as FloorCount, floorPlan: customFloors(r) ? r.floorPlan : null });
  }
  if (r.parkingAt === "stilt" && customFloors(r)) { const plan = groundPlan(r.floorPlan!); return syncFloorPlan({ ...r, parkingAt: at, parking, floors: plan.length as FloorCount, floorPlan: plan }); }
  return syncFloorPlan({ ...r, parkingAt: at, parking, floorPlan:r.floorPlan?toggleSpace(r.floorPlan,"parking",at==="ground"):null });
}

export function chooseParking(r:Requirements,parking:Requirements["parking"]):Requirements{
  const cars=parking==="two-cars" || parking==="car";
  const base=!cars && r.parkingAt==="stilt"?setParkingAt(r,"ground"):r;
  const parkingAt=cars?base.parkingAt:"ground";
  const floorPlan=base.floorPlan?toggleSpace(base.floorPlan,"parking",parkingAt!=="basement" && parking!=="none"):null;
  const resolved={...base.resolved};
  delete resolved["parking-level"];
  return syncFloorPlan({...base,parking,parkingAt,floorPlan,resolved,decisions:base.decisions.filter(d=>d.id!=="parking-level")});
}

/** Keep the answers that the whole house reads (bedrooms, dining, parking …) in step with the floors. */
export function syncFloorPlan(r: Requirements): Requirements {
  if (!r.floorPlan) return r;
  let plan = r.floorPlan.slice(0, r.floors).map((f, li) => tidyFloor({ ...f, spaces: li === 0 ? f.spaces : f.spaces.filter((k) => !ENTRY_ONLY.includes(k)) }));
  while (plan.length < r.floors) plan = [...plan, { beds: 1, baths: 1, spaces: ["lounge"], rooms: [{ type: "bedroom", attached: false, dressing: false }] }];
  if(r.parkingAt==="basement" && plan[0]?.spaces.includes("parking"))plan=toggleSpace(plan,"parking",false);
  const any = (k: SpaceKey) => plan.some((f) => f.spaces.includes(k));
  const g = plan[0].spaces;
  return {
    ...r, floorPlan: plan,
    bedrooms: Math.max(1, plan.reduce((t, f) => t + f.beds, 0)), bathrooms: Math.max(1, plan.reduce((t, f) => t + Math.max(0, f.baths), 0)),
    dining: any("dining"), drawingRoom: any("drawing"), mandir: any("puja"), study: any("study"), utility: any("utility"), store: any("store"),
    sitout: g.includes("sitout"), garden: g.includes("garden"), parking: r.parkingAt === "basement" && (r.parking==="car" || r.parking==="two-cars") ? r.parking : g.includes("parking") ? (r.parking === "none" ? "car" : r.parking) : "none",
  };
}

/** A floor's bedroom count follows its bedroom list, and it has a bath for every attached bedroom (none otherwise, if the client wants). */
export function tidyFloor(f: FloorSpec): FloorSpec {
  if (!f.rooms) return f;
  return { ...f, beds: f.rooms.length, baths: Math.max(0, attachedOn(f), Math.round(f.baths)) };
}

/** Turn a space on (it goes on the floor where it usually sits) or off (off every floor). */
export function toggleSpace(plan: FloorSpec[], k: SpaceKey, on: boolean): FloorSpec[] {
  if (!on) return plan.map((f) => ({ ...f, spaces: f.spaces.filter((x) => x !== k) }));
  if (plan.some((f) => f.spaces.includes(k))) return plan;
  const li = k === "study" && plan.length > 1 ? 1 : 0;
  return plan.map((f, i) => (i === li ? { ...f, spaces: [...f.spaces, k] } : f));
}

/** Add a bedroom to the floor with the fewest (above the ground when there is one), or take one from the floor with the most. */
export function changeBeds(plan: FloorSpec[], delta: 1 | -1): FloorSpec[] {
  const idx = plan.map((_, i) => i).filter((i) => plan.length === 1 || i > 0 || delta < 0);
  const pick = delta > 0 ? idx.reduce((a, b) => (plan[b].beds < plan[a].beds ? b : a)) : idx.reduce((a, b) => (plan[b].beds >= plan[a].beds ? b : a));
  if (delta < 0 && plan[pick].beds === 0) return plan;
  return plan.map((f, i) => {
    if (i !== pick) return f;
    if (!f.rooms) return { ...f, beds: f.beds + delta };
    const rooms = delta > 0 ? [...f.rooms, { type: "bedroom" as const, attached: false, dressing: false }] : f.rooms.slice(0, -1);
    const lost = delta < 0 && f.rooms.at(-1)?.attached ? 1 : 0;
    return tidyFloor({ ...f, rooms, baths: f.baths - lost });
  });
}

/** Answers filled from a brief that was said or typed, so the client can check them. */
export function fromBrief(b: HomeBrief, base: Requirements = DEFAULT_REQUIREMENTS): Requirements {
  const members: Member[] = [];
  if (b.elderly) members.push({ ...newMember(b.elderly >= 2 ? "elders" : "grandparent"), people: b.elderly, groundFloor: b.elderlyGround });
  const couples = Math.floor(b.adults / 2);
  for (let i = 0; i < couples; i++) members.push(newMember("couple", couples > 1 ? `Couple ${i + 1}` : "You and spouse"));
  if (b.adults % 2) members.push(newMember("man", "Adult"));
  if (b.kids) members.push({ ...newMember("child", b.kids > 1 ? "Children" : "Child"), people: b.kids });
  return {
    ...base,
    name: b.name ?? base.name, city: b.city, plotW: b.plotW, plotD: b.plotD, facing: b.facing,
    floors: b.floors, floorUse: b.floorUse, stilt: b.stilt, lift: b.lift,
    members: members.length ? members : base.members,
    bedrooms: b.bedrooms, bathrooms: b.bathrooms, attachedMaster: b.attachedMaster,
    kitchen: b.kitchen, dining: b.dining, drawingRoom: b.drawingRoom, mandir: b.puja, study: b.study, utility: b.utility, store: b.store,
    parking: b.parking, sitout: b.sitout, garden: b.garden, floorPlan: null,
    needs: { ...base.needs, wheelchair: b.wheelchair, wfh: b.study, elderly: base.needs.elderly || b.elderly > 0 },
    vastu: b.vastu ? (base.vastu === "none" ? "balanced" : base.vastu) : "none",
    style: b.style, loungeSeats:b.loungeSeats ?? base.loungeSeats, diningSeats:b.diningSeats ?? base.diningSeats,
    left: b.sideSetback ? "open" : base.left, right: b.sideSetback ? "open" : base.right,
  };
}

// ------------------------------------------------------------------ the written document
export type DocRows = [string, string][];
export type DocSection = { id: string; step: string; title: string; rows: DocRows; groups?: { title: string; rows: DocRows }[]; notes?: string[] };
export type Generated = { plans: Plan[]; report: GenReport };

const sqftOf = (wmm: number, dmm: number) => (wmm / MM_PER_FT) * (dmm / MM_PER_FT);
const fmt = (v: number) => Math.round(v).toLocaleString("en-IN");
const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const PARK = { none: "None", bike: "Two-wheelers only", car: "One car", "two-cars": "Two cars" } as const;
const NEIGHBOUR = { house: "A neighbouring house", open: "Open land", road: "A road", garden: "A garden" } as const;
const GUESTS = { often: "Often, so a guest room helps", sometimes: "Sometimes", rarely: "Rarely" } as const;
export const lakhs = (l: number) => (l >= 100 ? `₹${(l / 100).toFixed(2).replace(/\.?0+$/, "")} Cr` : `₹${l} L`);
const list = (xs: (string | 0 | false | undefined | null)[]) => (xs.filter(Boolean) as string[]).join(", ");
const yes = (b: boolean) => (b ? "Yes" : "No");
/** Lower-case the first letter for use mid-sentence, keeping names like Vastu, TV and G + 2. */
const lc = (t: string) => (/^(Vastu|TV|G\b|NBC|EV)/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
const budgetText = (r: Requirements) => `${lakhs(r.budget[0])} to ${r.budget[1] >= 300 ? "₹3 Cr or more" : lakhs(r.budget[1])}`;

/** Floors, walls, doors, windows, furniture and lights for the generated plans, at the city's rates. */
export function studioEstimate(plans: Plan[]) {
  const costs = plans.map((p) => costPlan(p));
  return { costs, total: costs.reduce((t, c) => t + c.total, 0) };
}

const neighbourNote = (r: Requirements, side: SideKey) => {
  const n = r.nFloors[side];
  const parts = [n ? (n === 1 ? "single storey" : `${n} storeys`) : "", r.overlooks.includes(side) ? "overlooks the plot" : ""].filter(Boolean);
  return parts.length ? `, ${parts.join(", ")}` : "";
};
const ROAD = (ft: number | null) => (ft == null ? "Not known yet" : `${ft} ft wide`);
const SETBACK = (mm: number | null, def: number, verified: boolean) =>
  mm == null ? `Not known yet (${def ? formatFtIn(def) : "none"} used as a planning default)` : `${formatFtIn(mm)}${verified ? ", checked against local rules" : ", as told by the client, not yet checked"}`;
const PARK_AT = { ground: "On the ground floor, beside the home", stilt: "The whole ground floor is parking (stilt), the home starts on the first floor", basement: "In a basement, reached by a car lift at the front" } as const;
const BED_SIZE = { queen: "Queen beds", king: "King beds", mixed: "A king bed in the master, queen beds elsewhere" } as const;

export function requirementsDoc(r: Requirements, g?: Generated | null): DocSection[] {
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  const h = household(r);
  const style = STYLES.find((s) => s.id === r.style);
  const sb = setbacks(r);
  const c = compass(r.facing);
  const plotSqft = sqftOf(r.plotW, r.plotD);
  const front = r.setbackMm.front ?? 0;
  const fw = r.plotW - 2 * sb.sideSetback, fd = r.plotD - sb.rearSetback - front;
  const provisional = r.setbackMm.front == null || r.setbackMm.side == null || r.setbackMm.rear == null || !r.setbackMm.verified;
  const fpSqft = sqftOf(fw, fd);
  const perFlat = flats ? " per flat" : "";
  // the floor the family put the mandir on is what the sheet states, not the preference they ticked earlier
  const mandirAt = customFloors(r) && r.floors > 1 ? r.floorPlan!.findIndex((f) => f.spaces.includes("puja")) : -1;
  const mandirWhere = list([mandirAt >= 0 ? `on the ${levelName(mandirAt).toLowerCase()}` : r.mandirPrefs.lowFloor && "on the ground or first floor", r.mandirPrefs.nothingAbove && "no toilet or bedroom above it", r.mandirPrefs.nearGarden && "next to a garden or sit-out"]);
  const ok = g && g.plans.length && g.report.ok ? g : null;

  const needsMeaning: DocRows = [
    r.needs.elderly && ["Elderly-friendly", "anti-skid floors in wet areas, grab bars in baths, gentle stair risers, good night lighting"],
    r.needs.childSafety && ["Child safety", "window grills, stair gates, rounded corners, sockets out of reach"],
    r.needs.wheelchair && ["Wheelchair access", "1000 mm doors, a ramp at the entrance, a step-free ground floor, a lift if there are floors above"],
    r.needs.wfh && ["Work from home", "a quiet study away from the living room, with good light and data points"],
    r.pets && ["Pets", "scratch-proof floors and a wash point near the entrance"],
  ].filter(Boolean) as DocRows;

  const s: DocSection[] = [
    {
      id: "project", step: "creating", title: "Project summary",
      rows: [
        ["Project", r.name.trim() || "Not named yet"],
        ["Type of work", `${CREATING[r.creating].label} (${lc(CREATING[r.creating].sub)})`],
        ["City", r.city],
        ["Building", `${floorLabel(r.floors)}${multi ? `, ${flats ? "a separate flat on each floor" : "one home over all floors"}` : ""}`],
        ["Household", `${h.type}, ${plural(h.total, "person", "people")}${h.help ? `, plus ${h.help} live-in help` : ""}`],
        ["Home size", `${r.bedrooms} bedrooms${perFlat}, ${r.bathrooms} bathrooms${perFlat}`],
        ["Budget", budgetText(r)],
        ["Move-in target", r.timeline],
      ],
      notes: r.creating === "new-house" ? undefined : ["The first design is drawn as a fresh layout on this plot. Existing walls can be traced in the studio from a drawing or photo."],
    },
    {
      id: "plot", step: "property", title: "Plot and site",
      rows: [
        ["Plot size", `${formatFtIn(r.plotW)} frontage × ${formatFtIn(r.plotD)} depth`],
        ["Plot area", `${fmt(plotSqft)} sq ft, ${fmt((r.plotW * r.plotD) / 1e6)} m², ${fmt(plotSqft / 9)} sq yd`],
        ["Road", `In front, on the ${SIDE_NAME[c.front]} side (${SIDE_NAME[c.front]}-facing plot)`],
        ["Road width", ROAD(r.roadFt)],
        ["Corner plot", r.corner == null ? "Not said" : yes(r.corner)],
        ["Left side", `${NEIGHBOUR[r.left]} (${SIDE_NAME[c.left]})${neighbourNote(r, "left")}`],
        ["Right side", `${NEIGHBOUR[r.right]} (${SIDE_NAME[c.right]})${neighbourNote(r, "right")}`],
        ["Rear", `${NEIGHBOUR[r.rear]} (${SIDE_NAME[c.rear]})${neighbourNote(r, "rear")}`],
        ...(([r.left, r.right, r.rear] as string[]).includes("open") ? [["Open land next door", r.openFuture === "unknown" ? "Not known whether it will stay open" : r.openFuture === "stays-open" ? "Expected to stay open" : "May be built on later, so it is not counted on for light"] as [string, string]] : []),
        ["Front setback", SETBACK(r.setbackMm.front, 0, r.setbackMm.verified)],
        ["Side setback", SETBACK(r.setbackMm.side, sb.sideSetback, r.setbackMm.verified)],
        ["Rear setback", SETBACK(r.setbackMm.rear, sb.rearSetback, r.setbackMm.verified)],
        ["Buildable footprint", `${provisional ? "Provisional: " : ""}about ${formatFtIn(fw)} × ${formatFtIn(fd)}, ${fmt(fpSqft)} sq ft (${Math.round((fpSqft / plotSqft) * 100)}% of the plot)`],
        ["Sunlight and air", daylight(r).text],
      ],
      notes: [provisional ? "The footprint is provisional. It uses planning defaults where the setbacks are not known, and no setback is taken as zero unless the client said so. Check the local bye-laws before approval." : "Setbacks as given by the client and checked against local rules."],
    },
    {
      id: "floors", step: "floors", title: "Floors and building",
      rows: [
        ["Floors", `${floorLabel(r.floors)} (${plural(r.floors, "floor")})`],
        ...(multi ? [["How floors are used", flats ? "A separate flat on each floor" : "One family home over all floors"] as [string, string]] : []),
        ...(flats ? [["Ground floor", r.stilt ? "Stilt parking, flats start on the first floor" : "A flat"] as [string, string]] : []),
        ...(customFloors(r) && multi ? [["Rooms on each floor", "Chosen floor by floor by the client"] as [string, string]] : []),
        ...(multi ? [["Staircase", "At the same place on every floor"] as [string, string], ["Lift", r.lift ? "Yes, beside the stair, stopping at every floor" : "No"] as [string, string]] : []),
        ...(!flats && (r.parking === "car" || r.parking === "two-cars") ? [["Where the cars go", PARK_AT[r.parkingAt]] as [string, string]] : []),
        ...(g?.report.parking?.cars ? [["Cars that fit", `About ${plural(g.report.parking.cars, "car")}`] as [string, string]] : []),
      ],
      groups: [
        { title: "What goes on each floor", rows: floorSummary(toBrief(r)).map((f) => [f.level, f.text] as [string, string]) },
        ...(flats ? [] : [{ title: "Bedrooms", rows: bedroomsByFloor(toBrief(r)).flatMap((f) => f.rooms.map((b) => [`${b.name}${multi ? ` (${f.level.toLowerCase()})` : ""}`, list([b.attached ? "attached bathroom" : "uses the common bathroom", b.dressing && "dressing area or walk-in wardrobe", b.balcony && "its own balcony", b.study && "a study table"])] as [string, string])) }]),
      ],
    },
    ...parkingSection(r, ok),
    ...basementSection(r, ok),
    {
      id: "family", step: "household", title: "Who lives here",
      rows: [
        ["Family type", h.type],
        ["People living together", `${h.total}${h.total ? `: ${list([h.elders && plural(h.elders, "elder"), h.adults && plural(h.adults, "adult"), h.children && plural(h.children, "child", "children")])}` : ""}`],
        ...(h.help ? [["Live-in help", `${h.help}, with a staff room${r.staffToilet === "own" ? " and its own toilet" : r.staffToilet === "shared" ? ", sharing a common toilet" : ""}${staffBelow(r) ? (lowerLevel(r) === "basement" ? (parkingLevel(r) === "basement" ? ", in the basement beside the cars" : ", in the basement") : ", on the stilt floor beside the cars") : ""}`] as [string, string]] : []),
        ["Guests stay over", GUESTS[r.guests]],
        ["Pets", yes(r.pets)],
        ["Bedrooms the family needs", `${suggestedBedrooms(r)}, one per couple, adult or elder unit and one per two children${r.guests === "often" ? ", plus a guest room" : ""}`],
      ],
      groups: [
        { title: "Family members", rows: r.members.map((m) => [m.label, `${MEMBER_KINDS[m.kind].sub}, ${plural(m.people, "person", "people")}${m.groundFloor && multi ? ", bedroom on the ground floor" : ""}`] as [string, string]) },
        ...(needsMeaning.length ? [{ title: "Special needs and what they mean in the design", rows: needsMeaning }] : []),
      ],
    },
    {
      id: "spaces", step: r.floors > 1 && r.floorUse === "flats" ? "spaces" : "perfloor", title: "Rooms and spaces",
      rows: [
        [`Bedrooms${perFlat}`, `${r.bedrooms}${r.attachedMaster ? ", master with attached bath" : ""}`],
        [`Bathrooms${perFlat}`, String(r.bathrooms)],
        ...(r.bedroomExtras.length ? [["Bedroom extras", r.bedroomExtras.join(", ")] as [string, string]] : []),
        ["Living", `${LIVING[r.livingType].label} (${lc(LIVING[r.livingType].sub)})`],
        ["Drawing room", r.drawingRoom || r.livingType === "formal" ? "Yes, for guests, apart from the family living" : "No"],
        ["Dining", r.dining ? (r.diningSeats ? `Yes, a table for ${r.diningSeats}` : "Yes, table size not given") : "No"],
        ...(r.drawingRoom || r.livingType === "formal" ? [["Drawing room seats", r.drawingSeats ? `${r.drawingSeats} guests` : "Not given"] as [string, string]] : []),
        ...(r.livingType === "family" ? [["Family lounge seats", r.loungeSeats ? `${r.loungeSeats} people` : "Not given"] as [string, string]] : []),
        ["Bed size", r.bedSize ? BED_SIZE[r.bedSize] : "Not given"],
        ...(r.gymUse.length ? [["Home gym is for", r.gymUse.join(", ")] as [string, string]] : []),
        ...(r.hallUse.length ? [["Hall is for", r.hallUse.join(", ")] as [string, string]] : []),
        ["Kitchen", `${KITCHEN[r.kitchen].label} (${lc(KITCHEN[r.kitchen].sub)})`],
        ["Kitchen must-haves", r.kitchenExtras.length ? r.kitchenExtras.join(", ") : "Nothing specific"],
        ["Mandir", r.mandir ? `${r.mandirKind === "dedicated" ? "A dedicated room" : "An integrated unit"}${mandirWhere ? `, ${mandirWhere}` : ""}` : "No"],
        ["Study", yes(r.study || r.needs.wfh)],
        ["Utility and wash", yes(r.utility || r.kitchen === "dual")],
        ["Store", yes(r.store)],
        ["Sit-out", yes(r.sitout)],
        ["Garden", [r.garden && "On the ground floor", ...(r.floorPlan ?? []).flatMap((f, li) => (li > 0 && f.spaces.includes("garden") ? [`Garden on the ${levelName(li).toLowerCase()}`] : [])), ...(r.floorPlan ?? []).flatMap((f, li) => (f.own ?? []).filter((n) => /garden|lawn|terrace|green/i.test(n)).map((n) => `${n} (${levelName(li).toLowerCase()})`)), ...(r.floorPlan?.some((f) => f.spaces.includes("terrace")) ? ["Terrace garden"] : [])].filter(Boolean).join("; ") || "No"],
        ["Parking", `${PARK[r.parking]}${r.ev && r.parking !== "none" ? ", with an EV charging point" : ""}`],
        ...(r.customSpaces.length ? [["Also wanted", r.customSpaces.join(", ")] as [string, string]] : []),
      ],
    },
    {
      id: "connections", step: "connections", title: "How spaces connect",
      rows: r.connections.length ? r.connections.map((x) => [x.a, `${HOW[x.how]} ${x.b.toLowerCase()}`]) : [["Preferences", "None given"]],
    },
    {
      id: "look", step: "style", title: "Look and feel",
      rows: [
        ["Interior style", style ? `${style.name}: ${style.blurb.toLowerCase()}` : r.style],
        ["Outside look", r.facade],
        ...(r.facadeLikes.length ? [["Outside materials liked", r.facadeLikes.join(", ")] as [string, string]] : []),
        ["Main flooring", r.flooring],
      ],
    },
    {
      id: "vastu", step: "vastu", title: "Vastu and priorities",
      rows: [
        ["Vastu", `${VASTU[r.vastu].label} (${lc(VASTU[r.vastu].sub)})`],
        ...(r.vastuNotes.trim() ? [["Vastu notes", r.vastuNotes.trim()] as [string, string]] : []),
        ["Also important", r.prefs.length ? r.prefs.join(", ") : "Nothing else"],
        ["Top priorities", r.priorities.length ? r.priorities.join(", ") : "Not chosen"],
      ],
    },
    {
      id: "budget", step: "budget", title: "Budget and timeline",
      rows: [
        ["Budget", budgetText(r)],
        ...(r.budgetTarget ? [["Target to stay near", lakhs(r.budgetTarget)] as [string, string]] : []),
        ["Budget covers", r.include.length ? r.include.join(", ") : "Not said"],
        ["Move-in target", r.timeline],
      ],
    },
  ];

  if (ok) {
    const built = ok.plans.map((p) => p.rooms.filter((x) => x.kind !== "garden").reduce((t, x) => t + sqftOf(x.w, x.h), 0));
    s.push({
      id: "schedule", step: "review", title: "Room schedule of the generated design",
      rows: [["Total built-up", `${fmt(built.reduce((a, b) => a + b, 0))} sq ft over ${plural(ok.plans.length, "floor")}`]],
      groups: ok.plans.map((p, i) => ({
        title: `${ok.plans.length > 1 ? levelName(p.level ?? i) : "Floor plan"}, ${fmt(built[i])} sq ft`,
        rows: [
          ...p.rooms.filter((x) => x.kind !== "passage" && x.kind !== "garden").map((x) => [x.name, `${formatFtIn(x.w)} × ${formatFtIn(x.h)}, ${fmt(sqftOf(x.w, x.h))} sq ft`] as [string, string]),
          ...(() => { const open = p.rooms.filter((x) => x.kind === "garden"); return open.length ? [["Open space", `${fmt(open.reduce((t, x) => t + sqftOf(x.w, x.h), 0))} sq ft: ${open.map((x) => x.name).join(", ")}`] as [string, string]] : []; })(),
        ],
      })),
    });
    s.push({
      id: "checks", step: "review", title: "Checks on the generated design",
      rows: [
        ...ok.report.checks.map((x) => [x.ok ? "Passed" : "Not met", `${x.label.replace(/^[^·]+· /, "")}: ${x.detail}`] as [string, string]),
        ...ok.report.vastu.map((v) => [v.ok ? "Vastu met" : "Vastu not met", v.label] as [string, string]),
      ],
      notes: ok.report.warnings.length ? ok.report.warnings : undefined,
    });
    const est = studioEstimate(ok.plans);
    s.push({
      id: "estimate", step: "budget", title: "Studio estimate",
      rows: [
        ...est.costs.map((x, i) => [ok.plans.length > 1 ? levelName(ok.plans[i].level ?? i) : "Floor plan", formatINR(x.total)] as [string, string]),
        ["Total incl. 18% GST", formatINR(est.total)],
      ],
      notes: [`Covers floors, wall finishes, skirting, doors, windows, kitchen counter, furniture and lights at ${r.city} rates (${est.costs[0]?.source ?? "rate card"}${est.costs[0]?.updated ? `, ${est.costs[0].updated}` : ""}). It does not include the structure, approvals or appliances.`],
    });
  }

  const confirm = [
    r.connections.length && "Check the plan against the space connections listed above.",
    r.mandir && r.mandirPrefs.nothingAbove && multi && !flats && "Confirm nothing sits above the mandir on the upper floor.",
    h.help && "Add a staff room with its own toilet for live-in help.",
    r.kitchen === "dual" && "The utility is planned as the wet kitchen. Confirm its size.",
    r.kitchen === "convertible" && "Choose the sliding partition between the kitchen and dining.",
    r.livingType === "double" && "A double-height living room uses floor area on the floor above. Confirm where.",
    r.bedroomExtras.length && `Fit the bedroom extras: ${r.bedroomExtras.join(", ").toLowerCase()}.`,
    r.customSpaces.length && `Place the extra spaces: ${r.customSpaces.join(", ").toLowerCase()}.`,
    r.ev && r.parking !== "none" && "Plan a separate electric circuit for the EV charger.",
    r.facade !== "Architect decides" && `Draw the outside as ${r.facade.toLowerCase()}.`,
  ].filter(Boolean) as string[];
  s.push(...reviewSections(r, g, confirm));
  if (r.notes.trim()) s.push({ id: "notes", step: "budget", title: "Client's notes", rows: [], notes: [r.notes.trim()] });
  // only what the client asked for: rows that say no, none or not given are left out
  return s.map((x) => ({ ...x, rows: wanted(x.rows), groups: x.groups?.map((gr) => ({ ...gr, rows: wanted(gr.rows) })).filter((gr) => gr.rows.length) })).filter((x) => x.rows.length || x.groups?.length || x.notes?.length);
}

const FILLER = /^(No|None|None given|Not given|Not said|Nothing specific|Nothing else|Not chosen|Nothing)$/;
const wanted = (rows: DocRows): DocRows => rows.filter(([, v]) => !FILLER.test(v.trim()));

/** Where the cars go, how they get in, each parking area with its size and the cars it holds, and what else shares that level. */
function parkingSection(r: Requirements, g: Generated | null): DocSection[] {
  const flats = r.floors > 1 && r.floorUse === "flats";
  if (flats || r.parking === "none") return [];
  if (r.parking === "bike") return [{ id: "parking", step: "floors", title: "Parking plan", rows: [["Parking", "Two-wheelers in a porch at the front"], ...(r.ev ? [["EV charging", "A charging point by the porch, on its own circuit"] as [string, string]] : [])] }];
  const p = g?.report.parking;
  const lvl = parkingLevel(r);
  const levelPlan = g?.plans.find((x) => x.level === (lvl === "basement" ? -1 : 0));
  const LIFT = levelPlan?.rooms.find((x) => /car lift/i.test(x.name)) ?? g?.plans.find((x) => x.level === 0)?.rooms.find((x) => /car lift|drive-in/i.test(x.name));
  const others = lvl ? (levelPlan?.rooms ?? []).filter((x) => x.kind !== "porch" && x.kind !== "passage" && x.kind !== "garden" && x.kind !== "balcony").map((x) => x.name) : [];
  const rows: DocRows = [
    ["Cars wanted", `${PARK[r.parking]}${r.ev ? ", with an EV charging point" : ""}`],
    ["Where", lvl === "basement" ? "In a basement under the house" : lvl === "stilt" ? "The whole ground floor is stilt parking, the home starts on the first floor" : "In a porch on the ground floor, at the front"],
    ...(p?.cars ? [["Cars that fit", `About ${plural(p.cars, "car")}${p.bays?.some((b) => b.cars > 1 && Math.min(b.w, b.h) < 5200) ? ", some one behind another" : ""}`] as [string, string]] : []),
    ["Getting in", lvl === "basement" ? `A car lift at the front${LIFT ? `, ${formatFtIn(LIFT.w)} × ${formatFtIn(LIFT.h)}` : ""}. A ramp instead needs about 8 m to 10 m of the plot` : lvl === "stilt" ? `Drive straight in from the road${LIFT ? ` through a ${formatFtIn(Math.min(LIFT.w, LIFT.h))} wide drive-in` : ""}` : "Through the gate into the porch"],
    ...(r.roadFt != null ? [["Road in front", `${r.roadFt} ft wide${r.roadFt <= 20 ? ", so the gate needs to be wide for turning in" : ""}`] as [string, string]] : []),
    ...(staffBelow(r) ? [["Staff room", p?.staff === "same" ? `On this level with its toilet, in the space the cars don't need. Still ${plural(p.cars, "car")}` : p?.staff === "fewer" ? `On this level, but about ${plural(p.cars, "car")} fit instead of ${p.carsWithout}` : p?.staff === "none" ? "Wanted on this level, but there is no room beside the cars" : "On this level, with its toilet"] as [string, string]] : []),
    ...(others.length ? [["Also on this level", others.join(", ")] as [string, string]] : []),
    ...(r.ev ? [["EV charging", "A charging point by the parking, on its own circuit"] as [string, string]] : []),
  ];
  const bays = (p?.bays ?? []).filter((b) => b.cars > 0 || lvl);
  return [{
    id: "parking", step: "floors", title: "Parking plan", rows,
    groups: bays.length ? [{ title: "Parking areas in the plan", rows: bays.map((b) => [b.name, `${formatFtIn(b.w)} × ${formatFtIn(b.h)}${lvl === "stilt" ? `, about ${plural(b.cars, "car")}` : ""}`] as [string, string]) }] : undefined,
    notes: [
      lvl === "basement" ? "Basement depth, waterproofing, retaining walls and a sump pump need a structural engineer's design." : "",
      "A car takes about 2.6 m × 5.2 m with room to open the doors.",
    ].filter(Boolean),
  }];
}

/** The basement: how you get down, and every room on it with its size (stair, lift, water tank, staff room…). */
function basementSection(r: Requirements, g: Generated | null): DocSection[] {
  const base = g?.plans.find((x) => x.level === -1);
  if (!base && lowerLevel(r) !== "basement") return [];
  const cars = parkingLevel(r) === "basement";
  const rows: DocRows = [
    ["Why", cars ? "Parking for the cars, with the services and storage beside them" : "Services, water storage and storage under the house"],
    ["Getting down", `The stair${r.lift && r.floors > 1 ? " and lift" : ""} from the house${cars ? "; cars by the car lift at the front" : ""}`],
    ...(staffBelow(r) ? [["Staff quarters", "A staff room with its own toilet"] as [string, string]] : []),
    ["Water", "An underground water tank (sump) with the pump room beside it, feeding the overhead tank"],
  ];
  const rooms = (base?.rooms ?? []).filter((x) => x.kind !== "garden").map((x) => [x.name, `${formatFtIn(x.w)} × ${formatFtIn(x.h)}`] as [string, string]);
  return [{
    id: "basement", step: "floors", title: "Basement plan", rows,
    groups: rooms.length ? [{ title: "Rooms in the basement", rows: rooms }] : undefined,
    notes: ["Basement depth, waterproofing, retaining walls, ventilation and a sump pump need a structural engineer's design."],
  }];
}

const WIDTH = 76;
const wrap = (text: string, width: number) => {
  const out: string[] = []; let line = "";
  for (const w of text.split(/\s+/)) {
    if (line && (line + " " + w).length > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out.length ? out : [""];
};

/** The requirements as a plain-text document: a title block, then one numbered section each. */
export function requirementsText(r: Requirements, opts: { generated?: Generated | null; date?: Date } = {}) {
  const sections = requirementsDoc(r, opts.generated).filter((s) => s.id !== "assumptions");
  const date = (opts.date ?? new Date()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const title = r.name.trim() || "Home requirements";
  const centre = (t: string) => " ".repeat(Math.max(0, Math.floor((WIDTH - t.length) / 2))) + t;
  const L: string[] = [
    "═".repeat(WIDTH),
    centre("NIGHTINGALE · DESIGN BRIEF"),
    "",
    centre(title.toUpperCase()),
    centre(`${CREATING[r.creating].label} · ${floorLabel(r.floors)} · ${r.city}`),
    centre(`Prepared ${date}`),
    "═".repeat(WIDTH),
    "",
  ];
  const KEY = 26;
  const rows = (rs: DocRows, indent: string) => {
    const width = WIDTH - indent.length - KEY - 1;
    for (const [k, v] of rs) {
      const lines = wrap(v, width);
      if (k.length + 2 > KEY) { L.push(`${indent}${k}`); L.push(`${indent}${" ".repeat(KEY)} ${lines[0]}`); }
      else L.push(`${indent}${k} ${".".repeat(KEY - k.length - 1)} ${lines[0]}`);
      for (const more of lines.slice(1)) L.push(`${indent}${" ".repeat(KEY)} ${more}`);
    }
  };
  sections.forEach((s, i) => {
    L.push(`${String(i + 1).padStart(2, "0")}  ${s.title.toUpperCase()}`, "─".repeat(WIDTH));
    rows(s.rows, "  ");
    for (const g of s.groups ?? []) {
      if (!g.rows.length) continue;
      L.push("", `  ${g.title}`);
      rows(g.rows, "    ");
    }
    if (s.notes?.length && (s.rows.length || s.groups?.length)) L.push("");
    for (const note of s.notes ?? []) for (const [j, line] of wrap(note, WIDTH - 6).entries()) L.push(`  ${j ? "  " : "• "}${line}`);
    L.push("");
  });
  L.push("─".repeat(WIDTH), ...wrap("Made with Nightingale. Rooms follow NBC 2016 minimum sizes. Check local bye-laws for setbacks, coverage and height before approval.", WIDTH), "");
  return L.join("\n");
}

export function requirementsFileName(r: Requirements, ext: "txt" | "html" = "txt") {
  const base = (r.name.trim() || "home").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "home";
  return `${base}-requirements.${ext}`;
}

/** Save the text as a .txt file in the browser. */
export function downloadText(text: string, fileName: string, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

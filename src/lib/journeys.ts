/**
 * Walk the house before anyone lives in it.
 *
 * A plan can satisfy every room in the brief, meet NBC, pass Vastu, tile the plot exactly — and still
 * be a bad house, because the only way to the kitchen with the shopping is through the drawing room,
 * or a child's trip to the bathroom at night crosses their parents' bedroom. None of that shows up in
 * a room schedule. It shows up the first week someone lives there.
 *
 * So instead of asserting "zone the floor: public at the front, private behind", which a model can
 * agree with and still get wrong, this walks the actual journeys a household makes and reports the
 * ones that go somewhere they should not. Every check here runs on the built geometry, through real
 * doors, so it is as true of a plan the design layer sent back as of one the engine drew itself.
 */
import {
  isOutdoor, isUnbuilt, walkBetween,
  type Plan, type Room, type RoomKind,
} from "./plan";
// a type-only import is erased at build time, so this never becomes a runtime cycle with generator.ts
import type { HomeBrief } from "./generator";

/** The same floor names the rest of the drawings use, kept local to avoid importing a value here. */
const levelName = (li: number) =>
  li < 0 ? "Basement" : ["Ground floor", "First floor", "Second floor", "Third floor", "Fourth floor"][li] ?? `Floor ${li}`;

/** A room this journey starts or ends at. */
type Pick_ = { kind?: RoomKind | RoomKind[]; name?: RegExp; entrance?: boolean; arrival?: boolean };

export type Journey = {
  id: string;
  /** What someone is actually doing, in their words — this is what the report says. */
  label: string;
  from: Pick_;
  to: Pick_;
  /** Rooms this trip must not pass through on the way. */
  avoid: RoomKind[];
  /** …and rooms it must not pass through, by name, for the ones kind cannot express. */
  avoidName?: RegExp;
  /** How many rooms it is reasonable to cross between the two ends. */
  cross?: number;
  /** Only check this journey when the brief says it applies. */
  when?: (b: HomeBrief) => boolean;
};

const PRIVATE: RoomKind[] = ["bedroom", "toilet", "wash"];
const SERVICE: RoomKind[] = ["kitchen", "utility", "store", "wash"];

/**
 * The trips worth checking. Each one is a thing a real household does, not an abstract adjacency:
 * the point of writing them this way is that when one fails, the report says what the family would
 * actually experience rather than naming a rule.
 */
export const JOURNEYS: Journey[] = [
  {
    id: "guest-in",
    label: "a guest arriving walks to the drawing room",
    from: { entrance: true },
    to: { kind: "living", name: /drawing/i },
    avoid: [...PRIVATE, "kitchen", "utility"],
    cross: 2,
  },
  {
    id: "guest-loo",
    label: "a guest finds a toilet without passing a bedroom door",
    from: { kind: "living" },
    to: { kind: "toilet" },
    avoid: ["bedroom"],
    cross: 2,
  },
  {
    id: "shopping",
    label: "the shopping comes in from the car and reaches the kitchen",
    from: { arrival: true },
    to: { kind: "kitchen" },
    avoid: ["bedroom", "toilet"],
    avoidName: /drawing/i,
    cross: 3,
  },
  {
    id: "cook-serve",
    label: "food goes from the kitchen to the table",
    from: { kind: "kitchen" },
    to: { kind: "dining" },
    avoid: [...PRIVATE, "store", "stair"],
    cross: 1,
  },
  {
    id: "night-loo",
    label: "someone reaches a toilet at night without crossing another bedroom",
    from: { kind: "bedroom" },
    to: { kind: "toilet" },
    avoid: ["kitchen", "dining"],
    cross: 2,
  },
  {
    id: "puja",
    label: "the family reaches the mandir without walking past a bathroom",
    from: { arrival: true },
    to: { kind: "puja" },
    avoid: ["toilet", "wash", "bedroom"],
    cross: 3,
    when: (b) => !!b.puja,
  },
  {
    id: "laundry",
    label: "washing goes from the utility out to the line without crossing the living room",
    from: { kind: "utility" },
    to: { kind: ["balcony", "sitout", "garden"] },
    avoid: ["living", "dining", "bedroom"],
    cross: 2,
    when: (b) => !!b.utility,
  },
  {
    id: "staff",
    label: "help reaches the service rooms without going through the family's rooms",
    from: { arrival: true },
    to: { kind: SERVICE },
    avoid: ["bedroom"],
    avoidName: /drawing/i,
    cross: 3,
    when: (b) => /staff|help|servant|maid/i.test(JSON.stringify(b.client ?? {})),
  },
];

const kindsOf = (p: Pick_): RoomKind[] => (p.kind === undefined ? [] : Array.isArray(p.kind) ? p.kind : [p.kind]);

/** Where a trip starts on this floor: the front door downstairs, the stair landing upstairs. */
function arrivalRoom(plan: Plan): Room | undefined {
  const entry = plan.openings.find((o) => o.entrance)?.roomId;
  return plan.rooms.find((r) => r.id === entry) ?? plan.rooms.find((r) => r.kind === "stair") ?? plan.rooms.find((r) => r.kind === "passage");
}

function matches(plan: Plan, p: Pick_): Room[] {
  if (p.entrance || p.arrival) {
    const a = arrivalRoom(plan);
    return a ? [a] : [];
  }
  const kinds = kindsOf(p);
  let rooms = plan.rooms.filter((r) => !isUnbuilt(r));
  if (kinds.length) rooms = rooms.filter((r) => kinds.includes(r.kind));
  // a name is a preference, not a filter: if the house has no "Drawing room", the living room will do
  if (p.name) {
    const named = rooms.filter((r) => p.name!.test(r.name));
    if (named.length) return named;
  }
  return rooms;
}

export type JourneyProblem = { floor: number; id: string; text: string };

/**
 * Walk every journey that applies on every floor and report the ones that go wrong. A journey that
 * cannot be made at all on a floor that has both ends is the worst case; one that can be made but
 * crosses somewhere private is the common one.
 */
export function journeyProblems(plans: Plan[], brief: HomeBrief): JourneyProblem[] {
  const out: JourneyProblem[] = [];
  for (const plan of plans) {
    const li = plan.level ?? 0;
    const floor = levelName(li);
    for (const j of JOURNEYS) {
      if (j.when && !j.when(brief)) continue;
      const starts = matches(plan, j.from), ends = matches(plan, j.to);
      if (!starts.length || !ends.length) continue;
      for (const a of starts) {
        // The family uses whichever end works, so a journey is only wrong when NO end works. Judge every
        // one of them, prefer a trip that keeps out of the rooms it should, and fall back to the shortest
        // only to say what is wrong. Picking the nearest first would fail a floor that has a perfectly
        // good second toilet, which is a complaint about the checker rather than about the house.
        const bad = (path: Room[]) => {
          const middle = path.slice(1, -1);
          const through = middle.find((r) => j.avoid.includes(r.kind) || (j.avoidName && j.avoidName.test(r.name)));
          if (through) return { through, long: false as const };
          if (j.cross !== undefined && middle.length > j.cross) return { through: undefined, long: true as const };
          return null;
        };
        let best: Room[] | null = null, clean = false;
        for (const b of ends) {
          if (b.id === a.id) { best = [a]; clean = true; break; }
          const w = walkBetween(plan, a.id, b.id);
          if (!w) continue;
          if (!bad(w)) { best = w; clean = true; break; }
          if (!best || w.length < best.length) best = w;
        }
        if (clean) continue;
        if (!best) {
          out.push({ floor: li, id: j.id, text: `${floor}: ${j.label} — there is no way through at all from ${a.name}` });
          continue;
        }
        const middle = best.slice(1, -1);
        const through = middle.find((r) => j.avoid.includes(r.kind) || (j.avoidName && j.avoidName.test(r.name)));
        if (through) {
          out.push({ floor: li, id: j.id, text: `${floor}: ${j.label} — but the way there goes through the ${through.name.toLowerCase()}` });
          continue;
        }
        if (j.cross !== undefined && middle.length > j.cross) {
          const via = middle.map((r) => r.name.toLowerCase()).join(", then the ");
          out.push({ floor: li, id: j.id, text: `${floor}: ${j.label} — but it takes ${middle.length} rooms to get there, through the ${via}` });
        }
      }
    }
  }
  // one line per kind of problem per floor: the family does not need to hear it five times
  const seen = new Set<string>();
  return out.filter((p) => { const k = `${p.floor}:${p.id}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
}

/**
 * The elevation has to be the building. A balcony drawn on the front must be a balcony you can stand
 * on, glass must be in front of a room that wants daylight, and a screen belongs on the side the sun
 * is actually a problem. Without this, a facade is free to be a picture of a different house — which
 * is exactly the failure the client spotted in the drawings an image model made.
 */
export function facadeProblems(
  elements: { t: string; x0?: number; x1?: number; from: number; to: number }[],
  plans: Plan[],
  facing: Plan["facing"],
): string[] {
  const out: string[] = [];
  const byLevel = new Map(plans.map((p) => [p.level ?? 0, p]));
  // the frontage runs left to right as seen from the road, so which plan axis that is depends on facing
  const alongFront = (p: Plan, r: Room): [number, number] => {
    const fp = p.footprint!;
    return facing === "n" || facing === "s"
      ? [(r.x - fp.x) / fp.w, (r.x + r.w - fp.x) / fp.w]
      : [(r.y - fp.y) / fp.h, (r.y + r.h - fp.y) / fp.h];
  };
  const overlaps = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.04;

  for (const e of elements) {
    if (e.x0 === undefined || e.x1 === undefined) continue;
    const span: [number, number] = [e.x0, e.x1];
    for (let f = e.from; f <= e.to; f++) {
      const plan = byLevel.get(f);
      if (!plan?.footprint) continue;
      const here = plan.rooms.filter((r) => overlaps(alongFront(plan, r), span));
      if (!here.length) continue;
      if (e.t === "balcony") {
        const real = here.some((r) => isOutdoor(r) && !isUnbuilt(r) && Math.min(r.w, r.h) >= 900);
        if (!real) out.push(`${levelName(f)}: a balcony is drawn on the front but there is nothing behind it to step out from — ${here.map((r) => r.name).slice(0, 2).join(", ")}`);
      } else if (e.t === "glass") {
        const shy = here.filter((r) => r.kind === "toilet" || r.kind === "wash" || r.kind === "store");
        const habitable = here.some((r) => ["living", "dining", "bedroom", "kitchen", "study", "office"].includes(r.kind));
        if (shy.length && !habitable) out.push(`${levelName(f)}: a glass wall is drawn in front of the ${shy[0].name.toLowerCase()}`);
      }
    }
  }
  if (facing === "n" && elements.some((e) => e.t === "screen"))
    out.push("the front faces north and takes no direct sun, so a sun screen on it shades nothing");
  return out.slice(0, 8);
}

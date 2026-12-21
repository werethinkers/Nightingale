// The final check before the brief: what contradicts itself, what is still missing, and what a professional
// must verify. Each check asks one plain question with ready answers; an answer changes the requirements it
// touches and is kept in a log, so the brief shows what was decided and what is still open.
// Nothing here is assumed for the client: a missing fact stays missing until they answer it.
import { MAX_FLOORS, SPACE_LABEL, bedroomsByFloor, floorSpecs, levelName, type FloorSpec, type SpaceKey } from "./generator";
import {
  KITCHEN, LIVING, SPACE_CONN_NAME, VASTU, amenityFloor, lakhs, applyFix, customFloors, household, lowerLevel, parkingLevel, setParkingAt, staffBelow, syncFloorPlan, toBrief,
  type DocRows, type DocSection, type Generated, type MandirAbove, type Member, type Requirements, type SideKey,
} from "./requirements";
import { STYLES } from "./styles";
import { contradictions, rechecksFor } from "./contradictions";
import { costPlan } from "./cost";
import { isUnbuilt } from "./plan";

export type IssueKind = "conflict" | "missing" | "verify";
export type Choice = { id: string; label: string; apply?: (r: Requirements) => Requirements; goTo?: string };
export type Issue = {
  id: string; kind: IssueKind; severity: "high" | "medium" | "low";
  /** What this is about, in a few words. */
  title: string;
  /** The question to the client. */
  question: string;
  /** Why the answer matters for the design. */
  why: string;
  /** What changes with the answer. */
  affects: string[];
  /** True when the first concept should not be drawn until this is settled. */
  blocks: boolean;
  choices: Choice[];
  /** The client's answer, if they gave one ("later" when they will confirm later). */
  answer?: string;
  /** For a question asked a second time in other words: what they said the first time, so a different
   *  answer is logged as the change it is instead of quietly replacing the old one. */
  was?: string;
};

const LATER: Choice = { id: "later", label: "I'll confirm later" };
const SIDE_LABEL: Record<SideKey, string> = { left: "left", right: "right", rear: "rear" };
export const MANDIR_ABOVE: Record<Exclude<MandirAbove, "undecided">, { label: string; sub: string }> = {
  "open-sky": { label: "Open to the sky", sub: "Nothing at all above it, not even a terrace" },
  "own-roof": { label: "Only its own roof", sub: "A roof over the mandir, but no floor or terrace use above" },
  "no-rooms": { label: "No rooms above", sub: "A terrace, store or open area above is fine, no bedroom or toilet" },
  custom: { label: "Our own rule", sub: "The family has a specific requirement" },
};

/** The floors as planned now: the client's own split, or what is planned automatically. */
export const planOf = (r: Requirements): FloorSpec[] => (customFloors(r) ? r.floorPlan! : floorSpecs(toBrief(r)));
const floorOf = (plan: FloorSpec[], k: SpaceKey) => plan.findIndex((f) => f.spaces.includes(k));
const editPlan = (r: Requirements, fn: (plan: FloorSpec[]) => FloorSpec[]) => syncFloorPlan({ ...r, floorPlan: fn((customFloors(r) ? r.floorPlan! : floorSpecs({ ...toBrief(r), custom: undefined })).map((f) => ({ ...f, spaces: [...f.spaces] }))) });
const moveSpace = (r: Requirements, k: SpaceKey, to: number) => editPlan(r, (p) => p.map((f, i) => ({ ...f, spaces: i === to ? [...new Set([...f.spaces, k])] : f.spaces.filter((x) => x !== k) })));
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

// ------------------------------------------------------------------ who sleeps where
export type BedSlot = { key: string; li: number; i: number; name: string; type: string; floor: string };
/** Every bedroom in the plan, with a key that names it ("floor:index"). */
export function bedSlots(r: Requirements): BedSlot[] {
  if (r.floors > 1 && r.floorUse === "flats") return [];
  return bedroomsByFloor(toBrief(r)).flatMap((f, li) => f.rooms.map((b, i) => ({ key: `${li}:${i}`, li, i, name: b.name, type: b.type, floor: f.level })));
}
/** The family members who need a bed of their own (live-in help sleeps in the staff room). */
export const sleepers = (r: Requirements): Member[] => r.members.filter((m) => m.kind !== "help");

/** A sensible arrangement to offer: elders on the lowest floor in a parents' room, couples in the master and
 *  regular bedrooms, children in the kids' rooms, a guest room only when nothing else is free.
 *  It is only a suggestion until the client accepts it. */
export function suggestSleeps(r: Requirements): Record<string, string> {
  const slots = bedSlots(r);
  const free = [...slots];
  const out: Record<string, string> = {};
  const take = (pred: (s: BedSlot) => boolean, lowFirst: boolean) => {
    const pool = free.filter(pred).sort((a, b) => (lowFirst ? a.li - b.li : 0));
    const s = pool[0];
    if (s) free.splice(free.indexOf(s), 1);
    return s;
  };
  // elders first into a parents' room; the couples, the children, then anyone else; a lone grandparent only gets
  // a parents' room or a bedroom low in the house, so they are never quietly put up the stairs or in the guest room
  const order: Member["kind"][] = ["elders", "couple", "child", "grandparent", "man", "woman"];
  for (const kind of order) for (const m of sleepers(r).filter((x) => x.kind === kind)) {
    if (r.sleeps[m.id]) { const s = free.find((x) => x.key === r.sleeps[m.id]); if (s) free.splice(free.indexOf(s), 1); out[m.id] = r.sleeps[m.id]; continue; }
    const elder = kind === "elders" || kind === "grandparent";
    const s = kind === "elders" ? take((x) => x.type === "parents", true) ?? take((x) => x.type === "bedroom" && x.li <= 1, true)
      : elder ? take((x) => (x.type === "parents" || x.type === "bedroom") && x.li <= (r.lift ? 9 : 0), true)
      : kind === "couple" ? take((x) => x.type === "master", false) ?? take((x) => x.type === "bedroom" || x.type === "parents", false)
      : kind === "child" ? take((x) => x.type === "kids", false) ?? take((x) => x.type === "bedroom", false)
      : take((x) => x.type === "bedroom" || x.type === "kids", false);
    if (s) out[m.id] = s.key;
  }
  return out;
}

// ------------------------------------------------------------------ the checks
export function reviewIssues(r: Requirements, gen?: Generated | null): Issue[] {
  const out: Issue[] = [];
  const add = (i: Omit<Issue, "answer">) => out.push({ ...i, answer: r.resolved[i.id] });
  const flats = r.floors > 1 && r.floorUse === "flats";
  const plan = planOf(r);
  const h = household(r);
  const hasSpace = (k: SpaceKey) => floorOf(plan, k) >= 0;
  const elders = r.members.filter((m) => m.kind === "elders" || m.kind === "grandparent");

  // ---- the plan doesn't fit the plot ----
  if (gen && (!gen.plans.length || !gen.report.ok)) {
    const full = (gen.report.floorFit ?? []).flatMap((f, li) => (f === "full" ? [levelName(li).toLowerCase()] : []));
    const fixes = (gen.report.fixes ?? []).slice(0, 3).map((f, i) => ({ id: `fix${i}`, label: f.label, apply: (x: Requirements) => applyFix(x, f.fix) }));
    const failed = gen.report.checks.filter((c) => !c.ok && !c.soft);
    if (full.length || gen.report.errors.length || !failed.length) add({
      id: "fit", kind: "conflict", severity: "high", title: "Rooms don't fit the plot",
      question: `${full.length ? `The ${full.join(" and ")} ${full.length > 1 ? "are" : "is"} too full, even with every room at its smallest legal size.` : "The rooms you asked for need more space than the plot gives."} Which change would you accept?`,
      why: "A plan can only be drawn once everything fits inside the buildable area. Setbacks stay as the law requires; the change has to come from the rooms or the floors.",
      affects: ["Floor allocation", "Room sizes", "Cost"], blocks: true,
      choices: [...fixes, ...(fixes.length ? [] : [{ id: "floors", label: "Move or take off a room on the Plan each floor screen", goTo: "perfloor" }]), { id: "check", label: "My plot size or setbacks may be wrong", goTo: "property" }],
    });
    // every floor fits, but one rule on the drawing failed: name it, and don't call it a fit problem
    else add({
      id: "fit", kind: "conflict", severity: "medium", title: "One check on the plan failed",
      question: `Every floor fits, but this check failed: ${failed.map((c) => `${c.label} (${c.detail})`).join("; ")}. How should I handle it?`,
      why: "The architect can fix a check like this on the drawing without changing the rooms you asked for.",
      affects: ["Floor plan"], blocks: false,
      choices: [...fixes, { id: "architect", label: "Let the architect fix it on the drawing" }, { id: "later", label: "I'll look at it later" }],
    });
  }

  // ---- rooms planned smaller than usual so that everything fits ----
  const smaller = gen?.report.advice?.find((a) => a.id === "smaller");
  if (gen && smaller && gen.report.shrunk?.length) {
    const rows = gen.report.shrunk;
    const ft = (m: number) => Math.round(m * 10.7639);
    const total = rows.reduce((t, x) => t + ft(x.usual) - ft(x.now), 0);
    add({
      id: "smaller", kind: "conflict", severity: "medium", title: "Smaller rooms to fit everything",
      question: `${smaller.label}, by ${total} sq ft in all. ${rows.slice(0, 4).map((x) => `${x.name} (${levelName(x.li).toLowerCase()}) ${ft(x.usual)} to ${ft(x.now)} sq ft`).join(", ")}${rows.length > 4 ? `, and ${rows.length - 4} more` : ""}. Should I apply the smaller sizes?`,
      why: "Every room stays above the legal minimum. The other choices keep the usual sizes by moving or adding rooms instead.",
      affects: ["Room sizes", "Floor allocation"], blocks: true,
      choices: smaller.fixes.slice(0, 3).map((f, i) => ({ id: i ? `fix${i}` : "apply", label: f.label, apply: (x: Requirements) => applyFix(x, f.fix) })),
    });
  }

  // ---- mandir ----
  if (r.mandir && !flats) {
    const at = floorOf(plan, "puja");
    if (r.floors > 2 && r.mandirPrefs.lowFloor && at >= 2) add({
      id: "mandir-floor", kind: "conflict", severity: "high", title: "Mandir floor",
      question: `You asked for the mandir on the ground or first floor, but it is on the ${levelName(at).toLowerCase()}. Which should I keep?`,
      why: "The mandir's floor decides the protected zone above it and what can be planned on the floors over it.",
      affects: ["Floor allocation", "Vertical restrictions", "Mandir and garden link"], blocks: true,
      choices: [
        { id: "ground", label: "Move the mandir to the ground floor", apply: (x) => moveSpace(x, "puja", 0) },
        { id: "first", label: "Move the mandir to the first floor", apply: (x) => moveSpace(x, "puja", 1) },
        { id: "allow", label: `Allow it on the ${levelName(at).toLowerCase()}`, apply: (x) => ({ ...x, mandirPrefs: { ...x.mandirPrefs, lowFloor: false } }) },
        { id: "later", label: "I need to confirm with my family" },
      ],
    });
    if (r.floors > 1 && r.mandirAbove === "undecided") add({
      id: "mandir-above", kind: "missing", severity: "high", title: "What sits above the mandir",
      question: "What may sit above the mandir?",
      why: "This fixes a column of the building that stays clear on every floor above, and whether the roof over it can hold a terrace or solar panels.",
      affects: ["Upper-floor plans", "Roof and terrace", "Plumbing routes"], blocks: true,
      choices: (Object.keys(MANDIR_ABOVE) as (keyof typeof MANDIR_ABOVE)[]).map((k) => ({ id: k, label: MANDIR_ABOVE[k].label, apply: (x: Requirements) => ({ ...x, mandirAbove: k, mandirPrefs: { ...x.mandirPrefs, nothingAbove: k !== "custom" } }) })),
    });
    // a garden beside the mandir has to be on the mandir's own floor, and a terrace garden has to be open to the sky
    const F = plan.length;
    const on = (li: number, k: SpaceKey) => !!plan[li]?.spaces.includes(k);
    const ownGreen = (li: number) => (plan[li]?.own ?? []).some((n) => /garden|lawn|terrace|green/i.test(n));
    const green = (li: number) => (li === 0 ? on(0, "garden") || on(0, "sitout") : on(li, "terrace") || on(li, "garden") || ownGreen(li));
    const floorN = (li: number) => levelName(li).toLowerCase();
    const dropLink = { id: "drop", label: "The garden link isn't needed", apply: (x: Requirements) => ({ ...x, mandirPrefs: { ...x.mandirPrefs, nearGarden: false } }) };
    // the family fixed the mandir's floor: the design brings the garden to it, so these only say what it does
    const ok = { id: "ok", label: "Sounds good" };
    if (at >= 0 && r.mandirPrefs.nearGarden && !green(at)) add({
      id: "mandir-garden", kind: "verify", severity: "low", title: "Garden beside the mandir",
      question: at > 0 ? `The mandir is on the ${floorN(at)}, which has no garden, so the design adds a planted garden balcony beside it wherever that floor has room. Is that right?` : "There is no garden on the ground floor yet, so the design adds one beside the mandir. Is that right?",
      why: "A garden beside the mandir only works on the mandir's own floor, so the design places it there instead of moving the mandir.",
      affects: ["Floor allocation"], blocks: false,
      choices: [ok, dropLink],
    });
    // a terrace garden with floors built over it is a covered balcony, not a garden open to the sky
    const coveredGreen = at > 0 && at < F - 1 && green(at) && !on(at, "garden");
    if (r.mandirPrefs.nearGarden && coveredGreen) add({
      id: "mandir-terrace-sky", kind: "verify", severity: "low", title: "Covered garden beside the mandir",
      question: `The terrace garden beside the mandir is on the ${floorN(at)}, with ${F - 1 - at === 1 ? "a floor" : `${F - 1 - at} floors`} built over it, so the design makes it a covered balcony garden with planters. Is that right?`,
      why: "A garden under the floors above gets light from the side but no rain, so it needs planters that suit shade.",
      affects: ["Terrace use", "Planting"], blocks: false,
      choices: [ok, dropLink],
    });
    // the plan's own outcomes (a garden not beside the mandir, a room over it) are not asked: the family fixes the
    // floors and the rule, and the design arranges the rooms to meet them
  }

  // ---- parking ----
  if (r.creating !== "apartment" && r.parking === "none") add({
    id: "no-parking", kind: "missing", severity: "high", title: "Nowhere to park",
    question: "No floor has parking. Where will the family's vehicles go?",
    why: "A house with no parking is hard to use and hard to sell, and most local bye-laws require a bay on the plot. Adding it later means giving up a ground-floor room.",
    affects: ["Ground-floor layout", "Entrance", "Cost"], blocks: false,
    choices: [
      { id: "car", label: "One car in a porch at the front", apply: (x) => syncFloorPlan({ ...x, parking: "car", floorPlan: x.floorPlan ? x.floorPlan.map((f, i) => (i === 0 ? { ...f, spaces: [...new Set([...f.spaces, "parking" as SpaceKey])] } : f)) : null }) },
      { id: "two", label: "Two cars", apply: (x) => syncFloorPlan({ ...x, parking: "two-cars", floorPlan: x.floorPlan ? x.floorPlan.map((f, i) => (i === 0 ? { ...f, spaces: [...new Set([...f.spaces, "parking" as SpaceKey])] } : f)) : null }) },
      { id: "bike", label: "Two-wheelers only", apply: (x) => syncFloorPlan({ ...x, parking: "bike", floorPlan: x.floorPlan ? x.floorPlan.map((f, i) => (i === 0 ? { ...f, spaces: [...new Set([...f.spaces, "parking" as SpaceKey])] } : f)) : null }) },
      { id: "street", label: "We park on the street and don't want a bay" },
    ],
  });
  if (!flats && r.parkingAt !== "ground" && r.parking !== "car" && r.parking !== "two-cars") add({
    id: "parking-level", kind: "conflict", severity: "high", title: r.parkingAt === "basement" ? "A basement with no cars" : "Stilt parking with no cars",
    question: `You chose ${r.parkingAt === "basement" ? "a basement" : "stilt parking"} for the cars, but parking is set to ${r.parking === "bike" ? "two-wheelers only" : "none"}. Which is right?`,
    why: r.parkingAt === "basement" ? "A basement costs the most of any floor and needs a car lift or ramp, so it is only planned when cars go there." : "Stilt parking gives the whole ground floor to the cars, so it is only planned when there are cars.",
    affects: ["Parking", "Floors", "Cost"], blocks: true,
    choices: [
      { id: "two", label: `Two cars ${r.parkingAt === "basement" ? "in the basement" : "on the stilt floor"}`, apply: (x) => ({ ...x, parking: "two-cars" }) },
      { id: "one", label: `One car ${r.parkingAt === "basement" ? "in the basement" : "on the stilt floor"}`, apply: (x) => ({ ...x, parking: "car" }) },
      ...(r.parkingAt === "basement" ? [{ id: "services", label: "Keep a basement for staff, water and services", apply: (x: Requirements) => ({ ...setParkingAt(x, "ground"), parking: x.parking, basement: true }) }] : []),
      { id: "none", label: r.parkingAt === "basement" ? "No basement, no car parking" : "No stilt, no car parking", apply: (x) => ({ ...setParkingAt(x, "ground"), parking: x.parking }) },
    ],
  });

  // ---- live-in help ----
  const below = lowerLevel(r);
  const carsBelow = parkingLevel(r) === "basement";
  const belowName = below === "basement" ? (carsBelow ? "In the basement, beside the cars" : "In the basement") : "On the stilt floor, sharing it with the cars";
  const toParking = (x: Requirements): Requirements => ({ ...x, staffAt: "parking" });
  if (h.help) {
    if (!flats && !hasSpace("staff") && !staffBelow(r)) add({
      id: "staff-room", kind: "conflict", severity: "high", title: "Room for live-in help",
      question: "Your live-in help needs a room, but none is on a floor yet. Where should it go?",
      why: "A staff room with its own entry keeps the family's privacy and adds about 8 m² and a toilet to the plan.",
      affects: ["Ground-floor layout", "Bathroom count", "Cost"], blocks: true,
      choices: [
        ...(below ? [{ id: "below", label: belowName, apply: toParking }] : []),
        { id: "ground", label: "A service area on the ground floor", apply: (x) => editPlan({ ...x, staffAt: "home" }, (p) => p.map((f, i) => (i === 0 ? { ...f, spaces: [...f.spaces, "staff"] } : f))) },
        { id: "best", label: "Put it where it fits best", apply: (x) => { const a = amenityFloor(x, "staff"); return a ? editPlan(x, (p) => p.map((f, i) => (i === a.li ? { ...f, spaces: [...new Set([...f.spaces, "staff" as SpaceKey])] } : f))) : x; } },
        LATER,
      ],
    });
    // a parking level can hold the staff room, keeping the home's floors for the family
    if (!flats && below && hasSpace("staff") && !r.staffAt) add({
      id: "staff-below", kind: "missing", severity: "low", title: "Staff room on the parking level",
      question: below === "basement" ? (carsBelow ? "The basement has room beside the cars. Should the staff room and its toilet go there?" : "Should the staff room and its toilet go in the basement?") : "The stilt floor can be divided, with the cars on one part and the staff room on the other. Should the staff room go there?",
      why: "It frees a room in the home for the family. The number of cars stays the same where the parking level has room to spare, and the plan says so if it doesn't.",
      affects: ["Parking level", "Home floors"], blocks: false,
      choices: [{ id: "below", label: belowName, apply: toParking }, { id: "home", label: "Keep it in the home", apply: (x) => ({ ...x, staffAt: "home" }) }],
    });
    const ps = gen?.report.parking;
    if (staffBelow(r) && ps?.staff && ps.staff !== "same") add({
      id: "staff-cars", kind: "conflict", severity: "medium", title: ps.staff === "none" ? "Staff room doesn't fit by the cars" : "Staff room takes a car's space",
      question: ps.staff === "none" ? `The ${below === "basement" ? "basement" : "stilt floor"} has no room left for the staff room beside the cars. Where should it go?` : `With the staff room on the ${below === "basement" ? "basement" : "stilt floor"}, about ${ps.cars} car${ps.cars === 1 ? "" : "s"} fit instead of ${ps.carsWithout}. Which do you prefer?`,
      why: "You asked to keep the same number of cars, so the staff room can only use the space the cars don't need.",
      affects: ["Parking", "Home floors"], blocks: ps.staff === "none",
      choices: [
        ...(ps.staff === "fewer" ? [{ id: "keep", label: `Keep it there, with ${ps.cars} car${ps.cars === 1 ? "" : "s"}` }] : []),
        { id: "home", label: "Move it into the home, keeping all the cars", apply: (x: Requirements) => { const a = amenityFloor({ ...x, staffAt: "home" }, "staff"); return editPlan({ ...x, staffAt: "home" }, (p) => p.map((f, i) => (i === (a?.li ?? 0) ? { ...f, spaces: [...new Set([...f.spaces, "staff" as SpaceKey])] } : f))); } },
      ],
    });
    if (r.staffToilet === "undecided") add({
      id: "staff-toilet", kind: "missing", severity: "medium", title: "Toilet for live-in help",
      question: "Should the live-in help have their own toilet, or share a common one?",
      why: "Its own toilet changes the bathroom count and the plumbing near the service area.",
      affects: ["Bathroom count", "Plumbing"], blocks: false,
      choices: [{ id: "own", label: "Their own toilet", apply: (x) => ({ ...x, staffToilet: "own" }) }, { id: "shared", label: "Share a common toilet", apply: (x) => ({ ...x, staffToilet: "shared" }) }],
    });
    else if (r.staffToilet === "own" && !flats && !hasSpace("staff") && !staffBelow(r)) add({
      id: "staff-toilet", kind: "conflict", severity: "medium", title: "Staff toilet",
      question: "The live-in help's own toilet isn't on any floor yet. Should it go with the staff room?",
      why: "The staff toilet sits next to the staff room, off the service side, so it is placed together with that room.",
      affects: ["Bathroom count", "Plumbing"], blocks: false,
      choices: [{ id: "with", label: "Yes, with the staff room", apply: (x) => editPlan(x, (p) => p.map((f, i) => (i === 0 ? { ...f, spaces: [...new Set([...f.spaces, "staff" as SpaceKey])] } : f))) }, { id: "shared", label: "They can share a common toilet", apply: (x) => ({ ...x, staffToilet: "shared" }) }],
    });
    if (r.staffToilet === "own") add({
      id: "bath-count", kind: "conflict", severity: "medium", title: "Bathroom count",
      question: `The floors have ${r.bathrooms} family bathroom${r.bathrooms === 1 ? "" : "s"}. With the staff toilet it would be ${r.bathrooms + 1}. Which did you mean?`,
      why: "Every bathroom needs a place on a floor, plumbing and cost, so the total must be clear.",
      affects: ["Bathroom count", "Cost"], blocks: false,
      choices: [{ id: "plus", label: `${r.bathrooms} family bathrooms plus the staff toilet (${r.bathrooms + 1} in all)` }, { id: "incl", label: `${r.bathrooms} in all, including the staff toilet`, apply: (x) => ({ ...x, bathrooms: Math.max(1, x.bathrooms - 1) }) }],
    });
  }

  // ---- who sleeps where ----
  if (!flats) {
    const slots = bedSlots(r);
    const sug = suggestSleeps(r);
    const placed = new Set(Object.values(r.sleeps));
    const nobed = sleepers(r).filter((m) => !sug[m.id] && !(r.sleeps[m.id] ?? "").startsWith("share:"));
    for (const m of nobed) add({
      id: `sleep-${m.id}`, kind: "conflict", severity: "high", title: `Bedroom for ${m.label}`,
      question: `Where would ${m.label} normally sleep?`,
      why: `Every bedroom is already taken by someone, so ${m.label} has no bedroom yet. A guest room is never assumed to be theirs.`,
      affects: ["Bedroom count", "Floor allocation", "Bathrooms"], blocks: true,
      choices: [
        ...(r.floors <= MAX_FLOORS ? [{ id: "add", label: `Add a bedroom for ${m.label}`, apply: (x: Requirements) => ({ ...x, bedrooms: x.bedrooms + 1 }) }] : []),
        ...slots.filter((s) => s.type === "guest").slice(0, 1).map((s) => ({ id: "guest", label: `Use the ${lower(s.name)} for ${m.label} (it stops being a guest room)`, apply: (x: Requirements) => ({ ...x, sleeps: { ...x.sleeps, [m.id]: s.key } }) })),
        ...sleepers(r).filter((o) => o.id !== m.id && sug[o.id]).slice(0, 2).map((o) => ({ id: `share-${o.id}`, label: `Share with ${o.label}`, apply: (x: Requirements) => ({ ...x, sleeps: { ...x.sleeps, [m.id]: `share:${o.id}` } }) })),
        LATER,
      ],
    });
    const unconfirmed = sleepers(r).filter((m) => !r.sleeps[m.id] && sug[m.id]);
    if (unconfirmed.length && !nobed.length && slots.length) add({
      id: "sleeps", kind: "missing", severity: "medium", title: "Who sleeps where",
      question: "Shall I use this arrangement of bedrooms?",
      why: `${unconfirmed.map((m) => `${m.label}: ${slots.find((s) => s.key === sug[m.id])?.name ?? ""}${r.floors > 1 ? ` (${slots.find((s) => s.key === sug[m.id])?.floor.toLowerCase()})` : ""}`).join(" · ")}. Knowing who sleeps where sets the bathrooms, the floors and the access each room needs.`,
      affects: ["Bedroom assignment", "Accessibility"], blocks: false,
      choices: [{ id: "yes", label: "Yes, use this", apply: (x) => ({ ...x, sleeps: { ...suggestSleeps(x) } }) }, { id: "edit", label: "I'll set it myself", goTo: "perfloor" }, LATER],
    });
    // a guest room the family itself needs
    const guests = slots.filter((s) => s.type === "guest");
    const used = guests.filter((g) => placed.has(g.key) || Object.values(sug).includes(g.key));
    if (guests.length && (used.length || nobed.length)) add({
      id: "guest-room", kind: "conflict", severity: "medium", title: "Guest room or family room",
      question: used.length ? "A family member is in the guest room. Should there still be a separate room for guests?" : "The family needs one more bedroom than it has, apart from the guest room. Is the guest room for guests only?",
      why: "If guests stay often, the family's rooms and a guest room both need space, which adds a bedroom.",
      affects: ["Bedroom count"], blocks: false,
      choices: [{ id: "add", label: used.length ? "Yes, add a separate guest room" : "Guests only, so add a bedroom for the family", apply: (x) => ({ ...x, bedrooms: x.bedrooms + 1 }) }, { id: "no", label: "The family can use the guest room" }],
    });
    // elders and stilt parking
    if (elders.length && r.parkingAt === "stilt" && !r.lift) add({
      id: "stilt-elders", kind: "conflict", severity: "high", title: "Elders and stilt parking",
      question: "With stilt parking the home starts on the first floor, so the elders will climb a floor every day. Should I add a lift?",
      why: "A lift needs about 3 m² on every floor and a pit at the bottom, so it has to be planned from the start.",
      affects: ["Accessibility", "Core layout", "Cost"], blocks: false,
      choices: [{ id: "lift", label: "Yes, add a lift", apply: (x) => ({ ...x, lift: true }) }, { id: "ground", label: "Keep parking in front so they can live on the ground floor", apply: (x) => setParkingAt(x, "ground") }, { id: "no", label: "No lift needed" }],
    });
  }

  // ---- garden and the rooms that should open onto it ----
  for (const c of r.connections.filter((x) => x.how !== "apart" && (x.a === "Garden" || x.b === "Garden"))) {
    const other = c.a === "Garden" ? c.b : c.a;
    const k = (Object.entries(SPACE_CONN_NAME).find(([, n]) => n === other)?.[0] as SpaceKey | undefined);
    const at = k ? floorOf(plan, k) : -1;
    if (at > 0 && plan[0]?.spaces.includes("garden") && plan[at] && !plan[at].spaces.some(k=>k==="garden"||k==="terrace") && !plan[at].own?.some(n=>/^garden/i.test(n))) add({
      id: `garden-${other}`, kind: "conflict", severity: "medium", title: `Garden and ${lower(other)}`,
      question: `The ${lower(other)} is on the ${levelName(at).toLowerCase()} without a garden on that floor. How should they connect?`,
      why: "A room can only open onto a garden on its own floor. Upstairs, that means a terrace garden or a deep planter balcony.",
      affects: ["Floor allocation", "Terrace", "Structure"], blocks: false,
      choices: [
        { id: "terrace", label: `A terrace garden next to the ${lower(other)}`, apply: (x) => editPlan(x, (p) => p.map((f, i) => (i === at ? { ...f, spaces: [...new Set([...f.spaces, "terrace" as SpaceKey])] } : f))) },
        { id: "down", label: `Move the ${lower(other)} to the ground floor`, apply: (x) => (k ? moveSpace(x, k, 0) : x) },
        { id: "view", label: "A view of the garden is enough" },
      ],
    });
  }

  // ---- what it will cost against what they said they would spend ----
  if (gen?.plans.length) {
    const est = gen.plans.reduce((t, p) => t + costPlan(p).clientTotal, 0) / 1e5;
    const [lo, hi] = r.budget;
    const sqft = Math.round(gen.plans.reduce((t, p) => t + p.rooms.filter((x) => !isUnbuilt(x)).reduce((a, x) => a + (x.w * x.h) / 92903, 0), 0));
    // the studio estimate is finishes, fittings and furniture; the structure and approvals come on top
    if (est > hi * 0.6) add({
      id: "budget", kind: "conflict", severity: est > hi ? "high" : "medium", title: "The design costs more than the budget allows",
      question: `The finishes, fittings and furniture alone come to about ${lakhs(est)} for ${sqft.toLocaleString("en-IN")} sq ft, and your budget of ${lakhs(lo)} to ${lakhs(hi)} still has to cover the structure and the approvals. What should give?`,
      why: "Structure is usually the largest single line on an Indian house and it is not in this estimate, so a design that already fills the budget on finishes will overrun. It is far cheaper to decide this now than halfway up.",
      affects: ["Built-up area", "Number of floors", "Finishes", "Furniture"], blocks: false,
      choices: [
        { id: "shell", label: "Build the top floor as a shell and fit it out later" },
        { id: "simpler", label: "Keep the area, choose simpler finishes", apply: (x) => ({ ...x, flooring: "Vitrified tiles" }) },
        { id: "budget", label: "My budget is higher than I entered", goTo: "budget" },
        LATER,
      ],
    });
  }

  // ---- the site ----
  if (r.setbackMm.front === null) add({
    id: "front-setback", kind: "missing", severity: "high", title: "Front setback",
    question: "How far back from the front boundary must the building start? It is in the approved plan or the local bye-laws.",
    why: "It is never taken as zero. Until it is known, the buildable footprint is only provisional.",
    affects: ["Buildable footprint", "Parking", "Front elevation"], blocks: false,
    choices: [{ id: "enter", label: "I'll enter it", goTo: "property" }, LATER],
  });
  if (!r.setbackMm.verified) add({
    id: "footprint", kind: "verify", severity: "medium", title: "Buildable footprint",
    question: "Have the setbacks and ground coverage been checked against the approved layout or bye-laws?",
    why: "The footprint drawn now comes from your answers and planning defaults. An architect must confirm it before drawings go for approval.",
    affects: ["Every floor plan", "Built-up area"], blocks: false,
    choices: [{ id: "yes", label: "Yes, from the approved plan", apply: (x) => ({ ...x, setbackMm: { ...x.setbackMm, verified: true } }) }, LATER],
  });
  if (r.floors >= 3) add({
    id: "height", kind: "verify", severity: "medium", title: `${r.floors - 1 >= 1 ? `G + ${r.floors - 1}` : "Height"} allowed`,
    question: `Has the authority's permitted height and floor area (FAR) been checked for G + ${r.floors - 1}?`,
    why: "The number of floors allowed depends on road width, plot size and local rules. It is not assumed to be permitted.",
    affects: ["Number of floors", "Structure", "Lift"], blocks: false,
    choices: [{ id: "yes", label: "Yes, it is permitted" }, LATER],
  });
  if (r.roadFt === null && r.creating !== "apartment") add({
    id: "road", kind: "missing", severity: "medium", title: "Road width",
    question: "How wide is the road in front of the plot?",
    why: "Road width affects the allowed height, the front setback, how cars turn in, and noise and dust on the front rooms.",
    affects: ["Permitted height", "Parking access", "Front rooms"], blocks: false,
    choices: [...[20, 30, 40, 60].map((w) => ({ id: `w${w}`, label: `${w} ft`, apply: (x: Requirements) => ({ ...x, roadFt: w }) })), { id: "later", label: "Not sure" }],
  });
  const sides: SideKey[] = ["left", "right", "rear"];
  const unknownH = sides.filter((s) => r[s] === "house" && r.nFloors[s] === undefined);
  if (unknownH.length && r.creating !== "apartment") add({
    id: "neighbours", kind: "missing", severity: "low", title: "Neighbouring buildings",
    question: `How tall is the house on the ${unknownH.map((s) => SIDE_LABEL[s]).join(" and ")}?`,
    why: "A taller neighbour shades your windows and can look into your rooms, which changes where bedrooms, terraces and big windows go.",
    affects: ["Daylight", "Privacy", "Window positions"], blocks: false,
    choices: [{ id: "g1", label: "Up to G + 1", apply: (x) => ({ ...x, nFloors: { ...x.nFloors, ...Object.fromEntries(unknownH.map((s) => [s, 1])) } }) }, { id: "g3", label: "G + 2 or G + 3", apply: (x) => ({ ...x, nFloors: { ...x.nFloors, ...Object.fromEntries(unknownH.map((s) => [s, 3])) } }) }, { id: "tall", label: "Taller", apply: (x) => ({ ...x, nFloors: { ...x.nFloors, ...Object.fromEntries(unknownH.map((s) => [s, 5])) } }) }, { id: "each", label: "Answer side by side", goTo: "surroundings" }],
  });
  if (sides.some((s) => r[s] === "open") && r.openFuture === "unknown") add({
    id: "open-land", kind: "missing", severity: "low", title: "Open land next door",
    question: "Could someone build on the open land next to the plot later?",
    why: "Windows and light that rely on open land can be lost when it is built on, so they may need a backup.",
    affects: ["Daylight", "Privacy"], blocks: false,
    choices: [{ id: "open", label: "It will stay open (a park or reserved land)", apply: (x) => ({ ...x, openFuture: "stays-open" }) }, { id: "build", label: "Someone may build there", apply: (x) => ({ ...x, openFuture: "may-build" }) }, { id: "later", label: "Not sure" }],
  });

  // ---- room details ----
  const people = h.total;
  const even = (n: number) => Math.max(4, Math.min(12, Math.ceil(n / 2) * 2));
  if (r.dining && r.diningSeats === null) add({
    id: "dining", kind: "missing", severity: "medium", title: "Dining seats",
    question: "How many people should the dining table seat?",
    why: `It sets the dining room's size. For ${people} ${people === 1 ? "person" : "people"}${r.guests === "often" ? " and frequent guests" : ""}, ${even(people + (r.guests === "often" ? 2 : 0))} seats is a good start.`,
    affects: ["Dining size", "Kitchen link", "Lighting"], blocks: false,
    choices: [4, 6, 8, 10, 12].map((n) => ({ id: `s${n}`, label: `${n} seats`, apply: (x: Requirements) => ({ ...x, diningSeats: n }) })),
  });
  if ((r.drawingRoom || r.livingType === "formal" || hasSpace("drawing")) && r.drawingSeats === null) add({
    id: "drawing", kind: "missing", severity: "low", title: "Drawing room seats",
    question: "How many guests should the drawing room seat?",
    why: "It sets the room's size and the sofa layout.",
    affects: ["Drawing room size"], blocks: false,
    choices: [4, 6, 8, 10].map((n) => ({ id: `s${n}`, label: `${n} guests`, apply: (x: Requirements) => ({ ...x, drawingSeats: n }) })),
  });
  if ((hasSpace("lounge") || r.livingType === "family") && r.loungeSeats === null) add({
    id: "lounge", kind: "missing", severity: "low", title: "Family lounge seats",
    question: "How many people usually sit together in the family lounge?",
    why: "It sets the lounge's size and the TV wall distance.",
    affects: ["Lounge size"], blocks: false,
    choices: [4, 6, 8].map((n) => ({ id: `s${n}`, label: `${n} people`, apply: (x: Requirements) => ({ ...x, loungeSeats: n }) })),
  });
  if (r.bedSize === null && r.bedrooms > 0) add({
    id: "beds", kind: "missing", severity: "low", title: "Bed size",
    question: "What size beds do you want in the main bedrooms?",
    why: "A king bed needs about 30 cm more on each side than a queen, which changes the room width and the wardrobe wall.",
    affects: ["Bedroom sizes", "Wardrobes"], blocks: false,
    choices: [{ id: "queen", label: "Queen", apply: (x) => ({ ...x, bedSize: "queen" }) }, { id: "king", label: "King", apply: (x) => ({ ...x, bedSize: "king" }) }, { id: "mixed", label: "King in the master, queen elsewhere", apply: (x) => ({ ...x, bedSize: "mixed" }) }],
  });
  if (hasSpace("gym") && !r.gymUse.length) add({
    id: "gym", kind: "missing", severity: "low", title: "Home gym",
    question: "What will you mostly do in the gym?",
    why: "Machines need floor strength and power points; yoga needs a clear floor and mirrors.",
    affects: ["Gym size", "Structure", "Ventilation"], blocks: false,
    choices: [{ id: "machines", label: "Cardio and weights", apply: (x) => ({ ...x, gymUse: ["Cardio machines", "Free weights"] }) }, { id: "yoga", label: "Yoga and stretching", apply: (x) => ({ ...x, gymUse: ["Yoga and stretching"] }) }, { id: "mix", label: "A bit of both", apply: (x) => ({ ...x, gymUse: ["Cardio machines", "Yoga and stretching"] }) }],
  });
  if (hasSpace("hall") && !r.hallUse.length) add({
    id: "hall", kind: "missing", severity: "low", title: `Hall on the ${levelName(floorOf(plan, "hall")).toLowerCase()}`,
    question: "What is the hall mainly for?",
    why: "A hall for gatherings needs a big clear floor, a toilet nearby and easy stairs; a play or theatre hall needs sound control.",
    affects: ["Hall size", "Toilets", "Acoustics"], blocks: false,
    choices: [{ id: "gather", label: "Family gatherings and festivals", apply: (x) => ({ ...x, hallUse: ["Family gatherings", "Pooja and festivals"] }) }, { id: "party", label: "Parties", apply: (x) => ({ ...x, hallUse: ["Parties"] }) }, { id: "play", label: "Kids' play and theatre", apply: (x) => ({ ...x, hallUse: ["Kids' play", "Home theatre"] }) }],
  });

  // ---- roof ----
  const roofUse = [r.prefs.includes("Terrace garden") && "a terrace garden", r.prefs.includes("Solar-ready roof") && "solar panels", hasSpace("terrace") && "a terrace", hasSpace("pool") && "a pool"].filter(Boolean) as string[];
  if (r.mandir && !flats && roofUse.length && (r.mandirAbove === "open-sky" || r.mandirAbove === "undecided") && floorOf(plan, "puja") >= 0) add({
    id: "roof-mandir", kind: "conflict", severity: "medium", title: "Roof above the mandir",
    question: `You want ${roofUse.join(" and ")} on the roof. Can they sit above the mandir's part of the building?`,
    why: "If nothing may be above the mandir, that part of the roof stays clear and the rest of the roof plan works around it.",
    affects: ["Roof plan", "Solar area", "Terrace garden"], blocks: false,
    choices: [{ id: "clear", label: "Keep the roof above the mandir clear", apply: (x) => ({ ...x, mandirAbove: "open-sky" }) }, { id: "ok", label: "Garden or panels above are fine, no rooms", apply: (x) => ({ ...x, mandirAbove: "no-rooms" }) }, LATER],
  });

  // ---- access ----
  if ((elders.length || r.needs.elderly || r.needs.wheelchair) && !r.access.set) add({
    id: "access", kind: "missing", severity: "medium", title: "Accessibility details",
    question: "What should make the home easy for the elders?",
    why: "Step-free entry, grab bars and wider doors are cheap when planned and costly to add later.",
    affects: ["Entrance", "Bathrooms", "Doors", "Lighting"], blocks: false,
    choices: [
      { id: "basic", label: "Step-free entry, grab bars, night lights", apply: (x) => ({ ...x, access: { set: true, stepFree: true, grabBars: true, wideDoors: false, seatShower: false, nightLights: true } }) },
      { id: "full", label: "All of that, plus wide doors and a shower seat", apply: (x) => ({ ...x, access: { set: true, stepFree: true, grabBars: true, wideDoors: true, seatShower: true, nightLights: true } }) },
      { id: "none", label: "Nothing special for now", apply: (x) => ({ ...x, access: { ...x.access, set: true } }) },
    ],
  });

  // ---- outside look ----
  if (!r.facadeLikes.length) add({
    id: "exterior", kind: "missing", severity: "low", title: "Outside look",
    question: "Which materials do you like on the outside?",
    why: `"${r.facade}" alone is too broad for a consistent elevation and 3D view; a few materials pin it down.`,
    affects: ["Elevation", "3D views", "Cost"], blocks: false,
    choices: [{ id: "warm", label: "Brick, wood and plants", apply: (x) => ({ ...x, facadeLikes: ["Exposed brick", "Wood panels", "Vertical gardens"] }) }, { id: "clean", label: "White plaster and glass", apply: (x) => ({ ...x, facadeLikes: ["White plaster", "Glass and steel"] }) }, { id: "classic", label: "Stone and jaali", apply: (x) => ({ ...x, facadeLikes: ["Stone cladding", "Jaali screens"] }) }, { id: "pick", label: "I'll pick them", goTo: "style" }],
  });

  // ---- existing homes ----
  if (r.creating === "apartment" || r.creating === "renovate") add({
    id: "structure", kind: "verify", severity: "medium", title: "Walls that can come out",
    question: "Has a structural engineer said which walls can be removed?",
    why: "No wall is treated as removable without evidence; columns, beams and shear walls must stay.",
    affects: ["Layout changes", "Cost"], blocks: false,
    choices: [{ id: "yes", label: "Yes, I have their advice" }, LATER],
  });

  // ---- answers that cannot both be true ----
  for (const c of contradictions(r)) add({
    id: c.id, kind: "conflict", severity: "high", title: c.title,
    question: `${c.question} You said: ${c.said[0]}; and: ${c.said[1]}.`,
    why: c.why, affects: c.affects, blocks: false, choices: c.choices,
  });

  // ---- the same thing asked again, in other words ----
  for (const x of rechecksFor(r)) add({
    id: x.id, kind: "verify", severity: "low", title: x.about,
    question: x.question, why: x.why, affects: [x.about], blocks: false,
    was: x.current(r), choices: [...x.options(r), LATER],
  });

  const rank = { conflict: 0, missing: 1, verify: 2 } as const;
  const sev = { high: 0, medium: 1, low: 2 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || sev[a.severity] - sev[b.severity]);
}

/** Answer a check: change what it touches, and log the answer. */
export function resolveIssue(r: Requirements, issue: Issue, choice: Choice): Requirements {
  const next = choice.apply ? choice.apply(r) : r;
  const answer = choice.id === "later" ? "later" : choice.label;
  // asked again in other words and answered differently: both are kept, and the change is on the record
  const changed = issue.was && choice.id !== "later" && JSON.stringify(next) !== JSON.stringify(r);
  const logged = choice.id === "later" ? "To confirm later" : changed ? `${issue.was} → ${choice.label}` : choice.label;
  return {
    ...next,
    resolved: { ...next.resolved, [issue.id]: answer },
    decisions: [...(next.decisions ?? []).filter((d) => d.id !== issue.id), { id: issue.id, title: issue.title, answer: logged }],
  };
}

/** Where the brief stands: what is still open and whether the first concept can be drawn. */
export function readiness(issues: Issue[]) {
  const open = issues.filter((i) => !i.answer);
  const later = issues.filter((i) => i.answer === "later");
  const blocking = open.filter((i) => i.blocks);
  return { open: open.length, later: later.length, blocking: blocking.length, answered: issues.length - open.length - later.length, ready: blocking.length === 0 };
}

// ------------------------------------------------------------------ the sections of the brief that come from the check
const ASSUMED: [keyof Requirements, string, (r: Requirements) => string][] = [
  ["facing", "Facing", (r) => ({ n: "North", s: "South", e: "East", w: "West" })[r.facing]],
  ["floors", "Floors", (r) => (r.floors === 1 ? "Ground only" : `G + ${r.floors - 1}`)],
  ["bedrooms", "Bedrooms", (r) => String(r.bedrooms)],
  ["bathrooms", "Bathrooms", (r) => String(r.bathrooms)],
  ["kitchen", "Kitchen", (r) => KITCHEN[r.kitchen].label],
  ["livingType", "Living", (r) => LIVING[r.livingType].label],
  ["vastu", "Vastu", (r) => VASTU[r.vastu].label],
  ["style", "Interior style", (r) => STYLES.find((x) => x.id === r.style)?.name ?? r.style],
  ["facade", "Outside look", (r) => r.facade],
  ["flooring", "Flooring", (r) => r.flooring],
  ["budget", "Budget", (r) => `${lakhs(r.budget[0])} to ${lakhs(r.budget[1])}`],
  ["timeline", "Move-in target", (r) => r.timeline],
];

/** Who sleeps where, the bathroom count, what sits above what, the decisions log, what is still open, the
 *  assumptions, what a professional must check, what the answers mean for the design, and a short brief for the
 *  first concept. */
export function reviewSections(r: Requirements, gen: Generated | null | undefined, confirm: string[]): DocSection[] {
  const flats = r.floors > 1 && r.floorUse === "flats";
  const issues = reviewIssues(r, gen).filter(i=>!i.id.startsWith("re-"));
  const st = readiness(issues);
  const out: DocSection[] = [];
  const slots = bedSlots(r);
  const where = (key?: string) => {
    if (!key) return "Not decided yet";
    if (key.startsWith("share:")) return `Shares with ${r.members.find((m) => m.id === key.slice(6))?.label ?? "another member"}`;
    const s = slots.find((x) => x.key === key);
    return s ? `${s.name}${r.floors > 1 ? `, ${s.floor.toLowerCase()}` : ""}` : "Not decided yet";
  };

  if (!flats && r.members.length) {
    const sug = suggestSleeps(r);
    out.push({
      id: "sleeps", step: "perfloor", title: "Who sleeps where",
      rows: r.members.map((m) => [m.label, m.kind === "help" ? (staffBelow(r) ? `Staff room, ${lowerLevel(r) === "basement" ? "in the basement" : "on the stilt floor"}` : planOf(r).some((f) => f.spaces.includes("staff")) ? `Staff room, ${levelName(planOf(r).findIndex((f) => f.spaces.includes("staff"))).toLowerCase()}` : "Needs a staff room, not on a floor yet") : r.sleeps[m.id] ? where(r.sleeps[m.id]) : sug[m.id] ? `${where(sug[m.id])} (suggested, not confirmed)` : "No bedroom yet"]),
      notes: slots.filter((s) => s.type === "guest").length ? ["The guest room is kept for guests unless the family says otherwise."] : undefined,
    });
  }

  const beds = flats ? [] : bedroomsByFloor(toBrief(r)).flatMap((f) => f.rooms);
  const attached = beds.filter((b) => b.attached).length;
  const help = r.members.some((m) => m.kind === "help");
  out.push({
    id: "baths", step: "perfloor", title: "Bathrooms",
    rows: [
      ...(flats ? [] : [["Attached to bedrooms", String(attached)] as [string, string], ["Common bathrooms", String(Math.max(0, r.bathrooms - attached))] as [string, string]]),
      ["Family bathrooms", `${r.bathrooms}${flats ? " per flat" : ""}`],
      ...(help ? [["Staff toilet", r.staffToilet === "own" ? (r.resolved["bath-count"]?.includes("including") ? "Counted in the family bathrooms" : "Its own, in addition to the family bathrooms") : r.staffToilet === "shared" ? "Shares a common bathroom" : "Not decided yet"] as [string, string]] : []),
    ],
  });

  if (!flats && r.floors > 1) {
    const plan = planOf(r);
    const rows: DocRows = [];
    const at = plan.findIndex((f) => f.spaces.includes("puja"));
    if (r.mandir && at >= 0) {
      const above = plan[at + 1];
      rows.push(["Mandir", `${levelName(at)}. ${r.mandirAbove === "undecided" ? "What may sit above it is not decided yet" : `Rule above it: ${lower(MANDIR_ABOVE[r.mandirAbove].label)}`}`]);
      // what the generated plan really puts over it, room by room
      const floorPlan = (li: number) => gen?.plans.find((p) => p.level === li);
      const pj = floorPlan(at)?.rooms.find((x) => x.kind === "puja");
      const up = pj && floorPlan(at + 1);
      if (above && up) {
        const over = up.rooms.filter((x) => x.x < pj.x + pj.w - 50 && x.x + x.w > pj.x + 50 && x.y < pj.y + pj.h - 50 && x.y + x.h > pj.y + 50);
        const bad = over.filter((x) => x.kind === "bedroom" || x.kind === "toilet");
        rows.push(["Above the mandir", over.length ? `${levelName(at + 1)}: ${over.map((x) => x.name).join(", ")}${bad.length && r.mandirAbove !== "custom" ? ". The architect rearranges this floor to keep them off the mandir" : ""}` : `${levelName(at + 1)}: nothing built over it`]);
      } else if (above) rows.push(["Above the mandir", `${levelName(at + 1)} keeps the area over the mandir ${r.mandirAbove === "no-rooms" ? "free of bedrooms and toilets" : r.mandirAbove === "undecided" ? "to be decided" : "clear"}`]);
      const link = gen?.report.connections?.find((c) => c.a === "Mandir" && /garden|sit-out/i.test(c.b));
      if (r.mandirPrefs.nearGarden) rows.push(["Garden by the mandir", link ? `${link.b}, ${link.ok ? "beside it in the plan" : "the architect places them together"}` : "Wanted, but there is no garden on the mandir's floor"]);
    }
    const sug = suggestSleeps(r);
    for (const m of r.members.filter((x) => x.kind === "elders" || x.kind === "grandparent")) rows.push([m.label, r.sleeps[m.id] ? where(r.sleeps[m.id]) : sug[m.id] ? `${where(sug[m.id])} (suggested)` : "No bedroom yet"]);
    const lvl = parkingLevel(r);
    if (lvl === "stilt") rows.push(["Ground floor", `Stilt parking${staffBelow(r) ? " and the staff room" : ""}, the home starts on the first floor`]);
    if (lowerLevel(r) === "basement") rows.push(["Basement", `${lvl === "basement" ? "Parking, " : ""}${staffBelow(r) ? "the staff room, " : ""}the underground water tank and pump room, with the stair${r.lift ? " and lift" : ""} coming down to it`]);
    rows.push(["Staircase and lift", `Stacked at the same place on every floor${r.lift ? ", with a lift" : ""}`]);
    out.push({ id: "vertical", step: "perfloor", title: "Above and below", rows });
  }

  if (r.decisions?.length) out.push({ id: "decisions", step: "check", title: "Decisions made in the final check", rows: r.decisions.map((d) => [d.title, d.answer]) });

  const open = issues.filter((i) => !i.answer || i.answer === "later");
  const conflicts = open.filter((i) => i.kind === "conflict");
  if (conflicts.length) out.push({
    id: "conflicts", step: "check", title: "Conflicts to settle",
    rows: [],
    groups: conflicts.map((i) => ({ title: `${i.title}${i.blocks ? " (needed before the first concept)" : ""}`, rows: [["The conflict", i.question], ["Why it matters", i.why], ...(i.choices.length ? [["Options", i.choices.map((c) => c.label).join("; ")] as [string, string]] : [])] })),
  });
  const asks = open.filter((i) => i.kind !== "conflict");
  out.push({
    id: "open", step: "check", title: "Questions still open",
    rows: asks.length ? asks.map((i) => [i.title, `${i.question}${i.blocks ? " (needed before the first concept)" : ""}`]) : [["Nothing", conflicts.length ? "Only the conflicts above are left" : "Every check has an answer"]],
    notes: [st.ready ? "The first concept can be drawn. Open items stay listed here until they are answered." : `${st.blocking} item${st.blocking === 1 ? "" : "s"} must be settled before the first concept is drawn.`],
  });

  const assumed = ASSUMED.filter(([k]) => !r.touched.includes(k as string)).map(([, label, v]) => [label, `${v(r)} (the default, not confirmed by the client)`] as [string, string]);
  const sb = r.setbackMm;
  if (sb.front == null || sb.side == null || sb.rear == null) assumed.push(["Setbacks", "Planning defaults are used where the client did not give them. None is taken as zero."]);
  out.push({ id: "assumptions", step: "check", title: "Assumptions", rows: assumed.length ? assumed : [["None", "Every main answer was given by the client"]] });

  const verify: string[] = [
    // a question asked again in other words is for the client, not for their engineer
    ...issues.filter((i) => i.kind === "verify" && !i.id.startsWith("re-")).map((i) => i.question),
    r.floors >= 3 && "Structural design and soil test for the number of floors.",
    r.parkingAt === "basement" && "Basement depth, waterproofing, ramp slope and drainage with a structural engineer.",
    r.parkingAt === "stilt" && "Stilt height and whether the stilt floor counts towards the permitted height.",
    r.lift && "Lift pit, machine room and the lift supplier's sizes.",
    r.floors >= 4 && "Fire safety rules for the building's height.",
  ].filter(Boolean) as string[];
  out.push({ id: "verify", step: "check", title: "For a professional to check", rows: [], notes: verify });

  const implies: string[] = [
    r.mandir && r.mandirAbove !== "undecided" && r.floors > 1 && `The mandir sets a zone on the floors above it: ${MANDIR_ABOVE[r.mandirAbove].sub.toLowerCase()}.`,
    r.parkingAt === "stilt" && "With stilt parking the ground floor holds the cars, the entrance lobby, the stair and the lift. Every room moves up a floor.",
    r.parkingAt === "basement" && "A basement keeps the ground floor for rooms, but needs a ramp of about 8 m to 10 m from the road and costs the most.",
    r.members.some((m) => m.kind === "elders" || m.kind === "grandparent") && r.floors > 1 && (r.lift ? "Elders can sleep on any floor because there is a lift." : "Without a lift, elders sleep on the ground floor."),
    r.roadFt != null && r.roadFt <= 20 && "A narrow road makes turning a car in harder; the gate needs to be wide.",
    (["left", "right"] as SideKey[]).every((k) => r[k] === "house") && "Houses on both sides: light and air come from the front, the rear and any courtyard.",
    r.overlooks.length > 0 && `The ${r.overlooks.join(" and ")} side${r.overlooks.length > 1 ? "s" : ""} overlook the plot, so windows there need privacy.`,
    r.access.set && "Accessibility needs are listed for the elders' rooms and baths.",
    ...confirm,
  ].filter(Boolean) as string[];
  if (implies.length) out.push({ id: "implications", step: "review", title: "What this means for the design", rows: [], notes: implies });

  const plan = flats ? [] : planOf(r);
  const brief = [
    `A ${r.floors === 1 ? "single-storey" : `G + ${r.floors - 1}`} ${flats ? "building with a flat on each floor" : "home"} on a ${Math.round(r.plotW / 304.8)} × ${Math.round(r.plotD / 304.8)} ft plot.`,
    !flats && (r.parking === "car" || r.parking === "two-cars") && `Parking ${r.parkingAt === "ground" ? "on the ground floor" : r.parkingAt === "stilt" ? "on a stilt ground floor" : "in a basement"}${gen?.report.parking ? ` for about ${gen.report.parking.cars} car${gen.report.parking.cars === 1 ? "" : "s"}` : ""}${staffBelow(r) ? ", with the staff room on the same level" : ""}.`,
    ...plan.map((f, i) => `${levelName(i)}: ${f.beds} bedroom${f.beds === 1 ? "" : "s"}${f.spaces.length ? `, ${f.spaces.map((k) => SPACE_LABEL[k] ?? k).join(", ")}` : ""}.`),
    r.connections.length > 0 && `Keep: ${r.connections.map((c) => `${c.a.toLowerCase()} ${c.how === "direct" ? "opening to" : c.how === "near" ? "near" : "away from"} ${c.b.toLowerCase()}`).join("; ")}.`,
    st.ready ? "Ready for the first concept." : `Not ready: ${st.blocking} open item${st.blocking === 1 ? "" : "s"} must be answered first.`,
  ].filter(Boolean) as string[];
  out.push({ id: "design-brief", step: "review", title: "Brief for the first concept", rows: [], notes: brief });
  return out;
}

export { SPACE_LABEL };

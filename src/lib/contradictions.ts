// Two kinds of question that only make sense once the client has already answered something.
//
// A contradiction is a pair of answers that cannot both hold: a formal living room and no drawing
// room, a pantry in a house with no store, twelve dining seats for a family of two. We never pick a
// winner quietly — the clash is put to the client with both sides named, and whichever they choose is
// applied and written into the decisions log.
//
// A recheck asks something they have already answered, in different words and from a different angle,
// late in the flow. People answer "how many seats?" and "how many sit down at a festival?" differently,
// and the gap is worth catching before anything is built. A recheck that comes back different becomes a
// contradiction like any other.
import { HOW, household, lakhs, suggestedBedrooms, type Connection, type Requirements } from "./requirements";
import { connectionFloors, sameFloor } from "./requirements";

export type Choice = { id: string; label: string; apply?: (r: Requirements) => Requirements; goTo?: string };
export type Clash = {
  id: string;
  title: string;
  /** What they said, the two sides of it. */
  said: [string, string];
  question: string;
  why: string;
  affects: string[];
  choices: Choice[];
};

const n = (v: number | null | undefined) => (typeof v === "number" ? v : null);

/** Answers that cannot both be true, each with the two sides named and a way out of either. */
export function contradictions(r: Requirements): Clash[] {
  const out: Clash[] = [];
  const h = household(r);
  const flats = r.floors > 1 && r.floorUse === "flats";
  const add = (c: Clash) => out.push(c);

  // a formal living room, and no room for guests to be formal in
  if (r.livingType === "formal" && !r.drawingRoom) add({
    id: "x-formal", title: "Formal living, no drawing room",
    said: ["Living: formal, for guests and occasions", "Drawing room: no"],
    question: "You asked for a formal living room but turned the drawing room off. Which did you mean?",
    why: "A formal living and a family lounge are two different rooms. With only one, guests sit where the family watches television.",
    affects: ["Ground-floor layout", "Seating", "Cost"],
    choices: [
      { id: "both", label: "A drawing room for guests and a family lounge", apply: (x) => ({ ...x, drawingRoom: true }) },
      { id: "one", label: "One living room, used for both", apply: (x) => ({ ...x, livingType: "family" }) },
    ],
  });

  // a pantry with nowhere to put it
  if (r.kitchenExtras.some((k) => /pantry/i.test(k)) && !r.store) add({
    id: "x-pantry", title: "A pantry, and no store",
    said: ["Kitchen must-haves include a pantry", "Store: no"],
    question: "A pantry is a store off the kitchen, and you asked for no store. Which do you want?",
    why: "On a tight plot a pantry and a store compete for the same square feet beside the kitchen.",
    affects: ["Kitchen", "Store", "Cost"],
    choices: [
      { id: "store", label: "A walk-in store off the kitchen", apply: (x) => ({ ...x, store: true }) },
      { id: "tall", label: "No store: tall units inside the kitchen instead", apply: (x) => ({ ...x, kitchenExtras: x.kitchenExtras.filter((k) => !/pantry/i.test(k)) }) },
    ],
  });

  // an open kitchen the client also wants shut away
  const apartFromKitchen = r.connections.find((c) => c.how === "apart" && [c.a, c.b].includes("Kitchen") && [c.a, c.b].some((x) => /living|dining/i.test(x)));
  if ((r.kitchen === "open" || r.kitchen === "convertible") && apartFromKitchen) add({
    id: "x-kitchen", title: "An open kitchen, kept apart",
    said: [`Kitchen: ${r.kitchen}`, `${apartFromKitchen.a} ${HOW[apartFromKitchen.how]} ${apartFromKitchen.b}`],
    question: "You asked for an open kitchen and also asked to keep it away from the living and dining. Which matters more?",
    why: "An open kitchen is defined by being open to the dining. Keeping it apart makes it a closed kitchen with a door.",
    affects: ["Kitchen", "Dining", "Smells and noise"],
    choices: [
      { id: "open", label: "Keep it open to the dining", apply: (x) => ({ ...x, connections: x.connections.filter((c) => c !== apartFromKitchen) }) },
      { id: "closed", label: "A closed kitchen, away from the living", apply: (x) => ({ ...x, kitchen: "closed" }) },
      { id: "convertible", label: "Open, with a sliding partition to shut it", apply: (x) => ({ ...x, kitchen: "convertible", connections: x.connections.filter((c) => c !== apartFromKitchen) }) },
    ],
  });

  // rooms the client linked that the floors they chose put on different levels
  if (!flats) {
    const at = connectionFloors(r);
    const split = r.connections.find((c) => c.how !== "apart" && !sameFloor(at, c.a, c.b));
    if (split) add({
      id: "x-floors", title: `${split.a} and ${split.b} are on different floors`,
      said: [`${split.a} ${HOW[split.how]} ${split.b}`, "The floors you planned put them on different levels"],
      question: `You asked for the ${split.a.toLowerCase()} to be ${HOW[split.how]} the ${split.b.toLowerCase()}, but the floors you chose have them on different levels. What should give?`,
      why: "Two rooms can only sit together on a floor they share. Nothing the layout does can join them across a slab.",
      affects: ["Floor allocation", "How spaces connect"],
      choices: [
        { id: "move", label: "Move one of them so they share a floor", goTo: "perfloor" },
        { id: "drop", label: "They don't have to be together", apply: (x) => ({ ...x, connections: x.connections.filter((c) => c !== split) }) },
      ],
    });
  }

  // a table far bigger, or far smaller, than the people who will sit at it
  const seats = n(r.diningSeats);
  const eaters = h.total + (r.guests === "often" ? 2 : 0);
  if (seats !== null && eaters > 0 && (seats >= eaters + 4 || seats < h.total)) add({
    id: "x-dining", title: "The dining table and the household",
    said: [`Dining seats: ${seats}`, `${h.total} live here${r.guests === "often" ? ", with guests often" : ""}`],
    question: seats < h.total
      ? `The table seats ${seats} but ${h.total} people live here. Should it be bigger?`
      : `The table seats ${seats} for a household of ${h.total}. Did you mean it to be that big?`,
    why: "The dining size sets the room, and a dining room is one of the hardest things to change later.",
    affects: ["Dining size", "Cost"],
    choices: [
      { id: "fit", label: `${Math.max(4, Math.ceil(eaters / 2) * 2)} seats, for the people who live here`, apply: (x) => ({ ...x, diningSeats: Math.max(4, Math.ceil(eaters / 2) * 2) }) },
      { id: "keep", label: `Keep ${seats} seats` },
    ],
  });

  // more bedrooms than the plot and the floors can hold, or fewer than the family needs
  const need = suggestedBedrooms(r);
  if (!flats && r.bedrooms < need && !r.touched.includes("bedrooms")) add({
    id: "x-beds", title: "Bedrooms and the family",
    said: [`Bedrooms: ${r.bedrooms}`, `${h.total} people, ${h.couples} couple${h.couples === 1 ? "" : "s"}${r.guests === "often" ? ", guests often" : ""}`],
    question: `The family works out at about ${need} bedrooms and the plan has ${r.bedrooms}. Which is right?`,
    why: "One bedroom per couple, adult or elder unit, one per two children, and a guest room when guests stay often.",
    affects: ["Bedroom count", "Floor allocation", "Cost"],
    choices: [
      { id: "more", label: `Make it ${need} bedrooms`, apply: (x) => ({ ...x, bedrooms: need, touched: [...x.touched, "bedrooms"] }) },
      { id: "keep", label: `Keep ${r.bedrooms}; some will share`, apply: (x) => ({ ...x, touched: [...x.touched, "bedrooms"] }) },
    ],
  });

  // a lift asked for in a single-storey house
  if (r.lift && r.floors === 1) add({
    id: "x-lift", title: "A lift in a single-storey house",
    said: ["Lift: yes", "Floors: ground only"],
    question: "There is only one floor, so a lift has nowhere to go. Keep it?",
    why: "A lift takes about 3 m² on every floor it serves and needs a pit; on one floor it is only cost.",
    affects: ["Core layout", "Cost"],
    choices: [
      { id: "drop", label: "No lift", apply: (x) => ({ ...x, lift: false }) },
      { id: "floors", label: "I meant more than one floor", goTo: "floors" },
    ],
  });

  // a budget that cannot be what they meant
  const [lo, hi] = r.budget;
  if (hi > 0 && lo > hi) add({
    id: "x-budget-range", title: "The budget reads backwards",
    said: [`From ${lakhs(lo)}`, `To ${lakhs(hi)}`],
    question: "The lower end of the budget is above the upper end. Which way round is it?",
    why: "Everything priced in the brief is compared against this range.",
    affects: ["Budget"],
    choices: [{ id: "swap", label: `${lakhs(hi)} to ${lakhs(lo)}`, apply: (x) => ({ ...x, budget: [hi, lo] as [number, number] }) }, { id: "edit", label: "I'll set it again", goTo: "budget" }],
  });

  return out;
}

// ---------------------------------------------------------------------------
// Rechecks: the same fact, asked again in other words
// ---------------------------------------------------------------------------
export type Recheck = {
  id: string;
  /** The fact this is really about, for the log. */
  about: string;
  question: string;
  why: string;
  /** Only ask when the client has already answered the first version. */
  when: (r: Requirements) => boolean;
  /** What they said the first time, in the words of this question. */
  current: (r: Requirements) => string;
  options: (r: Requirements) => Choice[];
};

/** Asked late, in different words, so an answer that does not match the first one can be caught. */
export const RECHECKS: Recheck[] = [
  {
    id: "re-dining", about: "Dining seats",
    question: "Picture the whole family sitting down together for a festival meal. How many chairs are round the table?",
    why: "People answer this differently from \"how many seats?\", and the dining room is sized from it.",
    when: (r) => r.diningSeats !== null && r.dining,
    current: (r) => `${r.diningSeats} seats`,
    options: (r): Choice[] => [
      ...[4, 6, 8, 10, 12].map((k): Choice => ({ id: `s${k}`, label: `${k} chairs`, apply: (x) => ({ ...x, diningSeats: k }) })),
      { id: "same", label: `The ${r.diningSeats} I already said` },
    ],
  },
  {
    id: "re-vastu", about: "Vastu",
    question: "If following Vastu to the letter meant the kitchen got less daylight, which would you keep?",
    why: "It separates a family who want Vastu followed strictly from one who want it where it is free.",
    when: (r) => r.vastu !== "none",
    current: (r) => ({ strict: "Vastu strictly", balanced: "Vastu with flexibility", basic: "Vastu for the main rooms", none: "" })[r.vastu],
    options: (): Choice[] => [
      { id: "vastu", label: "Vastu, even at the cost of the light", apply: (x: Requirements) => ({ ...x, vastu: "strict" }) },
      { id: "light", label: "The daylight; Vastu where it is free", apply: (x: Requirements) => ({ ...x, vastu: "balanced" }) },
      { id: "main", label: "Vastu for the mandir, kitchen and entrance only", apply: (x: Requirements) => ({ ...x, vastu: "basic" }) },
    ],
  },
  {
    id: "re-elders", about: "Where the elders sleep",
    question: "On an ordinary evening, would the eldest person in the house be climbing stairs to get to bed?",
    why: "It is the same question as the ground-floor bedroom, asked the way it is actually lived.",
    when: (r) => r.members.some((m) => m.kind === "elders" || m.kind === "grandparent") && r.floors > 1,
    current: (r) => (r.members.some((m) => (m.kind === "elders" || m.kind === "grandparent") && m.groundFloor) ? "A bedroom on the ground floor" : "Upstairs is fine"),
    options: (): Choice[] => [
      { id: "ground", label: "No, they sleep on the entrance floor", apply: (x: Requirements) => ({ ...x, members: x.members.map((m) => (m.kind === "elders" || m.kind === "grandparent" ? { ...m, groundFloor: true } : m)) }) },
      { id: "lift", label: "They go up, but by lift", apply: (x: Requirements) => ({ ...x, lift: true, members: x.members.map((m) => (m.kind === "elders" || m.kind === "grandparent" ? { ...m, groundFloor: false } : m)) }) },
      { id: "stairs", label: "Yes, stairs are fine for them", apply: (x: Requirements) => ({ ...x, members: x.members.map((m) => (m.kind === "elders" || m.kind === "grandparent" ? { ...m, groundFloor: false } : m)) }) },
    ],
  },
  {
    id: "re-guests", about: "Guests",
    question: "In a normal year, how many nights does someone from outside the family sleep in the house?",
    why: "\"Often\" means different things to different families, and a guest room is a whole bedroom.",
    when: () => true,
    current: (r) => ({ often: "Guests stay often", sometimes: "Guests stay sometimes", rarely: "Guests rarely stay" })[r.guests],
    options: (): Choice[] => [
      { id: "often", label: "More than a month a year", apply: (x: Requirements) => ({ ...x, guests: "often" }) },
      { id: "sometimes", label: "A few weeks", apply: (x: Requirements) => ({ ...x, guests: "sometimes" }) },
      { id: "rarely", label: "Hardly ever", apply: (x: Requirements) => ({ ...x, guests: "rarely" }) },
    ],
  },
  {
    id: "re-budget", about: "Budget",
    question: "If the first drawings came back ten per cent over, would you find the money or cut the house?",
    why: "It says whether the number given is a ceiling or a target, which changes what gets designed.",
    when: (r) => r.budget[1] > 0,
    current: (r) => `${lakhs(r.budget[0])} to ${lakhs(r.budget[1])}`,
    options: (): Choice[] => [
      { id: "ceiling", label: "Cut the house; the number is a ceiling" },
      { id: "target", label: "Find the money; the number is a target" },
      { id: "revise", label: "I'd rather set the budget again", goTo: "budget" },
    ],
  },
];

/** The rechecks worth asking for this client, newest answers first. */
export const rechecksFor = (r: Requirements) => RECHECKS.filter((x) => x.when(r));

/** A recheck answered differently from the first time is a contradiction to settle, not a silent change. */
export function recheckClash(r: Requirements, x: Recheck, chosen: Choice): Clash | null {
  const before = x.current(r);
  const after = chosen.label;
  if (!chosen.apply) return null;
  const next = chosen.apply(r);
  if (JSON.stringify(next) === JSON.stringify(r)) return null;
  return {
    id: `x-${x.id}`, title: `${x.about} changed`,
    said: [before, after],
    question: `Earlier you said ${before.toLowerCase()}, and just now ${after.toLowerCase()}. Which should the design follow?`,
    why: "Both answers are kept in the brief so nothing is lost; the design follows the one you pick here.",
    affects: [x.about],
    choices: [
      { id: "new", label: `Use ${after.toLowerCase()}`, apply: chosen.apply },
      { id: "old", label: `Keep ${before.toLowerCase()}` },
    ],
  };
}

export type { Connection };

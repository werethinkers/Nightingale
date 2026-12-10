// The guided "question flow" onboarding: a longer, friendlier brief than the studio's quick dialog,
// matching the product's voice-first flow (plot → surroundings → family → spaces → style → Vastu →
// budget → review → generate). Everything it collects maps onto the SAME HomeBrief the generator
// already understands, so "generate" here is the real parametric engine, not a mock-up.
import type { Side } from "./plan";
import type { StyleId } from "./styles";
import { DEFAULT_BRIEF, briefFromText, type HomeBrief } from "./generator";

export type ProjectType = "new-house" | "apartment" | "renovation" | "rooms";
export type VastuLevel = "strict" | "balanced" | "basic" | "none";
export type SideCondition = "house" | "open" | "road";

export type WizardAnswers = {
  projectType: ProjectType;
  name: string;
  city: string;

  // plot & surroundings
  plotW: number; plotD: number; facing: Side;
  left: SideCondition; right: SideCondition; rear: SideCondition;

  // household
  familyMode: "joint" | "nuclear";
  adults: number; kids: number; elderly: number;
  elderlyFriendly: boolean; wheelchair: boolean; workFromHome: boolean;

  // spaces
  floors: 1 | 2;
  bedrooms: number;
  drawingRoom: boolean; dining: boolean; puja: boolean; study: boolean; store: boolean; utility: boolean;
  parking: HomeBrief["parking"]; sitout: boolean; garden: boolean;

  // key-space preferences
  kitchen: "closed" | "open";
  attachedMaster: boolean;
  pujaGroundOnly: boolean;
  noRoomAbovePuja: boolean;
  pujaNearGarden: boolean;

  // style
  style: StyleId;

  // vastu
  vastu: VastuLevel;

  // budget & timeline
  budgetCr: [number, number];
  includeConstruction: boolean; includeInteriors: boolean; includeFurniture: boolean; includeAppliances: boolean; includeLandscape: boolean;
  timelineMonths: [number, number];

  // relationships (informational — the generator already keeps circulation-adjacent rooms together)
  adjacency: string[]; // e.g. "Kitchen ↔ Dining"
};

export const DEFAULT_ANSWERS: WizardAnswers = {
  projectType: "new-house",
  name: "",
  city: "Bengaluru",
  plotW: DEFAULT_BRIEF.plotW, plotD: DEFAULT_BRIEF.plotD, facing: "e",
  left: "house", right: "house", rear: "open",
  familyMode: "joint",
  adults: 2, kids: 1, elderly: 2,
  elderlyFriendly: true, wheelchair: false, workFromHome: false,
  floors: 2,
  bedrooms: 5,
  drawingRoom: true, dining: true, puja: true, study: false, store: false, utility: true,
  parking: "car", sitout: true, garden: true,
  kitchen: "closed",
  attachedMaster: true,
  pujaGroundOnly: true,
  noRoomAbovePuja: true,
  pujaNearGarden: true,
  style: "traditional",
  vastu: "balanced",
  budgetCr: [1.5, 2.0],
  includeConstruction: true, includeInteriors: true, includeFurniture: false, includeAppliances: false, includeLandscape: false,
  timelineMonths: [12, 14],
  adjacency: ["Kitchen ↔ Dining", "Mandir ↔ Garden"],
};

export const SPACE_OPTIONS: { key: keyof WizardAnswers | "bedrooms"; label: string }[] = [
  { key: "bedrooms", label: "Bedrooms" },
  { key: "drawingRoom", label: "Drawing room" },
  { key: "dining", label: "Dining" },
  { key: "puja", label: "Mandir" },
  { key: "study", label: "Study / WFH" },
  { key: "store", label: "Store" },
  { key: "utility", label: "Utility / wash" },
  { key: "sitout", label: "Sit-out" },
  { key: "garden", label: "Garden" },
];

/** The total headcount living in the home — drives room scale and how many bedrooms we suggest. */
export function headcount(a: WizardAnswers): number {
  return a.adults + a.kids + a.elderly;
}

export function answersToBrief(a: WizardAnswers): HomeBrief {
  return {
    ...DEFAULT_BRIEF,
    name: a.name || undefined,
    city: a.city,
    plotW: a.plotW, plotD: a.plotD, facing: a.facing,
    floors: a.floors,
    bedrooms: a.bedrooms,
    bathrooms: Math.max(1, Math.min(a.bedrooms + 1, a.bedrooms <= 1 ? 1 : a.bedrooms)),
    attachedMaster: a.attachedMaster,
    kitchen: a.kitchen,
    dining: a.dining,
    puja: a.puja,
    study: a.study || a.workFromHome,
    utility: a.utility,
    store: a.store,
    parking: a.parking,
    sitout: a.sitout,
    garden: a.garden,
    adults: a.adults, kids: a.kids, elderly: a.elderly,
    elderlyGround: a.elderlyFriendly && a.elderly > 0,
    vastu: a.vastu !== "none",
    style: a.style,
    sideSetback: a.left === "house" || a.right === "house" ? 900 : 1200,
    rearSetback: a.rear === "open" ? 900 : 600,
  };
}

/** One sentence ("2500 sq ft plot, two brothers, G+3, 5 bedrooms and mandir") filled across several
 *  screens at once — the "Talk or type" step. Reuses the same parser the studio's voice brief uses. */
export function mergeVoiceBrief(a: WizardAnswers, text: string): { answers: WizardAnswers; understood: string[]; missing: string[] } {
  const base = answersToBrief(a);
  const { brief, understood, missing } = briefFromText(text, base);
  return {
    answers: {
      ...a,
      plotW: brief.plotW, plotD: brief.plotD, facing: brief.facing,
      floors: brief.floors, bedrooms: brief.bedrooms,
      kitchen: brief.kitchen, dining: brief.dining, puja: brief.puja, study: brief.study,
      parking: brief.parking, sitout: brief.sitout, garden: brief.garden,
      elderly: brief.elderly > 0 ? Math.max(a.elderly, brief.elderly) : a.elderly,
      elderlyFriendly: brief.elderlyGround || a.elderlyFriendly,
      vastu: brief.vastu ? (a.vastu === "none" ? "balanced" : a.vastu) : "none",
      style: brief.style,
    },
    understood, missing,
  };
}

export const STEP_LABELS = [
  "Get started", "Project type", "Plot details", "Surroundings", "Household", "Spaces",
  "Key spaces", "Design style", "Vastu & preferences", "Budget & timeline", "Space relationships",
  "Review brief", "Designing", "Your home",
] as const;
export type StepId = typeof STEP_LABELS[number];

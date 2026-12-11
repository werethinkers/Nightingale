// The client's answers to the New design questions, kept as a requirements brief.
// toBrief() turns them into what the floor-plan generator understands, and requirementsText()
// writes them out as a plain-text document the client can read and download.
import { DEFAULT_BRIEF, floorLabel, levelName, type FloorCount, type FloorUse, type HomeBrief } from "./generator";
import { STYLES, type StyleId } from "./styles";
import { formatFtIn, MM_PER_FT } from "./units";
import type { Plan, Side } from "./plan";

export type Creating = "new-house" | "apartment" | "renovate" | "redesign";
export type Neighbour = "house" | "open" | "road";
export type Rear = "house" | "open" | "garden" | "road";
export type Household = "joint" | "nuclear" | "couple" | "individual";
export type KitchenType = "open" | "closed" | "convertible" | "dual";
export type VastuLevel = "strict" | "balanced" | "basic" | "none";
export type Parking = HomeBrief["parking"];
export type Connection = { a: string; b: string; how: "direct" | "near" | "apart" };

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
  household: Household;
  elders: number; adults: number; children: number;
  needs: { elderly: boolean; childSafety: boolean; wheelchair: boolean; wfh: boolean };
  bedrooms: number; bathrooms: number; attachedMaster: boolean; eldersOnGround: boolean;
  drawingRoom: boolean; dining: boolean; mandir: boolean; garden: boolean; sitout: boolean;
  utility: boolean; store: boolean; study: boolean;
  parking: Parking;
  kitchen: KitchenType;
  mandirKind: "dedicated" | "integrated";
  mandirPrefs: { lowFloor: boolean; nothingAbove: boolean; nearGarden: boolean };
  style: StyleId;
  connections: Connection[];
  vastu: VastuLevel;
  prefs: string[];
  budget: [number, number]; // lakhs
  include: string[];
  timeline: string;
  notes: string;
};

export const CREATING: Record<Creating, { label: string; sub: string }> = {
  "new-house": { label: "Build a new house", sub: "From the plot up, every floor planned" },
  apartment: { label: "Design an apartment", sub: "One flat inside a building" },
  renovate: { label: "Renovate my home", sub: "Rework an existing house" },
  redesign: { label: "Redesign some rooms", sub: "Selected rooms only" },
};
export const HOUSEHOLD: Record<Household, string> = { joint: "Joint family", nuclear: "Nuclear family", couple: "Couple", individual: "Living alone" };
export const KITCHEN: Record<KitchenType, { label: string; sub: string }> = {
  closed: { label: "Closed", sub: "Walls and a door, smells stay in" },
  open: { label: "Open", sub: "Open to the dining area" },
  convertible: { label: "Convertible", sub: "Open, with a sliding partition" },
  dual: { label: "Dual", sub: "A show kitchen plus a wet kitchen for heavy cooking" },
};
export const VASTU: Record<VastuLevel, { label: string; sub: string }> = {
  strict: { label: "Strict", sub: "Every room in its Vastu direction" },
  balanced: { label: "Balanced", sub: "Vastu for the key rooms, practical for the rest" },
  basic: { label: "Basic", sub: "Main entrance, kitchen and mandir only" },
  none: { label: "Not required", sub: "Plan for light and flow only" },
};
export const PREFS = ["Natural light and ventilation", "Privacy for family areas", "Separate guest access", "Low-maintenance materials", "Rainwater harvesting", "Solar-ready roof"];
export const INCLUDE = ["Construction", "Interiors", "Furniture", "Appliances", "Landscape", "Approvals"];
export const TIMELINES = ["6 to 9 months", "9 to 12 months", "12 to 14 months", "14 to 18 months", "More than 18 months", "Not decided"];
export const HOW: Record<Connection["how"], string> = { direct: "directly connected to", near: "close to", apart: "kept away from" };
export const SPACE_NAMES = ["Entrance", "Living room", "Drawing room", "Dining", "Kitchen", "Mandir", "Master bedroom", "Elders' bedroom", "Kids' room", "Study", "Utility", "Staircase", "Garden", "Parking"];
export const CONNECTION_IDEAS: Connection[] = [
  { a: "Kitchen", b: "Dining", how: "direct" },
  { a: "Drawing room", b: "Entrance", how: "direct" },
  { a: "Elders' bedroom", b: "Mandir", how: "near" },
  { a: "Kitchen", b: "Utility", how: "direct" },
  { a: "Master bedroom", b: "Drawing room", how: "apart" },
];

export const DEFAULT_REQUIREMENTS: Requirements = {
  creating: "new-house", name: "", city: DEFAULT_BRIEF.city,
  plotW: DEFAULT_BRIEF.plotW, plotD: DEFAULT_BRIEF.plotD, facing: DEFAULT_BRIEF.facing,
  left: "house", right: "house", rear: "house",
  floors: 2, floorUse: "one-home", stilt: false, lift: false,
  household: "nuclear", elders: 0, adults: 2, children: 1,
  needs: { elderly: false, childSafety: false, wheelchair: false, wfh: false },
  bedrooms: 3, bathrooms: 3, attachedMaster: true, eldersOnGround: false,
  drawingRoom: false, dining: true, mandir: true, garden: false, sitout: true, utility: true, store: false, study: false,
  parking: "car", kitchen: "closed", mandirKind: "dedicated", mandirPrefs: { lowFloor: true, nothingAbove: false, nearGarden: false },
  style: "warm-earthy", connections: [{ a: "Kitchen", b: "Dining", how: "direct" }], vastu: "balanced", prefs: ["Natural light and ventilation"],
  budget: [75, 150], include: ["Construction", "Interiors"], timeline: "12 to 14 months", notes: "",
};

/** Space left at the sides and back of the plot, from what is next to it. */
export function setbacks(r: Pick<Requirements, "left" | "right" | "rear">) {
  const side = r.left === "house" && r.right === "house" ? 0 : 600;
  const rear = r.rear === "garden" ? 1500 : 900;
  return { sideSetback: side, rearSetback: rear };
}

/** What the floor-plan generator needs from the answers. */
export function toBrief(r: Requirements): HomeBrief {
  const multi = r.floors > 1;
  return {
    ...DEFAULT_BRIEF,
    name: r.name.trim() || undefined,
    city: r.city, plotW: r.plotW, plotD: r.plotD, facing: r.facing,
    floors: r.floors, floorUse: multi ? r.floorUse : "one-home", stilt: multi && r.floorUse === "flats" && r.stilt, lift: multi && r.lift,
    bedrooms: r.bedrooms, bathrooms: r.bathrooms, attachedMaster: r.attachedMaster,
    // convertible is open with a partition; dual keeps a closed kitchen and uses the utility as the wet kitchen
    kitchen: r.kitchen === "open" || r.kitchen === "convertible" ? "open" : "closed",
    dining: r.dining, drawingRoom: r.drawingRoom, puja: r.mandir,
    study: r.study || r.needs.wfh, utility: r.utility || r.kitchen === "dual", store: r.store,
    parking: r.parking, sitout: r.sitout, garden: r.garden,
    adults: r.adults, kids: r.children, elderly: r.elders,
    elderlyGround: r.elders > 0 && multi && r.eldersOnGround,
    wheelchair: r.needs.wheelchair,
    vastu: r.vastu !== "none",
    style: r.style,
    ...setbacks(r),
  };
}

/** Answers filled from a brief that was said or typed, so the client can check them. */
export function fromBrief(b: HomeBrief, base: Requirements = DEFAULT_REQUIREMENTS): Requirements {
  return {
    ...base,
    name: b.name ?? base.name, city: b.city, plotW: b.plotW, plotD: b.plotD, facing: b.facing,
    floors: b.floors, floorUse: b.floorUse, stilt: b.stilt, lift: b.lift,
    bedrooms: b.bedrooms, bathrooms: b.bathrooms, attachedMaster: b.attachedMaster,
    kitchen: b.kitchen, dining: b.dining, drawingRoom: b.drawingRoom, mandir: b.puja, study: b.study, utility: b.utility, store: b.store,
    parking: b.parking, sitout: b.sitout, garden: b.garden,
    adults: b.adults, children: b.kids, elders: b.elderly, eldersOnGround: b.elderlyGround,
    needs: { ...base.needs, wheelchair: b.wheelchair, wfh: b.study, elderly: base.needs.elderly || b.elderly > 0 },
    vastu: b.vastu ? (base.vastu === "none" ? "balanced" : base.vastu) : "none",
    style: b.style,
    left: b.sideSetback ? "open" : base.left, right: b.sideSetback ? "open" : base.right,
  };
}

// ------------------------------------------------------------------ the written document
export type DocSection = { id: string; step: string; title: string; rows: [string, string][]; notes?: string[] };

const sqft = (w: number, d: number) => Math.round((w / MM_PER_FT) * (d / MM_PER_FT));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SIDE = { n: "North", s: "South", e: "East", w: "West" } as const;
const PARK = { none: "None", bike: "Two-wheelers only", car: "One car", "two-cars": "Two cars" } as const;
const NEIGHBOUR = { house: "A house", open: "Open land", road: "A road" } as const;
const REAR = { ...NEIGHBOUR, garden: "A garden" } as const;
export const lakhs = (l: number) => (l >= 100 ? `₹${(l / 100).toFixed(l % 100 ? 2 : 0).replace(/\.?0+$/, "")} Cr` : `₹${l} L`);

export function requirementsDoc(r: Requirements): DocSection[] {
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  const styleName = STYLES.find((s) => s.id === r.style)?.name ?? r.style;
  const needs = [r.needs.elderly && "elderly-friendly", r.needs.childSafety && "child safety", r.needs.wheelchair && "wheelchair access", r.needs.wfh && "works from home"].filter(Boolean) as string[];
  const spaces = ["Living room", r.drawingRoom && "Drawing room", r.dining && "Dining", r.study && "Study", r.utility && "Utility and wash", r.store && "Store", r.sitout && "Sit-out", r.garden && "Garden", r.lift && multi && "Lift"].filter(Boolean) as string[];
  const mandirPrefs = [r.mandirPrefs.lowFloor && "on the ground or first floor", r.mandirPrefs.nothingAbove && "no toilet or bedroom above it", r.mandirPrefs.nearGarden && "next to a garden or sit-out"].filter(Boolean) as string[];
  const s: DocSection[] = [
    {
      id: "project", step: "creating", title: "The project",
      rows: [
        ["Project", r.name.trim() || "Not named yet"],
        ["What we are creating", CREATING[r.creating].label],
        ["City", r.city],
      ],
      notes: r.creating === "new-house" ? undefined : ["The first design is drawn as a new layout on this plot. Existing walls can be traced in the studio from a drawing."],
    },
    {
      id: "plot", step: "property", title: "The plot",
      rows: [
        ["Size", `${formatFtIn(r.plotW)} frontage × ${formatFtIn(r.plotD)} deep`],
        ["Area", `${sqft(r.plotW, r.plotD).toLocaleString("en-IN")} sq ft (${Math.round((r.plotW * r.plotD) / 1e6)} m²)`],
        ["Road faces", SIDE[r.facing]],
        ["Left side", NEIGHBOUR[r.left]],
        ["Right side", NEIGHBOUR[r.right]],
        ["Rear", REAR[r.rear]],
      ],
    },
    {
      id: "floors", step: "floors", title: "Floors",
      rows: [
        ["Height", floorLabel(r.floors)],
        ...(multi ? [["Use", flats ? `A separate flat on each floor${r.stilt ? ", stilt parking on the ground" : ""}` : "One home over all floors"] as [string, string]] : []),
        ...(multi ? [["Lift", r.lift ? "Yes, beside the stair" : "No"] as [string, string]] : []),
      ],
    },
    {
      id: "family", step: "household", title: "Who lives here",
      rows: [
        ["Family", HOUSEHOLD[r.household]],
        ["People", [r.elders && plural(r.elders, "parent or elder", "parents or elders"), r.adults && plural(r.adults, "adult"), r.children && plural(r.children, "child", "children")].filter(Boolean).join(", ") || "Not given"],
        ["Special needs", needs.length ? needs.join(", ") : "None"],
      ],
    },
    {
      id: "spaces", step: "spaces", title: "Spaces",
      rows: [
        [flats ? "Bedrooms per flat" : "Bedrooms", `${r.bedrooms}${r.attachedMaster ? ", master with attached bath" : ""}`],
        [flats ? "Bathrooms per flat" : "Bathrooms", String(r.bathrooms)],
        ...(r.elders > 0 && multi && !flats ? [["Elders' room", r.eldersOnGround ? "On the ground floor, with its own bath" : "Upstairs"] as [string, string]] : []),
        ["Kitchen", `${KITCHEN[r.kitchen].label}. ${KITCHEN[r.kitchen].sub}.`],
        ...(r.mandir ? [["Mandir", `${r.mandirKind === "dedicated" ? "A dedicated room" : "An integrated unit"}${mandirPrefs.length ? `, ${mandirPrefs.join(", ")}` : ""}`] as [string, string]] : []),
        ["Parking", PARK[r.parking]],
        ["Other spaces", spaces.join(", ")],
      ],
    },
    {
      id: "connections", step: "connections", title: "How spaces connect",
      rows: r.connections.length ? r.connections.map((c) => [c.a, `${HOW[c.how]} ${c.b.toLowerCase()}`]) : [["Preferences", "None given"]],
      notes: r.connections.length ? ["These are for the architect's review. The first plan follows Vastu and room sizes, and may not meet every one yet."] : undefined,
    },
    {
      id: "look", step: "style", title: "Look and Vastu",
      rows: [
        ["Design style", styleName],
        ["Vastu", `${VASTU[r.vastu].label}. ${VASTU[r.vastu].sub}.`],
        ["Also important", r.prefs.length ? r.prefs.join(", ") : "Nothing else"],
      ],
    },
    {
      id: "budget", step: "budget", title: "Budget and timeline",
      rows: [
        ["Budget", `${lakhs(r.budget[0])} to ${r.budget[1] >= 300 ? "₹3 Cr or more" : lakhs(r.budget[1])}`],
        ["Budget covers", r.include.length ? r.include.join(", ") : "Not said"],
        ["Timeline", r.timeline],
      ],
    },
  ];
  if (r.notes.trim()) s.push({ id: "notes", step: "review", title: "Notes", rows: [], notes: [r.notes.trim()] });
  return s;
}

/** A short line for each generated floor, added to the document after the design is made. */
export function generatedSection(levels: Plan[]): DocSection {
  return {
    id: "generated", step: "review", title: "The design we generated",
    rows: levels.map((p, i) => [levels.length > 1 ? levelName(i) : "Floor plan", p.rooms.filter((r) => r.kind !== "garden").map((r) => r.name).join(", ")]),
  };
}

const WIDTH = 72;
const wrap = (text: string, width: number) => {
  const out: string[] = []; let line = "";
  for (const w of text.split(/\s+/)) {
    if (line && (line + " " + w).length > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out.length ? out : [""];
};

/** The requirements as a plain-text document: a title block, then one numbered section each. */
export function requirementsText(r: Requirements, opts: { levels?: Plan[]; date?: Date } = {}) {
  const sections = requirementsDoc(r);
  if (opts.levels?.length) sections.push(generatedSection(opts.levels));
  const date = (opts.date ?? new Date()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const title = r.name.trim() || "Home requirements";
  const centre = (t: string) => " ".repeat(Math.max(0, Math.floor((WIDTH - t.length) / 2))) + t;
  const L: string[] = [
    "═".repeat(WIDTH),
    centre("NIGHTINGALE"),
    centre(title.toUpperCase()),
    centre(`${CREATING[r.creating].label} · ${floorLabel(r.floors)} · ${r.city}`),
    centre(`Prepared ${date}`),
    "═".repeat(WIDTH),
    "",
  ];
  const KEY = 24;
  sections.forEach((s, i) => {
    const head = `${i + 1}. ${s.title.toUpperCase()}`;
    L.push(head, "─".repeat(head.length));
    for (const [k, v] of s.rows) {
      const lines = wrap(v, WIDTH - KEY - 3);
      const key = k ? `${k} ` : "";
      L.push(`  ${key}${".".repeat(Math.max(1, KEY - key.length))} ${lines[0]}`);
      for (const more of lines.slice(1)) L.push(`  ${" ".repeat(KEY)} ${more}`);
    }
    for (const n of s.notes ?? []) for (const [j, line] of wrap(n, WIDTH - 4).entries()) L.push(`  ${j ? "  " : "• "}${line}`);
    L.push("");
  });
  L.push("─".repeat(WIDTH), "Made with Nightingale. Plans follow NBC room minimums. Check local", "bye-laws for setbacks and height before approval.", "");
  return L.join("\n");
}

export function requirementsFileName(r: Requirements) {
  const base = (r.name.trim() || "home").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "home";
  return `${base}-requirements.txt`;
}

/** Save the text as a .txt file in the browser. */
export function downloadText(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

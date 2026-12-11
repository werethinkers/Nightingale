// Voice v2: free, offline command parser. Speech comes from the browser (Web Speech API);
// this file turns a sentence into precise, already-resolved plan edits.
// Precision rules:
//  1. Every value snaps to a known vocabulary (rooms, 200+ materials, 40 rugs, furniture, trade terms).
//  2. Room lengths need an explicit unit. Furniture params default to mm (trade convention) and are range-checked.
//  3. Anything ambiguous returns a question with one-tap answers instead of an edit.
//  4. One sentence can hold several edits ("paint the kitchen sage and make its floor walnut").
//     They are resolved in order on a scratch copy and land as ONE undo step.
//  5. Geometry edits keep the plan tiled: resizing a room moves the shared wall, so the neighbour
//     grows or shrinks by the same amount. Furniture never lands on other furniture or a door swing.
import { WALL_FINISHES, FLOOR_FINISHES, CEILINGS, RUGS, RUG_SIZES, MATERIAL_BY_ID, type Material } from "./library";
import {
  type Plan, type Room, type Furniture, type Side, type Opening, type Light, uid, resizeRoom, moveEdge, neighbours, validAnchors,
  ANCHOR_LABEL, type Anchor, fitsAt, placeFurniture, addOpening, checkPlan, fillGaps, findGaps, formatLen, clamp, isOutdoor, splitRoom,
} from "./plan";
import { FURNITURE_CATALOG, type FurnitureKind, schemaFor, validateParam, formatParam, buildComponents, type ParamDef } from "./furniture";
import { parseLength, wordsToDigits } from "./units";
import { STYLES, applyStyle, type StyleId } from "./styles";
import { briefFromText, type HomeBrief } from "./generator";

export type ViewMode = "2d" | "iso" | "3d" | "ar" | "inspect" | "walk" | "elevation";
export type Option = { label: string; command: string };

export type Edit =
  | { kind: "plan"; chip: string; say: string; apply: (p: Plan) => Plan; highlight: string[]; rooms?: string[]; furniture?: string[] }
  | { kind: "view"; mode: ViewMode; chip: string; say: string; inspect?: { id: string; mode?: "solid" | "xray" | "exploded" | "section" } }
  | { kind: "undo"; chip: string; say: string }
  | { kind: "redo"; chip: string; say: string }
  | { kind: "cost"; chip: string; say: string; roomId?: string }
  | { kind: "costDelta"; chip: string; say: string }
  | { kind: "select"; id: string; chip: string; say: string }
  | { kind: "options"; roomId?: string; category?: string; tab?: "browse" | "estimate"; chip: string; say: string }
  | { kind: "generate"; brief: HomeBrief; chip: string; say: string };

export type ParseResult =
  | { ok: true; edits: Edit[]; chips: string[]; heard: string; plan: Plan; rooms: string[]; furniture: string[] }
  | { ok: false; clarify: string; options?: Option[]; heard: string; done?: Edit[] };

export type ParseContext = { plan: Plan; selectedId?: string | null; lastRoomIds?: string[]; lastFurnitureIds?: string[] };

// ------------------------------------------------------------------ text utils
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const tolerance = (len: number) => (len <= 4 ? 0 : len <= 6 ? 1 : len <= 10 ? 2 : 3);

function findPhrase(words: string[], phrase: string): { start: number; end: number; dist: number } | null {
  const pw = phrase.split(" ");
  let best: { start: number; end: number; dist: number } | null = null;
  for (let i = 0; i + pw.length <= words.length; i++) {
    const cand = words.slice(i, i + pw.length).join(" ");
    const d = levenshtein(cand, phrase);
    if (d <= tolerance(phrase.replace(/ /g, "").length) && (!best || d < best.dist)) best = { start: i, end: i + pw.length, dist: d };
  }
  return best;
}

/** Hindi / Hinglish → English keywords. Applied word by word before parsing. */
const HINGLISH: Record<string, string> = {
  deewar: "wall", deewaar: "wall", diwar: "wall", deewaron: "walls", diwaron: "walls", deewarein: "walls", farsh: "floor", farash: "floor", zameen: "floor",
  chhat: "ceiling", chat: "ceiling", rang: "colour", dikhao: "show", dikha: "show", dekhao: "show", hatao: "remove", hata: "remove", nikalo: "remove",
  jodo: "add", lagao: "add", daalo: "add", dalo: "add", chaudai: "width", chaurai: "width", chaudaai: "width", lambai: "length", lambaai: "length",
  unchai: "height", oonchai: "height", kharcha: "cost", kharch: "cost", keemat: "cost", kimat: "cost", daam: "cost", kitna: "how much", wapas: "undo",
  hara: "green", neela: "blue", lal: "red", safed: "white", peela: "yellow", gulabi: "pink", kala: "black", bhoora: "brown",
  kamra: "room", kamre: "room", rasoi: "kitchen", washroom: "toilet", khidki: "window", darwaza: "door", darwaja: "door", batti: "light",
  almari: "wardrobe", almirah: "wardrobe", kursi: "chair", mez: "table", palang: "bed", chhota: "smaller", chota: "smaller", chhoti: "smaller",
  bada: "bigger", badi: "bigger", kona: "corner", kone: "corner", khiskao: "move", sarkao: "move", hilao: "move", ghumao: "rotate",
  upar: "up", neeche: "down", baayen: "left", baaye: "left", daayen: "right", daaye: "right", uttar: "north", dakshin: "south", purab: "east", poorab: "east", paschim: "west",
  aur: "and", phir: "then", mein: "in", me: "in", main: "in", ka: "", ki: "", ke: "", ko: "", kar: "", karo: "", kardo: "", do: "", dijiye: "", please: "",
  uh: "", uhh: "", um: "", umm: "", hmm: "", er: "", erm: "", okay: "", ok: "", just: "", actually: "", basically: "",
  the: "", a: "", an: "", its: "it", isko: "it", usko: "it", ise: "it", use: "it",
};

export function normalize(text: string): string {
  const t = wordsToDigits(
    text.toLowerCase().replace(/[’']/g, "'")
      .replace(/(\d)\s*'\s*(\d+)\s*"?/g, "$1 feet $2 inches").replace(/(\d)\s*'/g, "$1 feet").replace(/(\d)\s*"/g, "$1 inches")
      .replace(/(\d)\s*x\s*(\d)/g, "$1 by $2").replace(/bouclé/g, "boucle")
      .replace(/[^a-z0-9.\s-]/g, " ").replace(/-/g, " "),
  );
  return t.split(/\s+/).filter(Boolean).map((w) => (w in HINGLISH ? HINGLISH[w] : w)).filter(Boolean).join(" ");
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Words that are commands or places, never furniture names (stops "corner" matching "counter"). */
const COMMAND_WORDS = new Set(["corner", "corners", "centre", "center", "middle", "wall", "walls", "north", "south", "east", "west", "left", "right", "up", "down",
  "floor", "ceiling", "colour", "color", "paint", "move", "rotate", "turn", "remove", "delete", "bigger", "smaller", "wider", "longer", "add", "make", "show"]);

// ------------------------------------------------------------------ vocab
type Hit = { id: string; start: number; end: number; dist: number; len: number };
function matchVocab(words: string[], entries: [string, string][]): Hit | null {
  let best: Hit | null = null;
  for (const [phrase, id] of entries) {
    const h = findPhrase(words, phrase);
    if (!h) continue;
    const len = phrase.length;
    if (!best || h.dist < best.dist || (h.dist === best.dist && len > best.len)) best = { id, ...h, len };
  }
  return best;
}
const COLOR_ALIASES: Record<string, string> = {
  white: "ivory-white", "off white": "warm-white", beige: "sand-beige", green: "sage-green", "light green": "mint", blue: "sky-blue", "light blue": "powder-blue",
  "dark blue": "navy", pink: "blush-pink", yellow: "mustard", grey: "light-grey", gray: "light-grey", "dark grey": "charcoal", "dark gray": "charcoal",
  purple: "lavender", orange: "terracotta", red: "terracotta", brown: "mocha", "blue pottery": "in-rajasthani-blue-pottery-tile", madhubani: "in-madhubani-wall-art-panel",
  "lime plaster": "in-lime-plaster-araish",
};
const FLOOR_ALIASES: Record<string, string> = {
  tile: "vitrified-tile", tiles: "vitrified-tile", vitrified: "vitrified-tile", ceramic: "ceramic-antiskid", "anti skid": "ceramic-antiskid",
  marble: "italian-marble", "white marble": "italian-marble", makrana: "indian-marble", wood: "oak", wooden: "oak", hardwood: "oak",
  kota: "kota-stone", cement: "concrete", athangudi: "athangudi", "blue pottery": "in-rajasthani-blue-pottery-tile", jaisalmer: "st-jaisalmer-yellow",
};
const entriesOf = (list: Material[], aliases: Record<string, string> = {}): [string, string][] => [
  ...list.map((m) => [normalize(m.name), m.id] as [string, string]),
  ...list.filter((m) => !/^(in|st|wd|met|fab|ceil)-/.test(m.id)).map((m) => [m.id.replace(/-/g, " "), m.id] as [string, string]),
  ...Object.entries(aliases).filter(([, id]) => MATERIAL_BY_ID.has(id)),
];
let _wall: [string, string][] | null = null, _floor: [string, string][] | null = null, _ceil: [string, string][] | null = null, _furn: [string, string][] | null = null;
const wallEntries = () => (_wall ??= entriesOf(WALL_FINISHES, COLOR_ALIASES));
const floorEntries = () => (_floor ??= entriesOf(FLOOR_FINISHES, FLOOR_ALIASES));
const ceilEntries = () => (_ceil ??= [...entriesOf(CEILINGS), ["pop", "ceil-plain-pop-white"], ["false ceiling", "ceil-gypsum-board-false-ceiling"], ["gypsum", "ceil-gypsum-board-false-ceiling"], ["cove", "ceil-cove-gypsum-with-light-trough"], ["wooden", "ceil-wooden-slat-ceiling"]]);
const furnitureEntries = () => (_furn ??= Object.entries(FURNITURE_CATALOG).flatMap(([k, v]) => v.aliases.map((a) => [a, k] as [string, string])));
const rugEntries = (): [string, string][] => [...RUGS.map((r) => [r.name.toLowerCase(), r.id] as [string, string]), ...(["geometric", "persian", "moroccan", "dhurrie", "botanical", "jute"] as const).map((s) => [s, `style:${s}`] as [string, string])];

// ------------------------------------------------------------------ rooms
type RoomRef = { kind: "rooms"; ids: string[] } | { kind: "ambiguous"; options: Room[]; word: string } | { kind: "none" };
const ORDINALS: Record<string, string> = { first: "1", second: "2", third: "3", fourth: "4", fifth: "5" };

export function resolveRooms(text: string, plan: Plan): RoomRef {
  const words = text.split(" ").map((w) => ORDINALS[w] ?? w);
  const t = words.join(" ");
  if (/\b(all rooms|every room|whole house|entire house|all the rooms|sab|saare|everywhere)\b/.test(t))
    return { kind: "rooms", ids: plan.rooms.filter((r) => !isOutdoor(r)).map((r) => r.id) };
  if (/\b(all bedrooms|every bedroom|bedrooms)\b/.test(t)) {
    const ids = plan.rooms.filter((r) => r.kind === "bedroom").map((r) => r.id);
    if (ids.length) return { kind: "rooms", ids };
  }
  // full room names; several exact names ("living and dining") select several rooms
  const scored = plan.rooms
    .map((r) => ({ r, len: normalize(r.name).length, hit: findPhrase(words, normalize(r.name)) }))
    .filter((x) => x.hit)
    .sort((a, b) => a.hit!.dist - b.hit!.dist || b.len - a.len);
  if (scored.length) {
    const exact: typeof scored = [];
    for (const s of scored.filter((s) => s.hit!.dist === 0))
      if (!exact.some((e) => s.hit!.start < e.hit!.end && e.hit!.start < s.hit!.end)) exact.push(s);
    if (exact.length > 1) return { kind: "rooms", ids: exact.sort((a, b) => a.hit!.start - b.hit!.start).map((e) => e.r.id) };
    const top = scored[0];
    const ties = scored.filter((s) => s.hit!.dist === top.hit!.dist && s.len === top.len);
    if (top.hit!.dist > 0 && ties.length > 1) return { kind: "ambiguous", options: ties.map((x) => x.r), word: "room" };
    // a generic name ("bedroom") inside a longer exact match only counts once
    return { kind: "rooms", ids: [top.r.id] };
  }
  const num = t.match(/\b(bedroom|toilet|room)\s*(?:number\s*)?(\d)\b|\b(\d)\s*(?:st|nd|rd|th)?\s*(bedroom|toilet)\b/);
  if (num) {
    const r = plan.rooms.find((x) => normalize(x.name) === `${num[1] ?? num[4]} ${num[2] ?? num[3]}`);
    if (r) return { kind: "rooms", ids: [r.id] };
  }
  const typeWords: [RegExp, Room["kind"][]][] = [
    [/\bmaster\b/, ["bedroom"]], [/\bbed ?room\b/, ["bedroom"]], [/\b(toilet|bath|bathroom|loo)\b/, ["toilet"]],
    [/\b(living|hall|lounge|drawing room)\b/, ["living"]], [/\bdining\b/, ["dining"]], [/\bkitchen\b/, ["kitchen"]],
    [/\b(puja|pooja|mandir|temple)\b/, ["puja"]], [/\b(stair|staircase|stairs)\b/, ["stair"]], [/\b(garden|lawn)\b/, ["garden"]],
    [/\b(porch|parking|garage)\b/, ["porch"]], [/\b(sit out|sitout|verandah|veranda)\b/, ["sitout"]], [/\butility\b/, ["utility"]],
    [/\b(study|office)\b/, ["study", "office"]], [/\b(passage|corridor|lobby)\b/, ["passage"]], [/\bbalcony\b/, ["balcony"]], [/\bstore\b/, ["store"]],
  ];
  for (const [re, kinds] of typeWords) {
    if (!re.test(t)) continue;
    let cands = plan.rooms.filter((r) => kinds.includes(r.kind));
    if (/\bmaster\b/.test(t) && cands.some((r) => /master/i.test(r.name))) cands = cands.filter((r) => /master/i.test(r.name));
    if (cands.length === 1) return { kind: "rooms", ids: [cands[0].id] };
    if (cands.length > 1) return { kind: "ambiguous", options: cands, word: t.match(re)![0] };
  }
  return { kind: "none" };
}

// ------------------------------------------------------------------ geometry words
const SIDE_WORDS: Record<string, Side> = { north: "n", south: "s", east: "e", west: "w", top: "n", bottom: "s", right: "e", left: "w", up: "n", down: "s" };
const SIDE_NAME: Record<Side, string> = { n: "north", s: "south", e: "east", w: "west" };
function parseAnchor(t: string): Anchor[] | null {
  const c = t.match(/\b(north|south|top|bottom)?\s*(east|west|left|right)?\s*corner\b/);
  if (c) {
    const ns = c[1] ? (SIDE_WORDS[c[1]] === "n" ? "n" : "s") : null, ew = c[2] ? (SIDE_WORDS[c[2]] === "e" ? "e" : "w") : null;
    if (ns && ew) return [(ns + ew) as Anchor];
    return (["nw", "ne", "sw", "se"] as Anchor[]).filter((a) => (!ns || a[0] === ns) && (!ew || a[1] === ew));
  }
  const w = t.match(/\b(north|south|east|west|top|bottom|left|right)\s*(?:side\s*)?wall\b|\bwall\s*(?:on the\s*)?(north|south|east|west)\b/);
  if (w) return [SIDE_WORDS[w[1] ?? w[2]] as Anchor];
  if (/\b(centre|center|middle)\b/.test(t)) return ["centre"];
  if (/\b(a|any)?\s*wall\b/.test(t) && /\b(against|to|on)\b/.test(t)) return ["n", "s", "e", "w"];
  return null;
}
const dirOf = (t: string): Side | null => {
  const m = t.match(/\b(north|south|east|west|left|right|up|down)(?:wards)?\b/);
  return m ? SIDE_WORDS[m[1]] : null;
};

// ------------------------------------------------------------------ furniture params
const PARAM_WORDS: [RegExp, string[]][] = [
  [/\barm(s| rest| height)?\b/, ["armHeight"]], [/\bseat height\b|\bseat\b(?! foam)/, ["seatHeight"]], [/\bback ?(pitch|angle|rake)\b/, ["backPitch"]],
  [/\bcushion(s)? (thickness|thick)\b|\bcushion\b/, ["cushionThickness", "cushions"]], [/\bheadboard\b/, ["headboardHeight", "tufting"]],
  [/\bleg(s)? (style|shape)\b|\b(cabriole|turned|tapered|sabre|block) legs?\b/, ["legStyle"]], [/\blegs?\b/, ["legHeight", "legStyle"]],
  [/\bcollar(s)?\b/, ["legCollar"]], [/\bbolt(s)?\b|\bfixing\b/, ["legBolt"]], [/\binsert(s)?\b/, ["insert"]], [/\bglide(s)?\b|\bcastor(s)?\b/, ["glides"]],
  [/\bnail ?head(s)? (spacing|apart|pitch)\b|\bnails? (spacing|apart)\b|\bapart\b|\btouching\b/, ["nailheadSpacing"]],
  [/\bnail ?head(s)? size\b|\bnail size\b/, ["nailheadSize"]], [/\bnail ?head(s)?\b|\bnails\b|\bstuds\b/, ["nailheadFinish", "nailheadSize"]],
  [/\bpiping\b|\bwelt\b|\bcord\b/, ["piping"]], [/\btufting\b|\btufted\b|\bbuttoned\b|\bchesterfield\b/, ["tufting"]],
  [/\bseat foam density\b|\bfoam density\b|\bdensity\b/, ["seatFoamDensity"]], [/\bback foam\b/, ["backFoamDensity"]], [/\bfoam\b/, ["seatFoam", "seatFoamDensity"]],
  [/\bwrap\b|\bdacron\b/, ["wrap"]], [/\bspring(s)?\b|\bwebbing\b/, ["springs"]], [/\bbase ?board\b|\bbase\b/, ["baseBoard"]],
  [/\bfabric\b|\bupholster(y|ed)?\b|\bcover\b|\bvelvet\b|\bboucle\b|\blinen\b|\bleather\b|\bchenille\b|\bjute\b/, ["fabric"]],
  [/\bframe (wood|timber)\b|\bwood\b|\btimber\b/, ["frameWood"]], [/\bframe finish\b|\bfinish\b|\bpolish\b|\blacquer\b/, ["frameFinish", "nailheadFinish", "handle"]],
  [/\bframe\b/, ["frameWood", "frameFinish"]], [/\bhandle(s)?\b|\bknob(s)?\b/, ["handle"]], [/\bshutter(s)?\b|\bdoors?\b/, ["shutters", "shutter"]],
  [/\bmattress\b|\bqueen\b|\bking\b/, ["mattress"]], [/\bstorage\b|\bhydraulic\b/, ["storage"]], [/\bdrawer(s)?\b/, ["drawers"]],
  [/\brecline\b/, ["recline"]], [/\btop\b/, ["top", "topThickness"]], [/\bseats\b|\bseater\b/, ["seats"]], [/\barm style\b|\brolled arm\b|\btrack arm\b/, ["armStyle"]],
  [/\bwidth\b|\bwide\b|\bwider\b|\bnarrower\b/, ["width"]], [/\bdepth\b|\bdeep\b|\bdeeper\b/, ["depth"]], [/\bheight\b|\btall\b|\btaller\b|\bshorter\b/, ["height"]],
];

function enumMatch(def: Extract<ParamDef, { type: "enum" }>, words: string[]): { value: string; label: string; dist: number; len: number } | null {
  let best: { value: string; label: string; dist: number; len: number } | null = null;
  for (const o of def.options) for (const phrase of [o.label.toLowerCase(), ...(o.aliases ?? [])]) {
    const h = findPhrase(words, normalize(phrase));
    if (h && (!best || h.dist < best.dist || (h.dist === best.dist && phrase.length > best.len))) best = { value: o.value, label: o.label, dist: h.dist, len: phrase.length };
  }
  return best;
}

// ------------------------------------------------------------------ helpers
const fname = (f: Furniture) => FURNITURE_CATALOG[f.kind]?.name.toLowerCase() ?? f.kind;
const roomOf = (plan: Plan, f: Furniture) => plan.rooms.find((r) => r.id === f.roomId);
const where = (plan: Plan, f: Furniture) => roomOf(plan, f)?.name ?? "the plan";

function anchorOf(room: Room, f: Furniture): string {
  const cx = f.x + f.w / 2 - room.x, cy = f.y + f.h / 2 - room.y;
  const ns = cy < room.h / 3 ? "north" : cy > (room.h * 2) / 3 ? "south" : "";
  const ew = cx < room.w / 3 ? "west" : cx > (room.w * 2) / 3 ? "east" : "";
  return ns && ew ? `${ns}-${ew} corner` : ns || ew ? `${ns || ew} side` : "centre";
}

/** Largest distance (≤ want) a piece can slide in a direction without hitting anything. */
function maxSlide(plan: Plan, f: Furniture, room: Room, dir: Side, want: number) {
  const dx = dir === "e" ? 1 : dir === "w" ? -1 : 0, dy = dir === "s" ? 1 : dir === "n" ? -1 : 0;
  let ok = 0;
  for (let d = 10; d <= want + 0.1; d += 10) {
    if (fitsAt(plan, { ...f, x: f.x + dx * d, y: f.y + dy * d }, room)) ok = d; else break;
  }
  if (ok < want && fitsAt(plan, { ...f, x: f.x + dx * want, y: f.y + dy * want }, room)) ok = want;
  return ok;
}

type Ctx = ParseContext & { heard: string };
type ClauseOut = { edits: Edit[]; rooms?: string[]; furniture?: string[] } | { clarify: string; options?: Option[] };
const ask = (clarify: string, options?: Option[]): ClauseOut => ({ clarify, options });

// ------------------------------------------------------------------ clause parser
function parseClause(raw: string, ctx: Ctx): ClauseOut {
  const text = normalize(raw);
  const words = text.split(" ");
  const { plan } = ctx;
  const rName = (id: string) => plan.rooms.find((r) => r.id === id)?.name ?? id;
  const opt = (label: string, command: string): Option => ({ label, command });
  const selectedFurniture = plan.furniture.find((f) => f.id === ctx.selectedId);
  const selectedRoom = plan.rooms.find((r) => r.id === ctx.selectedId);

  if (!text) return ask("I didn't catch that. Try “paint the living room sage green”.");

  // ---- 1. undo / redo
  if (/\b(undo|go back|cancel that)\b/.test(text)) return { edits: [{ kind: "undo", chip: "undo", say: "Undone." }] };
  if (/\bredo\b/.test(text)) return { edits: [{ kind: "redo", chip: "redo", say: "Redone." }] };

  // ---- 2. a whole new plan by voice
  if (/\b(\d\s*bhk|bhk|floor plan for|design (my|a) (house|home)|new (house|home|plan)|plot)\b/.test(text) && /\b(plot|by|feet|ft|metre|meter|bhk|facing)\b/.test(text) && !/\bpaint|floor of\b/.test(text)) {
    const { brief, missing, understood } = briefFromText(raw);
    if (missing.length) {
      const base = raw.trim();
      const opts: Option[] = missing.includes("plot size")
        ? [opt("30 × 40 ft", `${base} on a 30 by 40 feet plot`), opt("30 × 50 ft", `${base} on a 30 by 50 feet plot`), opt("40 × 60 ft", `${base} on a 40 by 60 feet plot`)]
        : missing.includes("which way the plot faces")
          ? (["North", "South", "East", "West"] as const).map((f) => opt(`${f}-facing`, `${base} ${f.toLowerCase()} facing`))
          : [opt("feet", `${base.replace(/(\d)\s*(by|x)\s*(\d+)/, "$1 by $3 feet")}`), opt("metres", `${base.replace(/(\d)\s*(by|x)\s*(\d+)/, "$1 by $3 metres")}`)];
      return ask(`To draw it exactly I need the ${missing.join(" and the ")}.${understood.length ? ` So far: ${understood.join(", ")}.` : ""}`, opts);
    }
    return { edits: [{ kind: "generate", brief, chip: `generate · ${understood.join(" · ")}`, say: `Drawing a ${understood.join(", ")} home. Every room meets the NBC minimum and the rooms tile the plot with no gaps.` }] };
  }

  // ---- 3. views
  const viewOf = (): ViewMode | null =>
    /\b(iso|isometric|axonometric)\b/.test(text) ? "iso" : /\b(3d|three d|3 d|perspective)\b/.test(text) ? "3d" : /\b(2d|two d|2 d|plan view|top view|floor plan)\b/.test(text) ? "2d"
      : /\b(ar|augmented|in my room|on my floor)\b/.test(text) ? "ar" : /\b(walk ?through|fly ?through|walk around)\b/.test(text) ? "walk" : /\b(elevation|facade|fa[cç]ade|front view)\b/.test(text) ? "elevation" : null;
  const v = viewOf();
  if (v && /\b(show|view|switch|open|go|back|see|start)\b|^(iso|3d|2d|ar)$/.test(text) && !/\b(paint|move|add)\b/.test(text))
    return { edits: [{ kind: "view", mode: v, chip: `view = ${v.toUpperCase()}`, say: { "2d": "Showing the 2D plan.", iso: "Showing the isometric view.", "3d": "Showing 3D perspective.", ar: "Opening AR.", walk: "Starting the walk-through.", elevation: "Showing the front elevation.", inspect: "" }[v] }] };

  // ---- 3b. split a room in two (the new wall gets a door; the halves tile the old room exactly)
  if (/\b(split|divide|partition)\b/.test(text) && /\b(two|2|half|halves|parts?|rooms)\b|0\.5/.test(text)) {
    const ref = resolveRooms(text, plan);
    const ids = ref.kind === "rooms" ? ref.ids : selectedRoom ? [selectedRoom.id] : [];
    if (ref.kind === "ambiguous") return ask(`Which one?`, ref.options.map((o) => opt(o.name, `split the ${o.name.toLowerCase()} in two`)));
    if (ids.length !== 1) return ask("Which room should I split? For example “split the living room in two”.");
    const r = plan.rooms.find((x) => x.id === ids[0])!;
    const axis: "x" | "y" = /\b(across|horizontal|horizontally|north south|front back)\b/.test(text) ? "y" : /\b(vertical|vertically|lengthwise|east west|left right|side by side)\b/.test(text) ? "x" : r.w >= r.h ? "x" : "y";
    const len = /\b(feet|foot|ft|mm|cm|m|metres?|meters?|inch|inches)\b/.test(text) ? parseLength(text.replace(/\b(two|2|0\.5)\b/, " ")) : null;
    const at = axis === "x" ? r.x + (len && len < r.w ? len : Math.round(r.w / 2)) : r.y + (len && len < r.h ? len : Math.round(r.h / 2));
    const res = splitRoom(plan, r.id, axis, at);
    if (!res.ok) return ask(res.reason);
    const after = res.plan;
    const [a, b] = res.moved.map((id) => after.rooms.find((x) => x.id === id)!);
    return { edits: [{ kind: "plan", chip: `split ${r.name} → ${formatLen(axis === "x" ? a.w : a.h)} + ${formatLen(axis === "x" ? b.w : b.h)}`,
      say: `${r.name} is now two rooms, ${a.name} and ${b.name}, with a door between them. Rename them by saying “rename ${b.name.toLowerCase()} to study”.`,
      highlight: res.moved, rooms: res.moved,
      apply: (p) => { p.rooms = structuredClone(after.rooms); p.furniture = structuredClone(after.furniture); p.openings = structuredClone(after.openings); p.lights = structuredClone(after.lights); return p; } }], rooms: res.moved };
  }

  // ---- 4. cost
  if (/\b(how much (did|does) (that|it|this) (add|cost|change)|what did that (add|cost)|difference|delta)\b/.test(text)) return { edits: [{ kind: "costDelta", chip: "read cost change", say: "" }] };
  if (/\b(cost|budget|estimate|price|how much|total|boq)\b/.test(text) && !/\b(paint|make|set|change|move|add)\b/.test(text)
    && !/\b(open|show|see|view)\b.*\b(estimate|estimation|budget|quotation|quote)\b|\b(options?|products?|shopping list|buy list|quotation)\b/.test(text)) {
    const ref = resolveRooms(text, plan);
    return { edits: [{ kind: "cost", chip: ref.kind === "rooms" && ref.ids.length === 1 ? `read cost · ${rName(ref.ids[0])}` : "read cost estimate", say: "", roomId: ref.kind === "rooms" && ref.ids.length === 1 ? ref.ids[0] : undefined }] };
  }

  // ---- 5. style presets
  const style = STYLES.find((s) => new RegExp(`\\b${s.name.toLowerCase()}\\b`).test(text) || (s.id === "warm-earthy" && /\bearthy\b/.test(text)));
  if (style && /\b(style|look|theme|make it|apply|go|feel)\b/.test(text))
    return { edits: [{ kind: "plan", chip: `style = ${style.name}`, say: `Applied the ${style.name} style: ${style.blurb.toLowerCase()}.`, apply: (p) => applyStyle(p, style.id as StyleId), highlight: plan.rooms.map((r) => r.id) }] };

  // ---- 6. checks and fixes
  if (/\b(fill|close) (the )?gaps?\b|\bno gaps?\b/.test(text)) {
    const n = findGaps(plan).length;
    if (!n) return { edits: [{ kind: "plan", chip: "gaps: none", say: "There are no gaps. The rooms already tile the plan.", apply: (p) => p, highlight: [] }] };
    return { edits: [{ kind: "plan", chip: `fill ${n} gap${n > 1 ? "s" : ""}`, say: `Filled ${n} gap${n > 1 ? "s" : ""} with passage space.`, apply: (p) => fillGaps(structuredClone(p)), highlight: [] }] };
  }
  if (/\b(fix|solve|resolve) (all|every|the)?\s*(issues|problems|clearance|clearances|overlaps?|collisions?)\b|\bfix (it|everything)\b/.test(text)) {
    const fixes = checkPlan(plan).filter((i) => i.fix);
    if (!fixes.length) return { edits: [{ kind: "plan", chip: "no issues", say: "Nothing to fix. No overlaps, no blocked doors.", apply: (p) => p, highlight: [] }] };
    return { edits: [{ kind: "plan", chip: `fix ${fixes.length} issue${fixes.length > 1 ? "s" : ""}`, say: `Fixed ${fixes.length} issue${fixes.length > 1 ? "s" : ""}: ${fixes.slice(0, 3).map((f) => f.text.toLowerCase()).join("; ")}.`,
      apply: (p) => { let q = p; for (const i of checkPlan(q)) if (i.fix) q = i.fix.apply(q); return q; }, highlight: fixes.flatMap((f) => f.ids) }] };
  }

  const ref = resolveRooms(text, plan);
  const targetRooms = (): string[] | ClauseOut => {
    if (ref.kind === "rooms") return ref.ids;
    if (ref.kind === "ambiguous") return ask(`Which ${ref.word}?`, ref.options.map((o) => opt(o.name, ctx.heard.replace(new RegExp(`\\b${ref.word}\\b`, "i"), o.name) === ctx.heard ? `${ctx.heard} in ${o.name}` : ctx.heard.replace(new RegExp(`\\b${ref.word}\\b`, "i"), o.name))));
    if (selectedRoom) return [selectedRoom.id];
    if (ctx.lastRoomIds?.length) return ctx.lastRoomIds;
    return ask("Which room? Say the room name, for example “kitchen” or “master bedroom”.", plan.rooms.filter((r) => !isOutdoor(r)).slice(0, 8).map((r) => opt(r.name, `${ctx.heard} in ${r.name}`)));
  };

  // ---- 7. rename
  const rn = text.match(/\brename\b(.*)\bto\b (.+)$/) || text.match(/\bcall (?:it|this) (.+)$/);
  if (rn) {
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    if (ids.length !== 1) return ask("Rename one room at a time. Which room?");
    const name = (rn[2] ?? rn[1]).replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    return { edits: [{ kind: "plan", chip: `${rName(ids[0])}.name = "${name}"`, say: `Renamed ${rName(ids[0])} to ${name}.`, apply: (p) => { const r = p.rooms.find((x) => x.id === ids[0]); if (r) r.name = name; return p; }, highlight: ids }], rooms: ids };
  }

  // ---- furniture reference ("the wardrobe", "it", "the sofa in the living room")
  const furnHit = matchVocab(words.filter((w) => !COMMAND_WORDS.has(w)), furnitureEntries());
  const furnKind = furnHit?.id as FurnitureKind | undefined;
  const pronoun = /\b(it|this|that|them|these)\b/.test(text);
  type FRef = { items: Furniture[] } | ClauseOut;
  const furnitureRef = (allowMany = false): FRef => {
    if (furnKind) {
      let items = plan.furniture.filter((f) => f.kind === furnKind);
      if (ref.kind === "rooms" && !/\b(to|into)\b/.test(text)) items = items.filter((f) => f.roomId && ref.ids.includes(f.roomId));
      else if (ref.kind === "rooms" && items.length > 1) { const inRoom = items.filter((f) => f.roomId && ref.ids.includes(f.roomId)); if (inRoom.length) items = inRoom; }
      if (!items.length) return ask(`There is no ${FURNITURE_CATALOG[furnKind].name.toLowerCase()}${ref.kind === "rooms" ? " in " + ref.ids.map(rName).join(", ") : " in the plan"}. Add one?`,
        ref.kind === "rooms" ? [opt(`Add to ${rName(ref.ids[0])}`, `add a ${FURNITURE_CATALOG[furnKind].aliases[0]} to ${rName(ref.ids[0])}`)] : undefined);
      if (items.length > 1 && !allowMany && !/\b(all|every|both)\b/.test(text)) {
        const sel = items.find((f) => f.id === ctx.selectedId) ?? items.find((f) => ctx.lastFurnitureIds?.includes(f.id));
        if (sel) return { items: [sel] };
        return ask(`There are ${items.length} ${fname(items[0])}s. Which one?`, items.map((f) => opt(`${cap(fname(f))} · ${where(plan, f)}`, `${ctx.heard} in ${where(plan, f)}`)));
      }
      return { items };
    }
    if (pronoun || !furnKind) {
      if (selectedFurniture) return { items: [selectedFurniture] };
      const last = plan.furniture.filter((f) => ctx.lastFurnitureIds?.includes(f.id));
      if (last.length) return { items: last };
    }
    return ask("Which piece? Say its name, for example “the wardrobe” or “the sofa”, or tap it on the plan.");
  };

  // ---- options page: "show AC options for the master bedroom", "tiles for kitchen", "open the estimate"
  const wantsOptions = /\b(options?|choices|catalogue|catalog|shop|shopping|browse|brands?|products?|models?|which (ac|fan|tile|paint|geyser|chimney)|what (ac|fan|tiles?|paint|lights?))\b/.test(text);
  const wantsEstimate = /\b(estimate|estimation|budget|quotation|quote|buy list|shopping list)\b/.test(text);
  if (wantsOptions || wantsEstimate) {
    const OPT_CAT: [RegExp, string][] = [
      [/\bexhaust\b/, "exhaust"], [/\b(ac|a c|acs|air ?con\w*|aircon)\b/, "ac"], [/\b(ceiling )?fans?\b|\bpankha\b/, "fan"], [/\b(lights?|lamps?|down ?lights?|panels?)\b/, "light"],
      [/\b(paints?|colou?rs?|walls?)\b/, "paint"], [/\b(tiles?|tiling|flooring|floors?)\b/, "tile"], [/\b(geysers?|water heaters?)\b/, "geyser"], [/\bchimneys?\b/, "chimney"],
      [/\b(switch(es)?|sockets?)\b/, "switch"], [/\b(curtains?|blinds|drapes)\b/, "curtain"], [/\bmattress(es)?\b/, "mattress"],
    ];
    const category = furnKind && furnKind !== "rug" ? furnKind : OPT_CAT.find(([re]) => re.test(text))?.[1];
    const roomId = ref.kind === "rooms" && ref.ids.length === 1 ? ref.ids[0] : undefined;
    if (ref.kind === "ambiguous" && !wantsEstimate) return ask(`Which ${ref.word}?`, ref.options.map((o) => opt(o.name, `${ctx.heard} in ${o.name}`)));
    const rn = roomId ? rName(roomId) : null;
    if (wantsEstimate && !wantsOptions) return { edits: [{ kind: "options", tab: "estimate", roomId, chip: `options → estimate${rn ? ` · ${rn}` : ""}`, say: `Here's the estimate${rn ? ` for ${rn}` : ""} from what you've picked.` }] };
    const label = category ? (FURNITURE_CATALOG[category as FurnitureKind]?.name.toLowerCase() ?? ({ ac: "AC", fan: "fan", light: "light", paint: "paint", tile: "tile", geyser: "water heater", chimney: "chimney", switch: "switch", curtain: "curtain", mattress: "mattress", exhaust: "exhaust fan" } as Record<string, string>)[category]) : null;
    return { edits: [{ kind: "options", tab: "browse", roomId, category, chip: `options → ${rn ?? "pick a room"}${label ? ` · ${label}` : ""}`,
      say: label ? `Showing ${label} options${rn ? ` for ${rn}` : ""}.${rn ? "" : " Pick a room to see how many you need."}` : rn ? `Here's everything ${rn} needs. Pick a category.` : "Pick a room, then what you want to choose." }], rooms: roomId ? [roomId] : undefined };
  }

  // ---- 8. furniture parameters (trade vocabulary)
  const paramKeys = PARAM_WORDS.filter(([re]) => re.test(text)).flatMap(([, keys]) => keys);
  const hasParamVerb0 = /\b(set|make|change|use|switch|raise|lower|increase|decrease|reduce|up|down|to|with|in|add|give|upholster|spacing|apart)\b/.test(text);
  const isRoomGeometry = ref.kind !== "none" && !furnKind && !pronoun && /\b(wide|width|long|length|smaller|bigger|larger|wider|narrower|longer|shorter)\b/.test(text) && !selectedFurniture;
  const furnitureOnlyKeys = paramKeys.filter((k) => !["width", "depth", "height"].includes(k));
  const hasParamVerb = hasParamVerb0 || furnitureOnlyKeys.length > 0;
  if ((furnKind || pronoun || selectedFurniture || (ctx.lastFurnitureIds?.length && furnitureOnlyKeys.length)) && paramKeys.length && hasParamVerb && !/\b(move|shift|slide|rotate|turn|remove|delete)\b/.test(text) && !isRoomGeometry && !/\bwall(s)?\b|\bfloor\b|\bceiling\b/.test(text.replace(/\bwall (to|side)\b/, ""))) {
    const fr = furnitureRef(true); if (!("items" in fr)) return fr;
    const edits: Edit[] = [];
    for (const f of fr.items) {
      const schema = schemaFor(f.kind);
      const keys = paramKeys.filter((k) => schema.some((d) => d.key === k));
      if (!keys.length) return ask(`${cap(fname(f))} has no ${paramKeys[0].replace(/([A-Z])/g, " $1").toLowerCase()} setting. It has: ${schema.slice(0, 8).map((d) => d.label.toLowerCase()).join(", ")}.`);
      // number edits: absolute ("arms at 640") or relative ("arms up 20 mm", "legs 2 inches taller")
      const numDefs = keys.map((k) => schema.find((d) => d.key === k)!).filter((d) => d.type === "number");
      const enumDefs = keys.map((k) => schema.find((d) => d.key === k)!).filter((d): d is Extract<ParamDef, { type: "enum" }> => d.type === "enum");
      let done = false;
      for (const d of enumDefs) {
        const m = enumMatch(d, words);
        if (!m) continue;
        const res = validateParam(f.kind, d.key, m.value);
        if (!res.ok) return ask(res.reason);
        const before = formatParam(f.kind, d.key, f.params?.[d.key]);
        edits.push({ kind: "plan", chip: `${fname(f)}.${d.key} = ${m.label}`, say: `${cap(fname(f))} ${d.label.toLowerCase()}: ${before} → ${m.label}.`, highlight: [f.id], furniture: [f.id],
          apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) x.params = { ...(x.params ?? {}), [d.key]: res.value }; return p; } });
        done = true; break;
      }
      if (done) continue;
      const nd = numDefs[0];
      if (nd && nd.type === "number") {
        const nums = text.match(/(\d+(?:\.\d+)?)/);
        if (!nums) {
          if (enumDefs.length) return ask(`Which ${enumDefs[0].label.toLowerCase()}?`, enumDefs[0].options.slice(0, 8).map((o) => opt(o.label, `${ctx.heard} ${o.label.toLowerCase()}`)));
          return ask(`What ${nd.label.toLowerCase()}? It can be ${nd.min}–${nd.max} ${nd.unit}.`);
        }
        const unitLen = nd.unit === "mm" ? parseLength(text) : null;
        const n = unitLen ?? Number(nums[1]);
        const rel = /\b(up|raise|higher|taller|increase|more|wider|deeper|by)\b/.test(text) ? 1 : /\b(down|lower|reduce|decrease|less|shorter|narrower|shallower)\b/.test(text) ? -1 : 0;
        const cur = Number(f.params?.[nd.key] ?? (nd.key === "width" ? f.w : nd.key === "depth" ? f.h : 0));
        const value = rel ? cur + rel * n : n;
        if (nd.unit === "mm" && !unitLen && n < 30 && !rel && nd.min > 100) return ask(`${n} mm is too small for ${nd.label.toLowerCase()}. Did you mean ${n} inches (${Math.round(n * 25.4)} mm) or ${n * 10} mm?`, [opt(`${n} inches`, `${ctx.heard} inches`), opt(`${n * 10} mm`, ctx.heard.replace(String(n), String(n * 10)) + " mm")]);
        const res = validateParam(f.kind, nd.key, value);
        if (!res.ok) return ask(res.reason);
        const val = res.value as number;
        // footprint params change the plan rectangle: check it still fits
        if (nd.key === "width" || nd.key === "depth") {
          const room = roomOf(plan, f);
          const turned = f.rot === 90 || f.rot === 270;
          const nw = (nd.key === "width") !== turned ? val : f.w, nh = (nd.key === "depth") !== turned ? val : f.h;
          const trial = { ...f, w: turned ? (nd.key === "width" ? f.w : val) : nd.key === "width" ? val : f.w, h: turned ? (nd.key === "width" ? val : f.h) : nd.key === "depth" ? val : f.h };
          void nw; void nh;
          if (room && !fitsAt(plan, trial, room)) {
            const cx = clamp(trial.x, room.x, room.x + room.w - trial.w), cy = clamp(trial.y, room.y, room.y + room.h - trial.h);
            if (!fitsAt(plan, { ...trial, x: cx, y: cy }, room)) return ask(`At ${val} mm the ${fname(f)} would hit a wall, another piece or a door swing in ${room.name}. The most that fits is about ${maxFootprint(plan, f, room, nd.key)} mm.`);
            trial.x = cx; trial.y = cy;
          }
          edits.push({ kind: "plan", chip: `${fname(f)}.${nd.key} = ${val} mm`, say: `${cap(fname(f))} ${nd.label.toLowerCase()} ${cur} → ${val} mm.`, highlight: [f.id], furniture: [f.id],
            apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) { Object.assign(x, { x: trial.x, y: trial.y, w: trial.w, h: trial.h }); x.params = { ...(x.params ?? {}), [nd.key]: val }; } return p; } });
          continue;
        }
        edits.push({ kind: "plan", chip: `${fname(f)}.${nd.key} = ${val}${nd.unit === "count" ? "" : " " + nd.unit}`, say: `${cap(fname(f))} ${nd.label.toLowerCase()} ${cur || "—"} → ${val}${nd.unit === "count" ? "" : " " + nd.unit}.`, highlight: [f.id], furniture: [f.id],
          apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) x.params = { ...(x.params ?? {}), [nd.key]: val }; return p; } });
        continue;
      }
      // keyword but no value: ask with the options
      const d0 = enumDefs[0];
      if (d0) return ask(`Which ${d0.label.toLowerCase()}?`, d0.options.slice(0, 8).map((o) => opt(o.label, `${ctx.heard} ${o.label.toLowerCase()}`)));
    }
    if (edits.length) return { edits, furniture: fr.items.map((f) => f.id) };
  }

  // ---- 9. inspect a piece
  if (/\b(inspect|x ray|xray|exploded|explode|section|open up|show (me )?(the )?(inside|parts|components))\b/.test(text)) {
    const fr = furnitureRef(); if (!("items" in fr)) return fr;
    const f = fr.items[0];
    const mode = /x ?ray/.test(text) ? "xray" : /explod/.test(text) ? "exploded" : /section/.test(text) ? "section" : "solid";
    return { edits: [{ kind: "view", mode: "inspect", inspect: { id: f.id, mode }, chip: `inspect ${fname(f)} · ${mode}`, say: `Inspecting the ${fname(f)}: ${buildComponents(f.kind, f.params ?? {}, f.w, f.h).length} components.` }], furniture: [f.id] };
  }

  // ---- 10. move / rotate furniture
  // half command: a place with no verb means "move" ("sofa to the corner", "to the north wall")
  if ((furnKind || selectedFurniture || ctx.lastFurnitureIds?.length) && !/\b(move|shift|slide|push|put|place|relocate|rotate|turn|add|remove|delete|paint|make|set|change)\b/.test(text)
    && /\b(?:to|into|towards?) (?:corner|centre|center|middle|north|south|east|west)\b/.test(text)) return parseClause(`move ${raw}`, ctx);
  if (/\b(move|shift|slide|push|put|place|relocate|rotate|turn)\b/.test(text) && (furnKind || pronoun || selectedFurniture || (ref.kind !== "rooms" && ctx.lastFurnitureIds?.length)) && !/\bwall between\b/.test(text)) {
    const fr = furnitureRef(); if (!("items" in fr)) return fr;
    const f = fr.items[0];
    let room = roomOf(plan, f);
    if (!room) return ask(`The ${fname(f)} is not inside a room.`);
    // rotate
    if (/\b(rotate|turn)\b/.test(text)) {
      const deg = /\b180\b|around/.test(text) ? 180 : 90;
      const swap = deg === 90;
      const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
      const w = swap ? f.h : f.w, h = swap ? f.w : f.h;
      let t = { ...f, w, h, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), rot: (((f.rot + deg) % 360) as Furniture["rot"]) };
      if (!fitsAt(plan, t, room)) {
        t = { ...t, x: clamp(t.x, room.x, room.x + room.w - w), y: clamp(t.y, room.y, room.y + room.h - h) };
        if (!fitsAt(plan, t, room)) return ask(`Turned ${deg}°, the ${fname(f)} (${w} × ${h} mm) would hit a wall, a door swing or another piece in ${room.name}. Move it first, for example “move the ${fname(f)} to the centre”.`);
      }
      return { edits: [{ kind: "plan", chip: `${fname(f)}.rotate ${deg}°`, say: `Rotated the ${fname(f)} ${deg}°.`, highlight: [f.id], furniture: [f.id], apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) Object.assign(x, { x: t.x, y: t.y, w: t.w, h: t.h, rot: t.rot }); return p; } }], furniture: [f.id] };
    }
    // to another room
    if (ref.kind === "rooms" && ref.ids.length === 1 && ref.ids[0] !== f.roomId && /\b(to|into|in)\b/.test(text)) {
      const dest = plan.rooms.find((r) => r.id === ref.ids[0])!;
      const scratch = { ...plan, furniture: plan.furniture.filter((x) => x.id !== f.id) };
      const placed = placeFurniture(scratch, f.kind, dest);
      if (!placed) return ask(`The ${fname(f)} (${f.w} × ${f.h} mm) doesn't fit in ${dest.name} without blocking a door or another piece.`);
      return { edits: [{ kind: "plan", chip: `${fname(f)} → ${dest.name}`, say: `Moved the ${fname(f)} to ${dest.name}, ${anchorOf(dest, { ...f, ...placed })}.`, highlight: [f.id, dest.id], furniture: [f.id],
        apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) Object.assign(x, { roomId: dest.id, x: placed.x, y: placed.y, w: placed.w, h: placed.h, rot: placed.rot }); return p; } }], furniture: [f.id], rooms: [dest.id] };
    }
    room = roomOf(plan, f)!;
    // relative slide: "move the sofa 1 foot left"
    const dir = dirOf(text.replace(/\b(north|south|east|west|top|bottom|left|right)[\s-]*(east|west|left|right)?\s*corner\b|\b\w+ wall\b/g, ""));
    const dist = parseLength(text);
    if (dir && !/\bcorner\b|\bwall\b|\bcentre\b|\bcenter\b|\bmiddle\b/.test(text)) {
      if (dist == null) return ask(/\d/.test(text) ? "How far, with a unit? For example “1 foot” or “300 mm”." : `How far ${SIDE_NAME[dir]}?`, [opt("150 mm", `${ctx.heard} 150 mm`), opt("6 inches", `${ctx.heard} 6 inches`), opt("1 foot", `${ctx.heard} 1 foot`), opt("2 feet", `${ctx.heard} 2 feet`)]);
      const want = Math.round(dist);
      const can = maxSlide(plan, f, room, dir, want);
      if (can < want) return ask(can < 10 ? `The ${fname(f)} can't move ${SIDE_NAME[dir]}: it's already against a wall, a door swing or another piece.` : `Only ${formatLen(can)} (${can} mm) is free to the ${SIDE_NAME[dir]} before it hits something. Move that far?`, can >= 10 ? [opt(`Move ${can} mm`, `move the ${fname(f)} ${can} mm ${SIDE_NAME[dir]}`)] : undefined);
      const dx = dir === "e" ? want : dir === "w" ? -want : 0, dy = dir === "s" ? want : dir === "n" ? -want : 0;
      return { edits: [{ kind: "plan", chip: `${fname(f)} ${dx || dy > 0 ? "+" : ""}${dx || dy} mm ${SIDE_NAME[dir]}`, say: `Moved the ${fname(f)} ${formatLen(want)} ${SIDE_NAME[dir]}.`, highlight: [f.id], furniture: [f.id],
        apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) { x.x += dx; x.y += dy; } return p; } }], furniture: [f.id] };
    }
    const anchors = parseAnchor(text);
    if (!anchors) return ask(`Where should the ${fname(f)} go?`, [opt("A corner", `move the ${fname(f)} to the corner`), opt("North wall", `move the ${fname(f)} to the north wall`), opt("Centre", `move the ${fname(f)} to the centre`), opt("1 ft left", `move the ${fname(f)} 1 foot left`)]);
    const scratch = { ...plan, furniture: plan.furniture.filter((x) => x.id !== f.id) };
    const valid = validAnchors(scratch, f, room, anchors);
    if (!valid.length) return ask(`No ${anchors.length > 1 ? (anchors[0].length === 2 ? "corner" : "wall") : ANCHOR_LABEL[anchors[0]]} of ${room.name} has space for the ${fname(f)} (${f.w} × ${f.h} mm) without blocking a door or another piece.`,
      validAnchors(scratch, f, room, ["nw", "ne", "sw", "se", "n", "s", "e", "w"]).slice(0, 4).map((x) => opt(cap(ANCHOR_LABEL[x.a]), `move the ${fname(f)} to the ${ANCHOR_LABEL[x.a]}`)));
    if (valid.length > 1) return ask(`Which ${anchors[0].length === 2 ? "corner" : "wall"}? These have space in ${room.name}:`, valid.map((x) => opt(cap(ANCHOR_LABEL[x.a]), `move the ${fname(f)} to the ${ANCHOR_LABEL[x.a]}`)));
    const a = valid[0];
    return { edits: [{ kind: "plan", chip: `${fname(f)} → ${ANCHOR_LABEL[a.a]}`, say: `Moved the ${fname(f)} to the ${ANCHOR_LABEL[a.a]} of ${room.name}.`, highlight: [f.id], furniture: [f.id],
      apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) Object.assign(x, { x: a.x, y: a.y, w: a.w, h: a.h, rot: a.rot }); return p; } }], furniture: [f.id] };
  }

  // ---- 11. remove furniture
  if ((furnKind || selectedFurniture || ((pronoun || words.length <= 2) && ctx.lastFurnitureIds?.length)) && /\b(remove|delete|take out|get rid)\b/.test(text) && !/\b(door|window|wall|light)s?\b/.test(text)) {
    const fr = furnitureRef(); if (!("items" in fr)) return fr;
    const ids = fr.items.map((f) => f.id);
    return { edits: [{ kind: "plan", chip: fr.items.map((f) => `remove ${fname(f)} · ${where(plan, f)}`).join(", "), say: `Removed the ${fname(fr.items[0])}${fr.items.length > 1 ? "s" : ""}.`, highlight: [], apply: (p) => ({ ...p, furniture: p.furniture.filter((f) => !ids.includes(f.id)) }) }] };
  }

  // ---- 12. rugs: pattern and size
  if (/\brugs?\b|\bcarpet\b|\bdhurrie\b/.test(text) && !/\badd\b/.test(text)) {
    const rh = matchVocab(words, rugEntries());
    const size = RUG_SIZES.find((s) => new RegExp(`\\b${s.id.replace("x", " by ")}\\b`).test(text));
    const fr = furnitureRef(); if (!("items" in fr)) return fr;
    const f = fr.items[0];
    if (!rh && !size) return ask("Which pattern or size?", [opt("Persian", `${ctx.heard} persian`), opt("Moroccan", `${ctx.heard} moroccan`), opt("Dhurrie", `${ctx.heard} dhurrie`), opt("6 × 9 ft", `${ctx.heard} 6 by 9`), opt("8 × 10 ft", `${ctx.heard} 8 by 10`)]);
    const rug = rh ? (rh.id.startsWith("style:") ? RUGS.find((r) => r.style === (rh.id === "style:jute" ? "plain" : rh.id.slice(6))) : RUGS.find((r) => r.id === rh.id)) : undefined;
    const room = roomOf(plan, f);
    let geo = { x: f.x, y: f.y, w: f.w, h: f.h };
    if (size && room) {
      const turned = f.w > f.h;
      const w = turned ? size.h : size.w, h = turned ? size.w : size.h;
      if (w > room.w || h > room.h) return ask(`A ${size.label} rug is bigger than ${room.name} (${formatLen(room.w)} × ${formatLen(room.h)}).`);
      geo = { x: clamp(Math.round(f.x + f.w / 2 - w / 2), room.x, room.x + room.w - w), y: clamp(Math.round(f.y + f.h / 2 - h / 2), room.y, room.y + room.h - h), w, h };
    }
    return { edits: [{ kind: "plan", chip: `rug = ${[rug?.name, size?.label].filter(Boolean).join(" · ")}`, say: `Rug set to ${[rug?.name, size?.label].filter(Boolean).join(", ")}.`, highlight: [f.id], furniture: [f.id],
      apply: (p) => { const x = p.furniture.find((y) => y.id === f.id); if (x) { Object.assign(x, geo); if (rug) x.rug = { patternId: rug.id }; } return p; } }], furniture: [f.id] };
  }

  // ---- 13. add furniture / rugs
  if (furnKind && /\b(add|place|put|insert|need|want|get)\b/.test(text)) {
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    if (ids.length !== 1) return ask("Add furniture to one room at a time. Which room?", ids.map((id) => opt(rName(id), `add a ${FURNITURE_CATALOG[furnKind].aliases[0]} to ${rName(id)}`)));
    const room = plan.rooms.find((r) => r.id === ids[0])!;
    let f = placeFurniture(plan, furnKind, room);
    if (f && furnKind === "rug") {
      const rh = matchVocab(words, rugEntries());
      const rug = rh ? (rh.id.startsWith("style:") ? RUGS.find((r) => r.style === (rh.id === "style:jute" ? "plain" : rh.id.slice(6))) : RUGS.find((r) => r.id === rh.id)) : undefined;
      f = { ...f, rug: { patternId: rug?.id ?? "rug-natural-jute" } };
    }
    const anchors = parseAnchor(text);
    if (f && anchors) {
      const valid = validAnchors(plan, f, room, anchors);
      if (!valid.length) return ask(`No ${anchors.length > 1 ? "corner" : ANCHOR_LABEL[anchors[0]]} of ${room.name} has space for a ${fname(f)}.`);
      if (valid.length > 1) return ask("Which one?", valid.map((x) => opt(cap(ANCHOR_LABEL[x.a]), `add a ${FURNITURE_CATALOG[furnKind].aliases[0]} to the ${ANCHOR_LABEL[x.a]} of ${room.name}`)));
      f = { ...f, x: valid[0].x, y: valid[0].y, w: valid[0].w, h: valid[0].h, rot: valid[0].rot };
    }
    if (!f) return ask(`A ${FURNITURE_CATALOG[furnKind].name.toLowerCase()} (${FURNITURE_CATALOG[furnKind].w} × ${FURNITURE_CATALOG[furnKind].h} mm) doesn't fit in ${room.name} without overlapping another piece or a door swing.`);
    const placed = f;
    return { edits: [{ kind: "plan", chip: `add ${FURNITURE_CATALOG[furnKind].name} → ${room.name}`, say: `Added a ${fname(placed)} to ${room.name}, ${anchorOf(room, placed)}.`, highlight: [placed.id], furniture: [placed.id], apply: (p) => ({ ...p, furniture: [...p.furniture, structuredClone(placed)] }) }], rooms: [room.id], furniture: [placed.id] };
  }

  // ---- 14. doors, windows, lights
  const openingKind: Opening["kind"] | null = /\bwindow(s)?\b/.test(text) ? "window" : /\bdoor(s)?\b/.test(text) && !/\bdoor swing\b/.test(text) ? "door" : /\bopening\b|\barch\b/.test(text) ? "opening" : null;
  if (openingKind && /\b(add|put|make|need|create|remove|delete)\b/.test(text)) {
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    const room = plan.rooms.find((r) => r.id === ids[0])!;
    if (/\b(remove|delete)\b/.test(text)) {
      const os = plan.openings.filter((o) => ids.includes(o.roomId) && o.kind === openingKind);
      if (!os.length) return ask(`${room.name} has no ${openingKind}.`);
      if (os.length > 1 && !/\ball\b/.test(text)) return ask(`Which ${openingKind}?`, os.map((o) => opt(`${cap(SIDE_NAME[o.side])} wall`, `remove the ${openingKind} on the ${SIDE_NAME[o.side]} wall of ${room.name}`)));
      const del = os.map((o) => o.id);
      return { edits: [{ kind: "plan", chip: `remove ${openingKind} · ${room.name}`, say: `Removed the ${openingKind} from ${room.name}.`, highlight: [room.id], apply: (p) => ({ ...p, openings: p.openings.filter((o) => !del.includes(o.id)) }) }], rooms: [room.id] };
    }
    // a door between two rooms
    if (openingKind === "door" && ref.kind === "rooms" && ref.ids.length === 2) {
      const nb = neighbours(plan, ref.ids[0]).find((n) => n.room.id === ref.ids[1]);
      if (!nb) return ask(`${rName(ref.ids[0])} and ${rName(ref.ids[1])} don't share a wall.`);
      const a = plan.rooms.find((r) => r.id === ref.ids[0])!;
      const start = nb.side === "n" || nb.side === "s" ? Math.max(a.x, nb.room.x) - a.x : Math.max(a.y, nb.room.y) - a.y;
      const width = parseLength(text) ?? 900;
      if (nb.shared < width + 200) return ask(`The shared wall is only ${formatLen(nb.shared)}; a ${width} mm door needs ${width + 200} mm.`);
      const o = addOpening(plan, a.id, "door", nb.side, width, start + Math.round((nb.shared - width) / 2));
      if (!o) return ask("That door doesn't fit.");
      return { edits: [{ kind: "plan", chip: `door ${a.name} ↔ ${nb.room.name}`, say: `Added a ${width} mm door between ${a.name} and ${nb.room.name}.`, highlight: [a.id, nb.room.id], apply: (p) => ({ ...p, openings: [...p.openings, o] }) }], rooms: ref.ids };
    }
    const sm = text.match(/\b(north|south|east|west)\b/);
    const side = sm ? SIDE_WORDS[sm[1]] : null;
    const fp = plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height };
    const exterior = (s: Side) => (s === "n" ? room.y <= fp.y + 1 : s === "s" ? room.y + room.h >= fp.y + fp.h - 1 : s === "w" ? room.x <= fp.x + 1 : room.x + room.w >= fp.x + fp.w - 1) || neighbours(plan, room.id).some((n) => n.side === s && isOutdoor(n.room));
    if (!side) {
      const sides = (["n", "s", "e", "w"] as Side[]).filter((s) => openingKind !== "window" || exterior(s));
      if (!sides.length) return ask(`${room.name} has no outside wall for a window. Add a ventilator, or move it to a room on the outer wall.`);
      if (sides.length === 1) return parseClause(`${raw} on the ${SIDE_NAME[sides[0]]} wall`, ctx);
      return ask(`Which wall of ${room.name}?${openingKind === "window" ? " These face outside:" : ""}`, sides.map((s) => opt(`${cap(SIDE_NAME[s])} wall`, `${ctx.heard} on the ${SIDE_NAME[s]} wall`)));
    }
    if (openingKind === "window" && !exterior(side)) return ask(`The ${SIDE_NAME[side]} wall of ${room.name} is an inside wall. A window needs an outside wall.`);
    const width = parseLength(text.replace(/\b(north|south|east|west)\b/g, "")) ?? undefined;
    const o = addOpening(plan, room.id, openingKind, side, width);
    if (!o) return ask(`The ${SIDE_NAME[side]} wall of ${room.name} is too short for a ${openingKind}.`);
    const clash = plan.openings.find((x) => x.roomId === room.id && x.side === side && x.offset < o.offset + o.width && o.offset < x.offset + x.width);
    if (clash) return ask(`There is already a ${clash.kind} on that wall in the same place.`);
    return { edits: [{ kind: "plan", chip: `${openingKind} · ${room.name} · ${SIDE_NAME[side]} · ${o.width} mm`, say: `Added a ${o.width} mm ${openingKind} on the ${SIDE_NAME[side]} wall of ${room.name}.`, highlight: [room.id], apply: (p) => ({ ...p, openings: [...p.openings, o] }) }], rooms: [room.id] };
  }
  const lightKind: Light["kind"] | null = /\bdown ?lights?\b|\bspot ?lights?\b/.test(text) ? "downlight" : /\bpendant\b|\bchandelier\b|\bjhoomar\b/.test(text) ? "pendant" : /\bfloor lamp\b/.test(text) ? "floor-lamp" : /\btable lamp\b|\blamp\b/.test(text) ? "table-lamp" : /\bwall light\b|\bsconce\b/.test(text) ? "wall-light" : /\b(ceiling )?lights?\b/.test(text) && /\badd\b/.test(text) ? "ceiling" : null;
  if (lightKind && /\b(add|put|need|install)\b/.test(text)) {
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    const room = plan.rooms.find((r) => r.id === ids[0])!;
    const n = lightKind === "downlight" ? Math.max(2, Math.min(9, Number(text.match(/\b(\d)\b/)?.[1] ?? Math.round((room.w * room.h) / 3.2e6)))) : 1;
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    const lights: Light[] = Array.from({ length: n }, (_, i) => ({ id: uid("l"), roomId: room.id, x: Math.round(room.x + (room.w / cols) * ((i % cols) + 0.5)), y: Math.round(room.y + (room.h / rows) * (Math.floor(i / cols) + 0.5)), kind: lightKind,
      lumens: { ceiling: 1800, downlight: 700, pendant: 1200, "floor-lamp": 900, "table-lamp": 450, "wall-light": 400 }[lightKind], beam: lightKind === "downlight" ? 60 : 120, cct: 3000, mountH: lightKind === "floor-lamp" ? 1600 : lightKind === "table-lamp" ? 700 : lightKind === "wall-light" ? 1900 : lightKind === "pendant" ? plan.wallHeight - 700 : plan.wallHeight }));
    return { edits: [{ kind: "plan", chip: `${n} × ${lightKind} → ${room.name}`, say: `Added ${n > 1 ? n + " " + lightKind + "s" : "a " + lightKind.replace("-", " ")} to ${room.name}.`, highlight: [room.id], apply: (p) => ({ ...p, lights: [...p.lights, ...lights] }) }], rooms: [room.id] };
  }

  // ---- 15. move a shared wall: "move the wall between kitchen and dining 1 foot east"
  if (/\bwall between\b/.test(text) && ref.kind === "rooms" && ref.ids.length === 2) {
    const nb = neighbours(plan, ref.ids[0]).find((n) => n.room.id === ref.ids[1]);
    if (!nb) return ask(`${rName(ref.ids[0])} and ${rName(ref.ids[1])} don't share a wall.`);
    const dist = parseLength(text), dir = dirOf(text.replace(/\bwall\b/g, ""));
    if (dist == null || !dir) return ask("Which way and how far, with a unit? For example “1 foot east”.");
    const a = plan.rooms.find((r) => r.id === ref.ids[0])!;
    const vertical = nb.side === "e" || nb.side === "w";
    if (vertical !== (dir === "e" || dir === "w")) return ask(`That wall runs ${vertical ? "north–south, so it can move east or west" : "east–west, so it can move north or south"}.`);
    const coord = nb.side === "e" ? a.x + a.w : nb.side === "w" ? a.x : nb.side === "s" ? a.y + a.h : a.y;
    const delta = (dir === "e" || dir === "s" ? 1 : -1) * Math.round(dist);
    const res = moveEdge(plan, a.id, nb.side, coord + delta);
    if (!res.ok) return ask(res.reason);
    return { edits: [geometryEdit(plan, res.plan, res.moved, `wall ${a.name}|${nb.room.name} ${delta > 0 ? "+" : ""}${delta} mm`)], rooms: res.moved };
  }

  // ---- 16. room size: absolute or relative, neighbours absorb the change
  const relWord = text.match(/\b(smaller|bigger|larger|wider|narrower|longer|shorter|reduce|increase|shrink|expand|extend)\b/);
  const dimWord = text.match(/\b(wide|width|breadth|long|length|deep|depth)\b/);
  if ((relWord || dimWord) && !furnKind) {
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    if (ids.length !== 1) return ask("Resize one room at a time. Which room?", ids.map((id) => opt(rName(id), ctx.heard.replace(/\b(all rooms|bedrooms)\b/, rName(id)))));
    const room = plan.rooms.find((r) => r.id === ids[0])!;
    const mm = parseLength(text);
    const sideM = text.match(/\b(?:from|on) the (north|south|east|west)\b|\b(north|south|east|west) side\b|\btowards? (?:the )?(.+)$/);
    let prefer: Side | undefined;
    if (sideM?.[1] || sideM?.[2]) prefer = SIDE_WORDS[sideM[1] ?? sideM[2]];
    else if (sideM?.[3]) { const tr = resolveRooms(normalize(sideM[3]), plan); if (tr.kind === "rooms") prefer = neighbours(plan, room.id).find((n) => n.room.id === tr.ids[0])?.side; }
    let dim: "w" | "h" | null = dimWord ? (/wide|width|breadth/.test(dimWord[1]) ? "w" : "h") : relWord && /wider|narrower/.test(relWord[1]) ? "w" : relWord && /longer|shorter/.test(relWord[1]) ? "h" : null;
    if (prefer) dim = prefer === "e" || prefer === "w" ? "w" : "h";
    if (relWord) {
      const sign = /smaller|narrower|shorter|reduce|shrink/.test(relWord[1]) ? -1 : 1;
      if (mm == null) {
        if (/\d/.test(text)) return ask("By how much, with a unit? For example “by 1 foot” or “by 300 mm”.");
        return ask(`By how much should ${room.name} get ${relWord[1]}? The neighbouring room changes by the same amount.`, ["6 inches", "1 foot", "2 feet", "500 mm"].map((a) => opt(a, `${ctx.heard} by ${a}`)));
      }
      const dims: ("w" | "h")[] = dim ? [dim] : ["w", "h"];
      const works = dims.map((d) => ({ d, res: resizeRoom(plan, room.id, d, (d === "w" ? room.w : room.h) + sign * Math.round(mm), prefer) })).filter((x) => x.res.ok);
      if (!works.length) {
        const r0 = resizeRoom(plan, room.id, dims[0], (dims[0] === "w" ? room.w : room.h) + sign * Math.round(mm), prefer);
        return ask(r0.ok ? "That change isn't possible." : r0.reason);
      }
      if (works.length > 1) return ask(`${cap(relWord[1])} in width (east–west, now ${formatLen(room.w)}) or length (north–south, now ${formatLen(room.h)})?`, [opt("Width", `${ctx.heard} in width`), opt("Length", `${ctx.heard} in length`)]);
      dim = works[0].d;
      return sizeEdit(plan, room, dim, (dim === "w" ? room.w : room.h) + sign * Math.round(mm), prefer, ctx);
    }
    if (mm == null) return ask("What size, with a unit? For example “14 feet 6 inches” or “4.4 metres”.");
    if (mm < 600 || mm > 30000) return ask(`${formatLen(mm)} looks wrong for a room. Please say the size again.`);
    return sizeEdit(plan, room, dim ?? "w", Math.round(mm), prefer, ctx);
  }

  // ---- 17. palette (multi-room): "primary wall sage green", "accent wall terracotta"
  const pal = text.match(/\b(primary|accent|main) (wall|floor)\b/) || text.match(/\b(wet) (area )?floor\b/);
  if (pal) {
    const key = pal[1] === "wet" ? "wet-floor" : pal[2] === "floor" ? "floor" : pal[1] === "accent" ? "accent-wall" : "primary-wall";
    const isFloorKey = key.includes("floor");
    const hit = matchVocab(words.filter((w) => !["primary", "accent", "main", "wall", "floor"].includes(w)), isFloorKey ? floorEntries() : wallEntries());
    if (!hit) return ask(`Which ${isFloorKey ? "floor" : "colour"} for the ${key.replace("-", " ")}?`);
    const m = MATERIAL_BY_ID.get(hit.id)!;
    const affected = plan.rooms.filter((r) => r.wallColor === `palette:${key}` || r.floor === `palette:${key}`);
    return { edits: [{ kind: "plan", chip: `palette.${key} = ${m.name}`, say: `${cap(key.replace("-", " "))} is now ${m.name}${affected.length ? ` in ${affected.length} room${affected.length > 1 ? "s" : ""}` : ""}.`, highlight: affected.map((r) => r.id),
      apply: (p) => { p.palette = { ...p.palette, [key]: { label: cap(key.replace("-", " ")), kind: isFloorKey ? "floor" : "wall", materialId: m.id } }; if (!affected.length) for (const r of p.rooms) if (!isOutdoor(r) && !isFloorKey && key === "primary-wall") r.wallColor = `palette:${key}`; return p; } }], rooms: affected.map((r) => r.id) };
  }

  // ---- 18. ceiling, floor, walls
  if (/\b(ceiling|false ceiling)\b/.test(text)) {
    const hit = matchVocab(words.filter((w) => w !== "ceiling"), ceilEntries());
    if (!hit) return ask("Which ceiling?", CEILINGS.slice(0, 6).map((c) => opt(c.name, `${ctx.heard} ${c.name.toLowerCase()}`)));
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    const m = MATERIAL_BY_ID.get(hit.id)!;
    return { edits: [{ kind: "plan", chip: ids.map((id) => `${rName(id)}.ceiling = ${m.name}`).join(", "), say: `${ids.map(rName).join(", ")} ceiling: ${m.name}.`, highlight: ids, apply: (p) => { for (const r of p.rooms) if (ids.includes(r.id)) r.ceiling = m.id; return p; } }], rooms: ids };
  }
  const isFloor = /\b(floor|flooring|tiles?|farsh)\b/.test(text);
  const floor = matchVocab(words.filter((w) => w !== "floor" && w !== "flooring"), floorEntries());
  const wall = matchVocab(words.filter((w) => w !== "wall" && w !== "walls"), wallEntries());
  if (isFloor || (floor && (!wall || floor.dist < wall.dist || (floor.dist === wall.dist && floor.len > wall.len)) && !/\b(wall|walls|paint|colour|color)\b/.test(text))) {
    if (!floor) return ask("Which floor material?", FLOOR_FINISHES.slice(0, 8).map((f) => opt(f.name, `${ctx.heard} ${f.name.toLowerCase()}`)));
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    const m = MATERIAL_BY_ID.get(floor.id)!;
    return { edits: [{ kind: "plan", chip: ids.map((id) => `${rName(id)}.floor = ${m.name}`).join(", "), say: `${ids.map(rName).join(", ")} floor${ids.length > 1 ? "s are" : " is"} now ${m.name}.`, highlight: ids, apply: (p) => { for (const r of p.rooms) if (ids.includes(r.id)) r.floor = m.id; return p; } }], rooms: ids };
  }
  if (/\b(darker|lighter|brighter|warmer|cooler)\b/.test(text) && !wall)
    return ask("Which exact colour? For example “sand beige”, “sage green” or “navy”.", ["Sand Beige", "Sage Green", "Navy", "Terracotta", "Charcoal"].map((c) => opt(c, `${ctx.heard} ${c.toLowerCase()}`)));
  if (wall && (/\b(wall|walls|paint|colour|color|make|change|set)\b/.test(text) || ref.kind === "rooms" || (!selectedFurniture && !furnKind && words.length <= 3 && (selectedRoom || ctx.lastRoomIds?.length)))) {
    const ids = targetRooms(); if (!Array.isArray(ids)) return ids;
    const m = MATERIAL_BY_ID.get(wall.id)!;
    return { edits: [{ kind: "plan", chip: ids.map((id) => `${rName(id)}.walls = ${m.name}`).join(", "), say: `${ids.map(rName).join(", ")} wall${ids.length > 1 ? "s are" : "s are"} now ${m.name}.`, highlight: ids, apply: (p) => { for (const r of p.rooms) if (ids.includes(r.id)) r.wallColor = m.id; return p; } }], rooms: ids };
  }
  if (/\b(wall|walls|paint|colour|color)\b/.test(text))
    return ask("Which colour?", ["Warm White", "Sand Beige", "Sage Green", "Powder Blue", "Terracotta", "Charcoal"].map((c) => opt(c, `${ctx.heard} ${c.toLowerCase()}`)));

  // ---- 19. select
  if (!/\d/.test(text) && (/^(select|go to|open|focus|zoom to|show)\b/.test(text) || (ref.kind === "rooms" && ref.ids.length === 1 && text.split(" ").length <= 3))) {
    if (furnKind) { const fr = furnitureRef(); if ("items" in fr) return { edits: [{ kind: "select", id: fr.items[0].id, chip: `select ${fname(fr.items[0])}`, say: `Selected the ${fname(fr.items[0])}.` }], furniture: [fr.items[0].id] }; return fr; }
    if (ref.kind === "rooms" && ref.ids.length === 1) return { edits: [{ kind: "select", id: ref.ids[0], chip: `select ${rName(ref.ids[0])}`, say: `Selected ${rName(ref.ids[0])}.` }], rooms: ref.ids };
    if (ref.kind === "ambiguous") return targetRooms() as ClauseOut;
  }

  // A number left over means a size was meant. Never guess what it means.
  let rest = text;
  for (const r of plan.rooms) rest = rest.split(normalize(r.name)).join(" ");
  if (/\d/.test(rest)) return parseLength(rest) == null
    ? ask("What unit, and width or length? For example “make the kitchen 12 feet wide” or “kitchen length 3.6 metres”.")
    : ask("Width or length? For example “make the kitchen 12 feet wide”.");
  if (furnKind) return ask(`What should I do with the ${FURNITURE_CATALOG[furnKind].name.toLowerCase()}?`, [opt("Move to a corner", `move the ${FURNITURE_CATALOG[furnKind].aliases[0]} to the corner`), opt("Rotate", `rotate the ${FURNITURE_CATALOG[furnKind].aliases[0]}`), opt("Inspect", `inspect the ${FURNITURE_CATALOG[furnKind].aliases[0]}`), opt("Remove", `remove the ${FURNITURE_CATALOG[furnKind].aliases[0]}`)]);
  // Half a command: never a dead end. Offer the likely endings for what's selected or was just used.
  const verb = text.match(/\b(move|add|rotate|remove|delete|paint|make|change|set)\b/)?.[1];
  const piece = selectedFurniture ?? plan.furniture.find((f) => ctx.lastFurnitureIds?.includes(f.id));
  const place = selectedRoom ?? plan.rooms.find((r) => ctx.lastRoomIds?.includes(r.id));
  const alias = (f: Furniture) => FURNITURE_CATALOG[f.kind].aliases[0];
  const kinds = [...new Map(plan.furniture.filter((f) => f.kind !== "rug").map((f) => [f.kind, f])).values()].slice(0, 6);
  if (verb === "add") return ask("Add what?", ["sofa", "bed", "wardrobe", "dining table", "study table"].map((k) => opt(cap(k), `add a ${k}${place ? ` to ${place.name}` : ""}`)).concat(place ? [opt("Downlights", `add downlights to ${place.name}`)] : []));
  if (verb && /move|rotate|remove|delete/.test(verb) && !piece) return kinds.length ? ask(`${cap(verb)} which piece?`, kinds.map((f) => opt(cap(fname(f)), `${verb} the ${alias(f)}`))) : ask("There's no furniture in the plan yet. Try “add a sofa to the living room”.");
  if (piece) return ask(`What should I do with the ${fname(piece)}?`, [opt("Move to a corner", `move the ${alias(piece)} to the corner`), opt("Centre it", `move the ${alias(piece)} to the centre`), opt("Rotate", `rotate the ${alias(piece)}`), opt("Remove", `remove the ${alias(piece)}`)]);
  if (place) return ask(`What should change in ${place.name}?`, [opt("Walls sage green", `paint ${place.name} sage green`), opt("Walnut floor", `${place.name} floor walnut`), opt("1 ft bigger", `make ${place.name} 1 foot bigger`), opt("Add downlights", `add downlights to ${place.name}`)]);
  if (wall || floor) { const m = MATERIAL_BY_ID.get((wall ?? floor)!.id)!; return ask(`${m.name} for which room?`, plan.rooms.filter((r) => !isOutdoor(r)).slice(0, 8).map((r) => opt(r.name, wall ? `paint ${r.name} ${m.name.toLowerCase()}` : `${r.name} floor ${m.name.toLowerCase()}`))); }
  return ask("I didn't catch the whole command. Tap one, or say it again:", EXAMPLES.slice(0, 4).map((e) => opt(e, e)));
}

function maxFootprint(plan: Plan, f: Furniture, room: Room, key: "width" | "depth") {
  const turned = f.rot === 90 || f.rot === 270;
  const alongX = (key === "width") !== turned;
  let best = alongX ? f.w : f.h;
  for (let v = best; v <= 6000; v += 10) {
    const t = alongX ? { ...f, w: v } : { ...f, h: v };
    const tx = clamp(t.x, room.x, room.x + room.w - t.w), ty = clamp(t.y, room.y, room.y + room.h - t.h);
    if (fitsAt(plan, { ...t, x: tx, y: ty }, room)) best = v; else break;
  }
  return best;
}

/** Turn a resize into an edit whose reply names every neighbour that absorbed the change. */
function geometryEdit(before: Plan, after: Plan, moved: string[], chip: string): Edit {
  const changes = moved.map((id) => {
    const a = before.rooms.find((r) => r.id === id)!, b = after.rooms.find((r) => r.id === id)!;
    const dw = b.w - a.w, dh = b.h - a.h;
    return { name: b.name, text: dw ? `${formatLen(b.w)} wide (${dw > 0 ? "+" : ""}${dw} mm)` : dh ? `${formatLen(b.h)} long (${dh > 0 ? "+" : ""}${dh} mm)` : "" };
  }).filter((c) => c.text);
  const finalPlan = after;
  return { kind: "plan", chip, say: changes.length ? `${changes[0].name} is now ${changes[0].text}. ${changes.slice(1).map((c) => `${c.name} adjusts to ${c.text}`).join("; ")}${changes.length > 1 ? ", so there's no gap." : ""}` : "No change.",
    apply: (p) => {
      // apply room geometry from the computed plan; furniture inside moved rooms was clamped there too
      for (const r of finalPlan.rooms) { const x = p.rooms.find((y) => y.id === r.id); if (x) Object.assign(x, { x: r.x, y: r.y, w: r.w, h: r.h }); }
      for (const f of finalPlan.furniture) { const x = p.furniture.find((y) => y.id === f.id); if (x) Object.assign(x, { x: f.x, y: f.y }); }
      p.footprint = finalPlan.footprint;
      return p;
    }, highlight: moved, rooms: moved };
}

function sizeEdit(plan: Plan, room: Room, dim: "w" | "h", target: number, prefer: Side | undefined, ctx: Ctx): ClauseOut {
  const res = resizeRoom(plan, room.id, dim, target, prefer);
  if (!res.ok) return ask(res.reason);
  if (res.options && res.options.length > 1) {
    const opts = res.options.map((s) => {
      const nb = neighbours(plan, room.id).filter((n) => n.side === s).map((n) => n.room.name);
      return { label: `${cap(SIDE_NAME[s])} wall${nb.length ? ` (${nb.join(", ")} ${target > (dim === "w" ? room.w : room.h) ? "shrinks" : "grows"})` : ""}`, command: `${ctx.heard} from the ${SIDE_NAME[s]} side` };
    });
    return ask(`Which wall should move? The room on the other side changes by the same amount, so there's no gap.`, opts);
  }
  return { edits: [geometryEdit(plan, res.plan, res.moved, `${room.name}.${dim === "w" ? "width" : "length"} = ${formatLen(target)} (${target} mm)`)], rooms: res.moved };
}

// ------------------------------------------------------------------ sentence → clauses
const SPLIT = /\s*(?:,\s*(?:and\s+|then\s+)?|\band then\b|\bthen\b|\band also\b|\balso\b|;|\baur\b|\bphir\b|\band\b(?=\s+(?:make|paint|add|move|put|set|change|remove|delete|rotate|turn|show|give|use|raise|lower|switch|place|shift|its|it|the\s+\w+\s+(?:floor|walls?|ceiling)|nail ?heads?|nails|piping|welt|legs?|arms?|seat|fabric|frame|glides?|bolts?|foam|springs|tufting|handles?|cushions?|headboard|collars?)\b))\s*/i;

export function parseCommand(raw: string, ctx: ParseContext): ParseResult {
  const heard = raw.trim();
  if (!heard) return { ok: false, clarify: "I didn't catch that. Try “paint the living room sage green”.", heard };
  const clauses = /\bbhk\b|\bplot\b/i.test(heard) ? [heard] : heard.split(SPLIT).map((c) => c?.trim()).filter((c) => c && c.length > 1);
  let scratch = ctx.plan;
  let lastRooms = ctx.lastRoomIds ?? [], lastFurniture = ctx.lastFurnitureIds ?? [];
  const edits: Edit[] = [];
  for (let i = 0; i < clauses.length; i++) {
    const clause = clauses[i];
    const out = parseClause(clause, { plan: scratch, selectedId: i === 0 ? ctx.selectedId : null, lastRoomIds: lastRooms, lastFurnitureIds: lastFurniture, heard: clause });
    if ("clarify" in out) {
      // re-ask with the earlier clauses kept, so a tap finishes the whole sentence
      const prefix = clauses.slice(0, i).join(" and ");
      const options = out.options?.map((o) => ({ label: o.label, command: prefix ? `${prefix} and ${o.command}` : o.command }));
      return { ok: false, clarify: clauses.length > 1 ? `${out.clarify}${i ? ` (I've understood the first ${i === 1 ? "part" : i + " parts"}.)` : ""}` : out.clarify, options, heard, done: edits };
    }
    for (const e of out.edits) if (e.kind === "plan") scratch = e.apply(structuredClone(scratch));
    edits.push(...out.edits);
    if (out.rooms?.length) lastRooms = out.rooms;
    if (out.furniture?.length) lastFurniture = out.furniture;
  }
  return { ok: true, edits, chips: edits.map((e) => e.chip), heard, plan: scratch, rooms: lastRooms, furniture: lastFurniture };
}

export const EXAMPLES = [
  "Paint the living room sage green and make its floor walnut",
  "Move the wardrobe to the corner",
  "Make the living room 2 feet smaller",
  "Arms up 20 mm and nailheads antique brass",
  "Kitchen ki deewar terracotta kar do",
  "Add a pendant light to the dining",
  "3BHK on a 30 by 40 feet plot, east facing, with car parking",
  "How much did that add?",
];

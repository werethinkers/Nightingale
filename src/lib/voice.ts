// Free, offline voice-command parser. Speech comes from the browser (Web Speech API);
// this file turns the transcript into precise plan edits. Precision rules:
//  1. Every value is snapped to a known vocabulary (rooms, colours, materials, furniture).
//  2. Lengths need an explicit unit; we never guess feet vs metres.
//  3. Anything ambiguous returns a clarification question instead of an edit.
import { FLOORS, WALL_COLORS } from "./materials";
import { FURNITURE_CATALOG, type FurnitureKind, type Plan, type Room } from "./plan";
import { formatFtIn, parseLength, wordsToDigits } from "./units";

export type Action =
  | { type: "setWall"; roomIds: string[]; color: string }
  | { type: "setFloor"; roomIds: string[]; material: string }
  | { type: "resize"; roomId: string; dim: "w" | "h"; mm: number }
  | { type: "addFurniture"; roomId: string; kind: FurnitureKind }
  | { type: "removeFurniture"; ids: string[] }
  | { type: "view"; mode: "2d" | "3d" }
  | { type: "select"; roomId: string }
  | { type: "rename"; roomId: string; name: string }
  | { type: "cost" }
  | { type: "undo" }
  | { type: "redo" };

export type ParseResult =
  | { ok: true; actions: Action[]; chips: string[]; heard: string }
  | { ok: false; clarify: string; options?: string[]; heard: string };

export type ParseContext = { plan: Plan; selectedRoomId?: string | null; lastRoomIds?: string[] };

// ---------------------------------------------------------------- text utils
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** Allowed typos grow with word length; short words must match exactly. */
const tolerance = (len: number) => (len <= 3 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : 3);

/** Find vocabulary phrases inside the text, tolerant of small mishearings. */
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

// Hindi / Hinglish → English keywords. Applied word-by-word before parsing.
const HINGLISH: Record<string, string> = {
  deewar: "wall", deewaar: "wall", diwar: "wall", deewaron: "walls", diwaron: "walls", deewarein: "walls",
  farsh: "floor", farash: "floor", zameen: "floor",
  rang: "colour", rangon: "colour",
  dikhao: "show", dikha: "show", dekhao: "show",
  hatao: "remove", hata: "remove", nikalo: "remove",
  jodo: "add", lagao: "add", rakho: "add", daalo: "add", dalo: "add",
  chaudai: "width", chaurai: "width", chaudaai: "width",
  lambai: "length", lambaai: "length",
  kitna: "how much", kharcha: "cost", kharch: "cost", keemat: "cost", kimat: "cost", daam: "cost",
  wapas: "undo", pehle: "undo",
  hara: "green", neela: "blue", lal: "red", safed: "white", peela: "yellow", gulabi: "pink", kala: "black", bhoora: "brown",
  kamra: "room", kamre: "room", rasoi: "kitchen", bathroom: "toilet", washroom: "toilet",
  "mein": "in", "me": "in", "main": "in", ka: "", ki: "", ke: "", ko: "", kar: "", karo: "", kardo: "", do: "", dijiye: "", please: "", the: "", a: "", an: "", to: "to",
};

export function normalize(text: string): string {
  const t = wordsToDigits(
    text.toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/(\d)\s*'\s*(\d+)\s*"?/g, "$1 feet $2 inches")
      .replace(/(\d)\s*'/g, "$1 feet")
      .replace(/[^a-z0-9.\s-]/g, " ")
      .replace(/-/g, " ")
  );
  return t.split(/\s+/).filter(Boolean).map((w) => (w in HINGLISH ? HINGLISH[w] : w)).filter(Boolean).join(" ");
}

// ---------------------------------------------------------------- vocab
const COLOR_ALIASES: Record<string, string> = {
  white: "ivory-white", "off white": "warm-white", cream: "warm-white", beige: "sand-beige",
  green: "sage-green", "light green": "mint", blue: "sky-blue", "light blue": "powder-blue",
  "dark blue": "navy", pink: "blush-pink", yellow: "mustard", grey: "light-grey", gray: "light-grey",
  "dark grey": "charcoal", "dark gray": "charcoal", purple: "lavender", orange: "terracotta", red: "terracotta",
};
const FLOOR_ALIASES: Record<string, string> = {
  tile: "vitrified-tile", tiles: "vitrified-tile", vitrified: "vitrified-tile", ceramic: "ceramic-antiskid",
  "anti skid": "ceramic-antiskid", marble: "italian-marble", "white marble": "italian-marble", makrana: "indian-marble",
  wood: "oak", wooden: "oak", hardwood: "oak", kota: "kota-stone", cement: "concrete",
};

type Hit = { id: string; start: number; end: number; dist: number; len: number };

function matchVocab(words: string[], entries: [string, string][]): Hit | null {
  let best: Hit | null = null;
  for (const [phrase, id] of entries) {
    const h = findPhrase(words, phrase);
    if (!h) continue;
    const len = phrase.split(" ").length;
    // prefer exact, then longer phrases ("dark blue" over "blue")
    if (!best || h.dist < best.dist || (h.dist === best.dist && len > best.len)) best = { id, ...h, len };
  }
  return best;
}

const colorEntries = (): [string, string][] => [
  ...WALL_COLORS.map((c) => [c.name.toLowerCase(), c.id] as [string, string]),
  ...Object.entries(COLOR_ALIASES),
];
const floorEntries = (): [string, string][] => [
  ...FLOORS.map((f) => [f.name.toLowerCase(), f.id] as [string, string]),
  ...FLOORS.map((f) => [f.id.replace(/-/g, " "), f.id] as [string, string]),
  ...Object.entries(FLOOR_ALIASES),
];
const furnitureEntries = (): [string, string][] =>
  Object.entries(FURNITURE_CATALOG).flatMap(([k, v]) => v.aliases.map((a) => [a, k] as [string, string]));

// ---------------------------------------------------------------- rooms
type RoomRef = { kind: "rooms"; ids: string[] } | { kind: "ambiguous"; options: Room[]; word: string } | { kind: "none" };

const ORDINALS: Record<string, string> = { first: "1", second: "2", third: "3", fourth: "4", one: "1", two: "2", three: "3", four: "4" };

function resolveRooms(text: string, plan: Plan): RoomRef {
  const words = text.split(" ").map((w) => ORDINALS[w] ?? w);
  const t = words.join(" ");
  if (/\b(all rooms|every room|whole house|entire house|all the rooms|sab|saare)\b/.test(t)) {
    return { kind: "rooms", ids: plan.rooms.filter((r) => r.kind !== "garden").map((r) => r.id) };
  }
  if (/\ball bedrooms\b|\bevery bedroom\b|\bbedrooms\b/.test(t)) {
    const ids = plan.rooms.filter((r) => r.kind === "bedroom").map((r) => r.id);
    if (ids.length) return { kind: "rooms", ids };
  }
  // full-name match: exact beats fuzzy, longer names beat shorter ("master bedroom" over "bedroom");
  // two different rooms equally close (e.g. "living" vs "dining" when misheard) → ask.
  const scored = plan.rooms
    .map((r) => ({ r, len: normalize(r.name).length, hit: findPhrase(words, normalize(r.name)) }))
    .filter((x) => x.hit)
    .sort((a, b) => a.hit!.dist - b.hit!.dist || b.len - a.len);
  if (scored.length) {
    const top = scored[0];
    const ties = scored.filter((s) => s.hit!.dist === top.hit!.dist && s.len === top.len);
    if (top.hit!.dist > 0 && ties.length > 1) return { kind: "ambiguous", options: ties.map((t) => t.r), word: "room" };
    return { kind: "rooms", ids: [top.r.id] };
  }
  // "bedroom 2" spoken as "second bedroom" / "bedroom number 2"
  const num = t.match(/\b(bedroom|toilet|room)\s*(?:number\s*)?(\d)\b|\b(\d)\s*(?:st|nd|rd|th)?\s*(bedroom|toilet)\b/);
  if (num) {
    const kindWord = num[1] ?? num[4];
    const n = num[2] ?? num[3];
    const r = plan.rooms.find((x) => normalize(x.name) === `${kindWord} ${n}`);
    if (r) return { kind: "rooms", ids: [r.id] };
  }
  // generic type word: "bedroom", "toilet", "living room", "hall", "kitchen"
  const typeWords: [RegExp, Room["kind"][]][] = [
    [/\bmaster\b/, ["bedroom"]],
    [/\bbed ?room\b/, ["bedroom"]],
    [/\b(toilet|bath|loo)\b/, ["toilet"]],
    [/\b(living|hall|lounge|drawing room)\b/, ["living"]],
    [/\b(dining)\b/, ["dining"]],
    [/\b(kitchen)\b/, ["kitchen"]],
    [/\b(puja|pooja|mandir|temple)\b/, ["puja"]],
    [/\b(stair|staircase|stairs)\b/, ["stair"]],
    [/\b(garden|lawn)\b/, ["garden"]],
    [/\b(porch|parking|garage)\b/, ["porch"]],
    [/\b(sit out|sitout|verandah|veranda)\b/, ["sitout"]],
    [/\b(utility)\b/, ["utility"]],
    [/\b(wash|wash area)\b/, ["wash"]],
  ];
  for (const [re, kinds] of typeWords) {
    if (!re.test(t)) continue;
    let cands = plan.rooms.filter((r) => kinds.includes(r.kind));
    if (/\bmaster\b/.test(t)) cands = cands.filter((r) => /master/i.test(r.name)).length ? cands.filter((r) => /master/i.test(r.name)) : cands;
    if (cands.length === 1) return { kind: "rooms", ids: [cands[0].id] };
    if (cands.length > 1) return { kind: "ambiguous", options: cands, word: t.match(re)![0] };
  }
  if (/\b(it|its|this room|this|that room|there|them|isko|isme)\b/.test(t)) return { kind: "none" };
  return { kind: "none" };
}

// ---------------------------------------------------------------- main
export function parseCommand(raw: string, ctx: ParseContext): ParseResult {
  const heard = raw.trim();
  const text = normalize(heard);
  const words = text.split(" ");
  const { plan } = ctx;
  const roomName = (id: string) => plan.rooms.find((r) => r.id === id)?.name ?? id;
  const fail = (clarify: string, options?: string[]): ParseResult => ({ ok: false, clarify, options, heard });

  if (!text) return fail("I didn't catch that. Try “paint the living room sage green”.");

  // 1. undo / redo
  if (/^(undo|undo that|go back|cancel that)$/.test(text) || /\bundo\b/.test(text)) return { ok: true, actions: [{ type: "undo" }], chips: ["undo"], heard };
  if (/\bredo\b/.test(text)) return { ok: true, actions: [{ type: "redo" }], chips: ["redo"], heard };

  // 2. view switching
  if (/\b(3d|three d|3 d|isometric|perspective)\b/.test(text) && /\b(show|view|switch|open|go)\b|^3d$/.test(text))
    return { ok: true, actions: [{ type: "view", mode: "3d" }], chips: ["view = 3D"], heard };
  if (/\b(2d|two d|2 d|plan view|top view|floor plan)\b/.test(text) && /\b(show|view|switch|open|go|back)\b|^2d$/.test(text))
    return { ok: true, actions: [{ type: "view", mode: "2d" }], chips: ["view = 2D"], heard };

  // 3. cost query
  if (/\b(cost|budget|estimate|price|how much)\b/.test(text) && !/\b(paint|make|set|change)\b/.test(text))
    return { ok: true, actions: [{ type: "cost" }], chips: ["read cost estimate"], heard };

  const ref = resolveRooms(text, plan);
  const targetIds = (): string[] | ParseResult => {
    if (ref.kind === "rooms") return ref.ids;
    if (ref.kind === "ambiguous")
      return fail(`Which ${ref.word}? ${ref.options.map((o) => o.name).join(", ")}.`, ref.options.map((o) => o.name));
    if (ctx.selectedRoomId) return [ctx.selectedRoomId];
    if (ctx.lastRoomIds?.length) return ctx.lastRoomIds;
    return fail("Which room? Say the room name, e.g. “kitchen” or “master bedroom”.", plan.rooms.map((r) => r.name));
  };

  // 4. rename
  const rn = text.match(/\brename\b.*\bto\b (.+)$/) || text.match(/\bcall (?:it|this) (.+)$/);
  if (rn) {
    const ids = targetIds(); if (!Array.isArray(ids)) return ids;
    if (ids.length !== 1) return fail("Rename one room at a time. Which room?");
    const name = rn[1].replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    return { ok: true, actions: [{ type: "rename", roomId: ids[0], name }], chips: [`${roomName(ids[0])}.name = "${name}"`], heard };
  }

  // 5. select
  if (/^(select|go to|open|focus|zoom to)\b/.test(text)) {
    if (ref.kind === "rooms" && ref.ids.length === 1) return { ok: true, actions: [{ type: "select", roomId: ref.ids[0] }], chips: [`select ${roomName(ref.ids[0])}`], heard };
    const ids = targetIds(); if (!Array.isArray(ids)) return ids;
  }

  // 6. furniture add / remove
  const furn = matchVocab(words, furnitureEntries());
  if (furn && /\b(remove|delete|take out|get rid)\b/.test(text)) {
    const kind = furn.id as FurnitureKind;
    let items = plan.furniture.filter((f) => f.kind === kind);
    if (ref.kind === "rooms") items = items.filter((f) => f.roomId && ref.ids.includes(f.roomId));
    if (!items.length) return fail(`There is no ${FURNITURE_CATALOG[kind].name.toLowerCase()} ${ref.kind === "rooms" ? "in " + ref.ids.map(roomName).join(", ") : "in the plan"}.`);
    if (items.length > 1 && !/\b(all|every)\b/.test(text))
      return fail(`There are ${items.length} ${FURNITURE_CATALOG[kind].name.toLowerCase()}s. Which room? ${items.map((f) => roomName(f.roomId ?? "")).join(", ")}, or say “all”.`, items.map((f) => roomName(f.roomId ?? "")));
    return { ok: true, actions: [{ type: "removeFurniture", ids: items.map((f) => f.id) }], chips: items.map((f) => `remove ${FURNITURE_CATALOG[kind].name} · ${roomName(f.roomId ?? "")}`), heard };
  }
  if (furn && /\b(add|place|put|insert|need|want)\b/.test(text)) {
    const ids = targetIds(); if (!Array.isArray(ids)) return ids;
    if (ids.length !== 1) return fail("Add furniture to one room at a time. Which room?");
    return { ok: true, actions: [{ type: "addFurniture", roomId: ids[0], kind: furn.id as FurnitureKind }], chips: [`add ${FURNITURE_CATALOG[furn.id as FurnitureKind].name} → ${roomName(ids[0])}`], heard };
  }

  // 7. dimensions
  const dimWord = text.match(/\b(wide|width|breadth|long|length|deep|depth)\b/);
  if (dimWord) {
    const mm = parseLength(text);
    if (mm == null) return fail("What size, with a unit? For example “14 feet 6 inches” or “4.4 metres”.");
    if (mm < 600 || mm > 30000) return fail(`${formatFtIn(mm)} looks wrong for a room. Please say the size again.`);
    const ids = targetIds(); if (!Array.isArray(ids)) return ids;
    if (ids.length !== 1) return fail("Resize one room at a time. Which room?");
    const dim: "w" | "h" = /wide|width|breadth/.test(dimWord[1]) ? "w" : "h";
    return { ok: true, actions: [{ type: "resize", roomId: ids[0], dim, mm: Math.round(mm) }], chips: [`${roomName(ids[0])}.${dim === "w" ? "width" : "length"} = ${formatFtIn(mm)} (${Math.round(mm)} mm)`], heard };
  }

  // 8. floor
  const isFloor = /\b(floor|flooring|tiles?)\b/.test(text);
  const floor = matchVocab(words, floorEntries());
  if (isFloor || (floor && !matchVocab(words, colorEntries()))) {
    if (!floor) return fail("Which floor material? " + FLOORS.filter((f) => f.id !== "grass").map((f) => f.name).join(", ") + ".", FLOORS.map((f) => f.name));
    const ids = targetIds(); if (!Array.isArray(ids)) return ids;
    const name = FLOORS.find((f) => f.id === floor.id)!.name;
    return { ok: true, actions: [{ type: "setFloor", roomIds: ids, material: floor.id }], chips: ids.map((id) => `${roomName(id)}.floor = ${name}`), heard };
  }

  // 9. wall colour
  if (/\b(darker|lighter|brighter|warmer|cooler)\b/.test(text) && !matchVocab(words, colorEntries()))
    return fail("Which exact colour? For example “sand beige”, “sage green” or “navy”.", WALL_COLORS.map((c) => c.name));
  const color = matchVocab(words, colorEntries());
  if (color && (/\b(wall|walls|paint|colour|color|make|change|set)\b/.test(text) || ref.kind === "rooms")) {
    const ids = targetIds(); if (!Array.isArray(ids)) return ids;
    const name = WALL_COLORS.find((c) => c.id === color.id)!.name;
    return { ok: true, actions: [{ type: "setWall", roomIds: ids, color: color.id }], chips: ids.map((id) => `${roomName(id)}.walls = ${name}`), heard };
  }
  if (/\b(wall|walls|paint|colour|color)\b/.test(text))
    return fail("Which colour? " + WALL_COLORS.slice(0, 8).map((c) => c.name).join(", ") + "…", WALL_COLORS.map((c) => c.name));

  // A number left over once room names are removed means a size was meant. Never guess what it means.
  let rest = text;
  for (const r of ctx.plan.rooms) rest = rest.split(r.name.toLowerCase()).join(" ");
  if (/\d/.test(rest)) {
    return parseLength(rest) == null
      ? fail("What unit, and width or length? For example “make the kitchen 12 feet wide” or “kitchen length 3.6 metres”.")
      : fail("Width or length? For example “make the kitchen 12 feet wide”.");
  }

  if (ref.kind === "rooms" && ref.ids.length === 1) return { ok: true, actions: [{ type: "select", roomId: ref.ids[0] }], chips: [`select ${roomName(ref.ids[0])}`], heard };

  return fail("I didn't understand that. Try “paint the kitchen sage green”, “make bedroom 2 floor walnut” or “show 3D”.");
}

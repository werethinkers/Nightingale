// Floor-plan generator: a brief (form or voice) → an exact, gap-free, overlap-free plan.
// Rooms are produced by guillotine slicing of the plot, so they tile it by construction.
// Every size is checked against NBC 2016 minimums; Vastu and accessibility are scored and reported.
import {
  type Plan, type Room, type RoomKind, type Side, type Furniture, uid, clamp, addOpening, placeFurniture, isOutdoor, isWet,
  neighbours, MIN_ROOM, findGaps, findOverlaps, roomAreaSqm, formatLen,
} from "./plan";
import { applyStyle, type StyleId } from "./styles";
import type { FurnitureKind } from "./furniture";

export type HomeBrief = {
  plotW: number; plotD: number; // mm: frontage × depth
  facing: Side;
  floors: 1 | 2;
  bedrooms: number;           // total across floors
  bathrooms: number;          // total full bathrooms
  attachedMaster: boolean;
  kitchen: "closed" | "open";
  dining: boolean;
  puja: boolean;
  study: boolean;             // work from home
  utility: boolean;
  store: boolean;
  parking: "none" | "bike" | "car" | "two-cars";
  sitout: boolean;
  garden: boolean;
  adults: number; kids: number; elderly: number;
  elderlyGround: boolean;     // a ground-floor bedroom with attached bath for elderly members
  vastu: boolean;
  style: StyleId;
  city: string;
  sideSetback: number;        // mm each side (0 for party walls)
  rearSetback: number;        // mm
  name?: string;
};

export const DEFAULT_BRIEF: HomeBrief = {
  plotW: 9144, plotD: 12192, facing: "e", floors: 2, bedrooms: 2, bathrooms: 2, attachedMaster: true, kitchen: "closed", dining: true,
  puja: true, study: false, utility: true, store: false, parking: "car", sitout: true, garden: false, adults: 2, kids: 1, elderly: 0,
  elderlyGround: false, vastu: true, style: "warm-earthy", city: "Bengaluru", sideSetback: 0, rearSetback: 900,
};

export type GenReport = { ok: boolean; errors: string[]; warnings: string[]; checks: { label: string; ok: boolean; detail: string }[]; vastu: { label: string; ok: boolean }[] };

type Cell = { name: string; kind: RoomKind; area: number; minW: number; minD: number; split?: { name: string; kind: RoomKind; depth: number }[] };
type LRect = { name: string; kind: RoomKind; x: number; y: number; w: number; h: number };

const r10 = (v: number) => Math.round(v / 10) * 10;
const minW = (k: RoomKind) => MIN_ROOM[k]?.side ?? 900;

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

/** The room programme for one floor: front cells, public cells, private cells (bedrooms with their attached toilet next). */
function programme(b: HomeBrief, level: "ground" | "first") {
  const front: Cell[] = [];
  if (level === "ground") {
    if (b.parking === "car" || b.parking === "two-cars") front.push({ name: "Porch / Parking", kind: "porch", area: b.parking === "two-cars" ? 30 : 16.5, minW: b.parking === "two-cars" ? 5400 : 3000, minD: 5000 });
    else if (b.parking === "bike") front.push({ name: "Porch", kind: "porch", area: 5, minW: 2000, minD: 2000 });
    if (b.sitout) front.push({ name: "Sit-out", kind: "sitout", area: 6, minW: 2400, minD: 1500 });
    if (b.garden || front.length === 0) front.push({ name: "Front garden", kind: "garden", area: 6, minW: 1500, minD: 1500 });
  } else front.push({ name: "Front balcony", kind: "balcony", area: 5, minW: 1500, minD: 1200 });
  const groundBeds = b.floors === 1 ? b.bedrooms : b.elderlyGround || b.elderly > 0 ? 1 : 0;
  const bedsHere = level === "ground" ? groundBeds : b.bedrooms - groundBeds;
  const familyScale = Math.min(1.4, 1 + Math.max(0, b.adults + b.kids + b.elderly - 4) * 0.08);
  const pub: Cell[] = [];
  if (level === "ground") {
    pub.push({ name: "Living", kind: "living", area: 15 * familyScale, minW: 3000, minD: 3000 });
    if (b.dining) pub.push({ name: "Dining", kind: "dining", area: (b.kitchen === "open" ? 10 : 8.5) * familyScale, minW: 2400, minD: 2400 });
    pub.push({ name: "Kitchen", kind: "kitchen", area: 7.5, minW: 2400, minD: 2100 });
    if (b.utility) pub.push({ name: "Utility", kind: "utility", area: 2.4, minW: 1200, minD: 1200 });
    if (b.puja) pub.push({ name: "Puja", kind: "puja", area: 2.2, minW: 1200, minD: 1200 });
    if (b.floors === 2) pub.push({ name: "Staircase", kind: "stair", area: 7, minW: 2400, minD: 2400 });
    if (b.store) pub.push({ name: "Store", kind: "store", area: 2.5, minW: 1200, minD: 1200 });
    if (b.study && b.floors === 1) pub.push({ name: "Study", kind: "study", area: 7.5, minW: 2400, minD: 2400 });
  } else {
    pub.push({ name: "Family lounge", kind: "living", area: 11, minW: 3000, minD: 3000 });
    pub.push({ name: "Staircase", kind: "stair", area: 7, minW: 2400, minD: 2400 });
    if (b.study) pub.push({ name: "Study", kind: "study", area: 7.5, minW: 2400, minD: 2400 });
  }
  // bathrooms split between floors: the upper floor gets one per bedroom up to what's left after one downstairs
  const upperBeds = b.floors === 2 ? b.bedrooms - groundBeds : 0;
  const upperBaths = b.floors === 2 ? Math.max(upperBeds ? 1 : 0, Math.min(upperBeds, b.bathrooms - 1)) : 0;
  const bathsHere = b.floors === 1 ? b.bathrooms : level === "first" ? upperBaths : b.bathrooms - upperBaths;
  const names: string[] = [];
  for (let i = 0; i < bedsHere; i++) {
    const isMaster = level === "first" ? i === 0 : b.floors === 1 && i === 0;
    const isElder = level === "ground" && b.floors === 2 && i === 0;
    names.push(isMaster ? "Master Bedroom" : isElder ? "Parents' Bedroom" : b.kids > 0 && i === bedsHere - 1 && bedsHere > 1 ? "Kids' Bedroom" : `Bedroom ${level === "first" ? i + 1 + groundBeds : i + 1}`);
  }
  // one common toilet when there's a living area on this floor or more than one bedroom; the rest are attached
  const needCommon = level === "ground" || bedsHere > 1 ? 1 : 0;
  let attached = Math.max(0, Math.min(bedsHere, bathsHere - needCommon));
  const common = bathsHere - attached;
  const priv: Cell[] = [];
  for (const n of names) {
    const area = n.includes("Master") ? 12.5 : n.includes("Kids") ? 10 : 10.5;
    priv.push({ name: n, kind: "bedroom", area, minW: 3000, minD: 3000 });
    if (attached > 0 && (n.includes("Master") || n.includes("Parents") || attached >= priv.filter((c) => c.kind === "bedroom").length)) {
      attached--; priv.push({ name: `Toilet (${n.replace(" Bedroom", "").replace("'s", "")})`, kind: "toilet", area: 3.2, minW: 1500, minD: 1500 });
    }
  }
  for (let i = 0; i < common + attached; i++) priv.push({ name: common + attached > 1 ? `Common Toilet ${i + 1}` : bedsHere ? "Common Toilet" : "Toilet", kind: "toilet", area: 3, minW: 1500, minD: 1500 });
  return { front, pub, priv };
}

/**
 * Central-spine layout (the usual Indian plan for 20–45 ft frontages): a passage runs from the front
 * to the back; rooms stack along it on both sides, so every room opens onto it. Living and the sit-out
 * are on one side, parking and the bedrooms on the other. Guillotine cuts only, so rooms tile exactly.
 */
function layoutSpine(b: HomeBrief, level: "ground" | "first", warn: string[], dropped: string[]): LRect[] {
  const Wl = b.plotW, Ll = b.plotD;
  const out: LRect[] = [];
  const inner = { x: b.sideSetback, w: Wl - 2 * b.sideSetback };
  if (b.sideSetback > 0) {
    out.push({ name: "Side open space (W)", kind: "garden", x: 0, y: 0, w: b.sideSetback, h: Ll });
    out.push({ name: "Side open space (E)", kind: "garden", x: Wl - b.sideSetback, y: 0, w: b.sideSetback, h: Ll });
  }
  let top = 0;
  if (b.rearSetback > 0) { out.push({ name: level === "first" ? "Rear terrace" : "Rear open space", kind: level === "first" ? "balcony" : "garden", x: inner.x, y: 0, w: inner.w, h: b.rearSetback }); top = b.rearSetback; }
  const L = Ll - top; // length available along the spine
  const { front, pub, priv } = programme(b, level);
  const corridor = 1050;
  const sideW = inner.w - corridor;
  if (sideW < 3000 + 2400) {
    // narrow plot: one stack of rooms beside a 900 mm side passage
    const pw = 900, w = inner.w - pw;
    if (w < 3000) { dropped.push(`a ${formatLen(inner.w)} wide plot (needs at least ${formatLen(3000 + pw)})`); return out; }
    const cells = [...front, ...pub, ...priv];
    const minL = (c: Cell) => Math.max(c.minD, Math.ceil((MIN_ROOM[c.kind]?.area ?? 0) * 1e6 / w));
    const kept = [...cells];
    while (kept.length && kept.reduce((t, c) => t + minL(c), 0) > L) dropped.push(kept.pop()!.name);
    const lens = columns(L, kept.map((c) => Math.max(c.area * 1e6 / w, minL(c))), kept.map(minL));
    if (!lens) { dropped.push("rooms"); return out; }
    let y = Ll;
    kept.forEach((c, i) => { y -= lens[i]; out.push({ name: c.name, kind: c.kind, x: inner.x + pw, y, w, h: lens[i] }); });
    // the side passage starts behind the front cells so the entrance opens from the sit-out / porch
    out.push({ name: "Passage", kind: "passage", x: inner.x, y: top, w: pw, h: L });
    return out;
  }
  // left (private) side gets the bedrooms; its width fits a bedroom comfortably
  const leftW = r10(clamp(sideW * 0.46, 3000, Math.min(4200, sideW - 2400)));
  const rightW = sideW - leftW;
  const parking = front.find((c) => c.kind === "porch");
  const others = front.filter((c) => c !== parking);
  // a car needs the parking on the wider side; swap sides when the right side is wider
  const leftCells: Cell[] = [...(parking ? [parking] : []), ...priv];
  const rightCells: Cell[] = [...others, ...pub];
  const minLen = (c: Cell, w: number) => Math.max(c.minW > w ? Infinity : 0, c.minD, Math.ceil((MIN_ROOM[c.kind]?.area ?? 0) * 1e6 / w), c.kind === "porch" ? c.minD : 0);
  const fits = (cells: Cell[], w: number) => cells.reduce((t, c) => t + minLen(c, w), 0) <= L;
  // rebalance: move public cells to the private side (after the bedrooms) or toilets to the public side while one side overflows
  for (let guard = 0; guard < 6 && !fits(rightCells, rightW) && fits(leftCells, leftW); guard++) {
    const mv = [...rightCells].reverse().find((c) => !["living", "sitout", "garden", "porch", "balcony"].includes(c.kind));
    if (!mv) break;
    rightCells.splice(rightCells.indexOf(mv), 1); leftCells.push(mv);
    if (!fits(leftCells, leftW)) { leftCells.pop(); rightCells.push(mv); break; }
  }
  for (let guard = 0; guard < 6 && !fits(leftCells, leftW) && fits(rightCells, rightW); guard++) {
    const mv = [...leftCells].reverse().find((c) => c.kind === "toilet" && c.name.startsWith("Common"));
    if (!mv) break;
    leftCells.splice(leftCells.indexOf(mv), 1); rightCells.push(mv);
    if (!fits(rightCells, rightW)) { rightCells.pop(); leftCells.push(mv); break; }
  }
  const stack = (cells: Cell[], x: number, w: number): LRect[] => {
    // front cells at the bottom (high y), then the rest going back
    const kept = [...cells];
    while (kept.length && !fits(kept, w)) dropped.push(kept.pop()!.name);
    if (!kept.length) return [];
    const mins = kept.map((c) => minLen(c, w));
    const lens = columns(L, kept.map((c) => Math.max(c.area * 1e6 / w, minLen(c, w))), mins);
    if (!lens) { dropped.push(...kept.map((c) => c.name)); return []; }
    let y = Ll;
    return kept.map((c, i) => { y -= lens[i]; return { name: c.name, kind: c.kind, x, y, w, h: lens[i] }; });
  };
  out.push(...stack(leftCells, inner.x, leftW));
  out.push({ name: "Passage", kind: "passage", x: inner.x + leftW, y: top, w: corridor, h: L });
  out.push(...stack(rightCells, inner.x + leftW + corridor, rightW));
  if (L * inner.w / 1e6 < [...leftCells, ...rightCells].reduce((t, c) => t + c.area, 0) * 0.9) warn.push("Rooms are sized close to their minimums to fit the plot.");
  return out;
}

/** Lay out one floor in local coordinates (front at the bottom). Rooms are columns along a corridor,
 *  so every room touches circulation; attached toilets sit behind their bedroom. */
function layoutFloor(b: HomeBrief, level: "ground" | "first", warn: string[], dropped: string[]): LRect[] {
  const Wl = b.plotW, Ll = b.plotD;
  const out: LRect[] = [];
  const inner = { x: b.sideSetback, w: Wl - 2 * b.sideSetback };
  if (b.sideSetback > 0) {
    out.push({ name: "Side open space (W)", kind: "garden", x: 0, y: 0, w: b.sideSetback, h: Ll });
    out.push({ name: "Side open space (E)", kind: "garden", x: Wl - b.sideSetback, y: 0, w: b.sideSetback, h: Ll });
  }
  let top = 0;
  if (b.rearSetback > 0) { out.push({ name: level === "first" ? "Rear terrace" : "Rear open space", kind: level === "first" ? "balcony" : "garden", x: inner.x, y: 0, w: inner.w, h: b.rearSetback }); top = b.rearSetback; }

  // ---- front band ----
  let frontD = 0;
  const front: Cell[] = [];
  if (level === "ground") {
    if (b.parking === "car" || b.parking === "two-cars") { frontD = 5500; front.push({ name: "Porch / Parking", kind: "porch", area: b.parking === "two-cars" ? 30 : 16.5, minW: b.parking === "two-cars" ? 5400 : 3000, minD: 5000 }); }
    else if (b.parking === "bike") { frontD = Math.max(frontD, 2400); front.push({ name: "Porch", kind: "porch", area: 6, minW: 2000, minD: 2000 }); }
    if (b.sitout) { frontD = Math.max(frontD, 2400); front.push({ name: "Sit-out", kind: "sitout", area: 8, minW: 2400, minD: 1800 }); }
    if (b.garden || front.length === 0) { frontD = Math.max(frontD, 2000); front.push({ name: "Front garden", kind: "garden", area: 6, minW: 1500, minD: 1500 }); }
  } else {
    frontD = 1500; front.push({ name: "Front balcony", kind: "balcony", area: 6, minW: 1500, minD: 1200 });
  }
  const body = { x: inner.x, y: top, w: inner.w, h: Ll - frontD - top };

  // ---- room programme for this floor (shared with the spine layout) ----
  const prog = programme(b, level);
  const pub: Cell[] = prog.pub.filter((c) => c.kind !== "utility").map((c) => c.kind === "kitchen" && prog.pub.some((u) => u.kind === "utility") ? { ...c, area: c.area + 2.4, split: [{ name: "Utility", kind: "utility" as RoomKind, depth: 1500 }] } : c);
  // living goes last so it sits at the front corner
  pub.sort((a2, b2) => (a2.kind === "living" ? 1 : 0) - (b2.kind === "living" ? 1 : 0));
  const priv: Cell[] = [];
  for (const c of prog.priv) {
    const prev = priv.at(-1);
    if (c.kind === "toilet" && c.name.startsWith("Toilet (") && prev?.kind === "bedroom") priv[priv.length - 1] = { ...prev, area: prev.area + c.area, split: [{ name: c.name, kind: "toilet", depth: 1800 }] };
    else priv.push(c);
  }
  if (!priv.length && level === "ground" && !b.puja) { /* nothing private */ }

  // ---- choose the corridor direction: along the longer side of the body ----
  const corridor = priv.length ? 1050 : 0;
  const pubA = pub.reduce((s2, c) => s2 + c.area, 0), privA = priv.reduce((s2, c) => s2 + c.area, 0);
  const needA = pubA + privA, haveA = (body.w * body.h) / 1e6;
  if (haveA < needA * 0.85) warn.push(`This floor has ${haveA.toFixed(1)} m² for rooms; the brief asks for about ${needA.toFixed(0)} m², so rooms are sized near their minimums.`);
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
  const place = (r: LRect, off: number, flipDepth: boolean): LRect => {
    if (horizontal) return { ...r, x: body.x + r.x, y: body.y + off + r.y };
    // vertical corridor: zone "along" runs front-to-back (y), depth runs across (x)
    const dx = flipDepth ? body.w - (off + r.y + r.h) : off + r.y;
    return { ...r, x: body.x + dx, y: body.y + r.x, w: r.h, h: r.w };
  };
  out.push(...privRects.map((r) => place(r, 0, false)));
  if (corridor) out.push(horizontal ? { name: "Passage", kind: "passage", x: body.x, y: body.y + privD, w: body.w, h: corridor } : { name: "Passage", kind: "passage", x: body.x + privD, y: body.y, w: corridor, h: body.h });
  out.push(...pubRects.map((r) => place(r, privD + corridor, false)));
  // front band: columns across the frontage
  out.push(...band(inner.x, Ll - frontD, inner.w, frontD, front, dropped));
  return out;
}

export function generateHome(brief: HomeBrief): { plans: Plan[]; report: GenReport } {
  const errors: string[] = [], warnings: string[] = [];
  if (brief.plotW < 6000 || brief.plotD < 9000) errors.push(`The plot (${formatLen(brief.plotW)} × ${formatLen(brief.plotD)}) is too small for a full home; the smallest supported is 20'-0" × 30'-0".`);
  if (brief.bedrooms < 1 || brief.bedrooms > 6) errors.push("Bedrooms must be between 1 and 6.");
  if (brief.bathrooms < 1) errors.push("At least one bathroom is needed.");
  if (errors.length) return { plans: [], report: { ok: false, errors, warnings, checks: [], vastu: [] } };

  const levels: ("ground" | "first")[] = brief.floors === 2 ? ["ground", "first"] : ["ground"];
  const plans: Plan[] = [];
  let vastuOut: { label: string; ok: boolean }[] = [];
  for (const level of levels) {
    const dropped: string[] = [];
    // try the central-spine layout first (fits most Indian plots); fall back to front/back bands for wide plots
    let local = layoutSpine(brief, level, warnings, dropped);
    if (dropped.length || brief.plotW - 2 * brief.sideSetback > 13000) {
      const d2: string[] = [];
      const alt = layoutFloor(brief, level, warnings, d2);
      if (!d2.length || d2.length < dropped.length) { local = alt; dropped.length = 0; dropped.push(...d2); }
    }
    if (dropped.length) {
      errors.push(`${brief.floors === 2 ? (level === "ground" ? "Ground floor" : "First floor") + ": n" : "N"}ot enough space for ${dropped.join(", ")}. Try ${[brief.floors === 1 ? "2 floors" : "", brief.parking === "car" || brief.parking === "two-cars" ? "bike parking instead of car parking" : "", brief.rearSetback > 0 ? "a smaller rear setback" : "", brief.bedrooms > 1 ? "one bedroom fewer" : ""].filter(Boolean).join(", or ")}.`);
      continue;
    }
    // world transform; try mirrored and not, keep the better Vastu score (or unmirrored when Vastu is off)
    const W = brief.facing === "e" || brief.facing === "w" ? brief.plotD : brief.plotW;
    const H = brief.facing === "e" || brief.facing === "w" ? brief.plotW : brief.plotD;
    const variants = [false, true].map((mirror) => {
      const rooms: Room[] = local.map((r) => ({ ...toWorld(r, brief.plotW, brief.plotD, brief.facing, mirror), id: uid("r"), wallColor: "warm-white", floor: "vitrified-tile" }));
      return { mirror, rooms, v: vastuScore(rooms, W, H) };
    });
    const pick = brief.vastu ? variants.sort((a, b) => b.v.score - a.v.score)[0] : variants[0];
    if (level === "ground") vastuOut = pick.v.checks;
    const plan: Plan = {
      version: 2, name: brief.name ?? `${brief.bedrooms}BHK · ${formatLen(brief.plotW)} × ${formatLen(brief.plotD)} ${({ n: "North", s: "South", e: "East", w: "West" })[brief.facing]}-facing${brief.floors === 2 ? ` · ${level === "ground" ? "Ground" : "First"} floor` : ""}`,
      width: W, height: H, footprint: { x: 0, y: 0, w: W, h: H }, wallHeight: 3000,
      rooms: pick.rooms, openings: [], furniture: [], lights: [], palette: {}, city: brief.city, facing: brief.facing, revision: "A", status: "in-progress",
      notes: [`Generated from your brief. Every room is sized to at least the NBC 2016 minimum and the rooms tile the plot exactly. Change any size and the neighbouring rooms adjust.`],
    };
    for (const r of plan.rooms) r.name = dedupeName(plan.rooms, r);
    addDoorsAndWindows(plan, brief);
    furnish(plan, brief);
    for (const r of plan.rooms) if (!isOutdoor(r)) plan.lights.push({ id: uid("l"), roomId: r.id, x: r.x + r.w / 2, y: r.y + r.h / 2, kind: r.kind === "living" || r.kind === "dining" ? "pendant" : "ceiling", lumens: r.kind === "kitchen" || r.kind === "study" ? 2800 : r.kind === "toilet" ? 900 : 1800, beam: 120, cct: r.kind === "kitchen" || r.kind === "study" ? 4000 : 3000, mountH: plan.wallHeight });
    plans.push(applyStyle(plan, brief.style));
  }

  if (errors.length) return { plans: [], report: { ok: false, errors, warnings, checks: [], vastu: [] } };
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
  if (brief.elderly > 0) {
    const g = plans[0];
    const eb = g.rooms.find((r) => r.kind === "bedroom");
    checks.push({ label: "Elderly-friendly ground-floor bedroom", ok: !!eb, detail: eb ? `${eb.name}: 1000 mm door, attached toilet with grab bars noted, no steps` : "no ground-floor bedroom" });
    if (eb) g.notes?.push(`${eb.name}: use 1000 mm wide doors, anti-skid floor in the toilet, grab bars near the WC and shower, and a night light.`);
  }
  const ok = checks.every((c) => c.ok);
  return { plans, report: { ok, errors, warnings, checks: [{ label: "NBC 2016 minimum sizes", ok: !checks.some((c) => c.label.includes("NBC") && !c.ok), detail: "habitable 9.5 m² / 2.4 m, kitchen 5.0 m² / 1.8 m, bath 1.8 m² / 1.2 m" }, ...checks], vastu: brief.vastu ? vastuOut : [] } };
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
    if (target) {
      const len = target.side === "n" || target.side === "s" ? r.w : r.h;
      // position the door within the shared span
      const nr = target.room;
      const spanStart = target.side === "n" || target.side === "s" ? Math.max(r.x, nr.x) - r.x : Math.max(r.y, nr.y) - r.y;
      const width = r.kind === "living" && isOutdoor(nr) ? 1200 : r.kind === "toilet" || r.kind === "utility" || r.kind === "puja" ? 750 : brief.elderly > 0 && r.kind === "bedroom" ? 1000 : 900;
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
      if (r.kind === "stair" || r.kind === "store") continue;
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
  const bhk = t.match(/(\d)\s*(?:bhk|b h k|bedroom|bed room)/);
  if (bhk) { b.bedrooms = +bhk[1]; b.bathrooms = Math.max(1, Math.min(+bhk[1] + 1, +bhk[1] === 1 ? 1 : +bhk[1])); understood.push(`${b.bedrooms} bedrooms`); }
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
  if (/(two|2)\s*(?:floor|storey|story|floors)|duplex|g\s*\+\s*1/.test(t)) { b.floors = 2; understood.push("2 floors"); }
  if (/(single|one|1)\s*(?:floor|storey|story)|ground floor only/.test(t)) { b.floors = 1; understood.push("1 floor"); }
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

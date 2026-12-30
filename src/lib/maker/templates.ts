// Product templates. Each one turns a few plain choices into real parts that fit together:
// boards at their true thickness, frames inside their covers, gaps for doors and runners.
import { CUSTOM, freeTemplate } from "./free";
import { softSofa, leaning, meshPart, pipingPart } from "./soft-sofa";
import { type Design, type DetailId, type DimChain, type Hardware, type MatId, type NumDef, type EnumDef, type Params, type Part, type Role, type Template, type V3, colorDef, woodDef } from "./model";

const num = (key: string, label: string, min: number, max: number, step: number, def: number, words: string[], o: Partial<NumDef> = {}): NumDef => ({ key, label, kind: "num", unit: "mm", min, max, step, def, words, ...o });
const count = (key: string, label: string, min: number, max: number, def: number, words: string[]): NumDef => ({ key, label, kind: "num", unit: "count", min, max, step: 1, def, words });
const pick = (key: string, label: string, def: string, words: string[], options: [string, string, string[]][]): EnumDef => ({ key, label, kind: "enum", def, words, options: options.map(([v, l, w]) => ({ v, label: l, words: [l.toLowerCase(), ...w] })) });
const W = (min: number, max: number, def: number, step = 10, hint?: string) => num("width", "Width", min, max, step, def, ["width", "wide", "length", "long"], { size: true, hint });
const D = (min: number, max: number, def: number, step = 10) => num("depth", "Depth", min, max, step, def, ["depth", "deep"], { size: true });
const H = (min: number, max: number, def: number, step = 10) => num("height", "Height", min, max, step, def, ["height", "high", "tall"], { size: true });
const LEGS = pick("legs", "Leg style", "tapered", ["leg style", "legs", "leg"], [["tapered", "Tapered", ["taper"]], ["straight", "Straight", ["square", "block"]]]);

const n = (p: Params, k: string) => Number(p[k]);
const T = 18; // board
const GAP = 3; // between fronts
const FRONT_CLEAR = 2; // door buffer
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Round off a turned outline: one extra point between each pair, on a curve through all of them. */
function smooth(p: [number, number][]): [number, number][] {
  if (p.length < 5) return p;
  return p.flatMap((b, i) => { const c = p[i + 1]; if (!c) return [b]; const a = p[i - 1] ?? b, d = p[i + 2] ?? c, m = (9 * (b[0] + c[0]) - a[0] - d[0]) / 16, lo = Math.min(b[0], c[0]), hi = Math.max(b[0], c[0]); return [b, [r1(Math.max(lo * 0.97, Math.min(hi, m))), r1((b[1] + c[1]) / 2)] as [number, number]]; });
}

/** Collects parts. Boxes are placed by their lowest corner, which is how a carpenter sets out. */
class Kit {
  parts: Part[] = []; hw: Hardware[] = []; dims: DimChain[] = [];
  box(id: string, name: string, mat: MatId, role: Role, size: V3, corners: V3[], explode: V3, o: Partial<Part> = {}) {
    if (!corners.length) return;
    this.parts.push({ no: 0, id, name, mat, role, shape: "box", size, at: corners.map(([x, y, z]) => [x + size[0] / 2, y + size[1] / 2, z + size[2] / 2]), explode, ...o });
  }
  /** Turned part standing at (x, y bottom, z). */
  turned(id: string, name: string, mat: MatId, role: Role, points: [number, number][], stands: V3[], explode: V3, o: Partial<Part> = {}) {
    const profile = smooth(points);
    const h = profile[profile.length - 1][1], d = 2 * Math.max(...profile.map((q) => q[0]));
    this.parts.push({ no: 0, id, name, mat, role, shape: "round", profile, size: [d, h, d], at: stands.map(([x, y, z]) => [x, y + h / 2, z]), explode, ...o });
  }
  bar(id: string, name: string, role: Role, len: number, dia: number, at: V3[], explode: V3, o: Partial<Part> = {}) {
    this.parts.push({ no: 0, id, name, mat: "bought", role, shape: "round", axis: "x", profile: [[dia / 2, 0], [dia / 2, len]], size: [len, dia, dia], at, explode, ...o });
  }
  hard(id: string, name: string, qty: number, unit: string, rate: number) { if (qty > 0) this.hw.push({ id, name, qty, unit, rate }); }
  legs(p: Params, h: number, s: number, spots: [number, number][]) {
    const taper = p.legs !== "straight";
    this.box("legs", `Legs, ${taper ? "tapered" : "straight"}`, "timber", "wood", [s, h, s], spots.map(([x, z]) => [x - s / 2, 0, z - s / 2]), [0, -1, 0], taper ? { shape: "taper", tip: 0.6 } : {});
    this.hard("legfix", "Leg plate with M8 hanger bolt", spots.length, "set", 65);
    this.hard("glides", "Felt floor glide", spots.length, "pcs", 12);
  }
  /** One drawer: front, 12 mm box with a 6 mm base, and a pair of side runners. x0..x0+w is the clear opening. */
  drawers(id: string, xs: number[], w: number, rows: { y: number; h: number }[], zBack: number, zFace: number, front: { xs: number[]; w: number; z: number; ys: { y: number; h: number }[] }, role: Role) {
    const depth = zFace - zBack, L = [500, 450, 400, 350, 300, 250, 200].find((l) => l <= depth - 6) ?? 200;
    const bw = r1(w - 26), bh = r1(Math.min(180, Math.max(60, Math.min(...rows.map((q) => q.h)) - 40))), z = zFace - L;
    front.ys.forEach(({ h }, i) => { if (i === front.ys.findIndex((q) => Math.abs(q.h - h) < 0.05)) this.box(`${id}-front${i || ""}`, "Drawer front", "ply18", role, [front.w, h, T], front.ys.filter((q) => Math.abs(q.h - h) < 0.05).flatMap((q) => front.xs.map((fx): V3 => [fx, q.y, front.z])), [0, 0, 1.6], { front: true }); });
    const spots = xs.flatMap((x0) => rows.map((q) => ({ x0, x: x0 + 13, y: q.y + 14 })));
    this.box(`${id}-side`, "Drawer side", "ply12", "inside", [12, bh, L], spots.flatMap(({ x, y }): V3[] => [[x, y + 6, z], [x + bw - 12, y + 6, z]]), [0, 0, 0.9]);
    this.box(`${id}-end`, "Drawer front and back", "ply12", "inside", [bw - 24, bh, 12], spots.flatMap(({ x, y }): V3[] => [[x + 12, y + 6, z], [x + 12, y + 6, z + L - 12]]), [0, 0, 0.9]);
    this.box(`${id}-base`, "Drawer base", "ply6", "inside", [bw, 6, L], spots.map(({ x, y }) => [x, y, z]), [0, -0.12, 0.9]);
    this.box(`${id}-runner`, `Soft-close runner ${L} mm`, "bought", "metal", [13, 45, L], spots.flatMap(({ x0, y }): V3[] => [[x0, y + 8, z], [x0 + w - 13, y + 8, z]]), [0, 0, 0.45]);
    this.hard(`${id}-runner`, `Soft-close drawer runner ${L} mm`, spots.length, "pair", 780);
    this.hard(`${id}-screw`, "Drawer front fixing screw 4 × 30", spots.length * 4, "pcs", 2);
  }
}
const spread = (total: number, k: number, gap: number) => { const w = r1((total - gap * (k - 1)) / k); return Array.from({ length: k }, (_, i) => ({ s: i * (w + gap), w })); };
const hinges = (h: number) => (h <= 900 ? 2 : h <= 1600 ? 3 : h <= 2000 ? 4 : 5);

type Built = Omit<Design, "template" | "name" | "code" | "params">;
const done = (k: Kit, w: number, d: number, h: number, o: { details: DetailId[]; sectionX: number; hours: Design["hours"]; laminate?: boolean; facts?: Record<string, number>; notes?: string[]; problem?: string | false }): Built => ({
  problem: o.problem || undefined,
  W: w, D: d, H: h, parts: k.parts, hardware: k.hw, dims: k.dims, details: o.details, sectionX: o.sectionX, hours: o.hours, laminate: o.laminate ?? false, facts: o.facts ?? {}, notes: o.notes ?? [],
});

/** Carcass: sides run full height, top and bottom sit between them, the 6 mm back sits between the sides behind the shelves. */
function carcass(k: Kit, x0: number, y0: number, z0: number, w: number, h: number, d: number, bays: number) {
  const inner = w - 2 * T, bay = r1((inner - (bays - 1) * T) / bays), zi = z0 + 6, di = d - 6;
  k.box("sides", "Side panel", "ply18", "color", [T, h, d], [[x0, y0, z0], [x0 + w - T, y0, z0]], [1, 0, 0]);
  k.box("top", "Top panel", "ply18", "inside", [inner, T, di], [[x0 + T, y0 + h - T, zi]], [0, 1, 0]);
  k.box("bottom", "Bottom panel", "ply18", "inside", [inner, T, di], [[x0 + T, y0, zi]], [0, -0.45, 0]);
  const bx = Array.from({ length: bays }, (_, i) => x0 + T + i * (bay + T));
  // a back too big for one sheet is cut in strips that meet on the middle of a divider
  const fits = (bw: number) => (h <= 2430 && bw <= 1210) || (h <= 1210 && bw <= 2430), left = (i: number) => (i ? bx[i] - T / 2 : x0 + T), right = (i: number) => (i < bays - 1 ? bx[i] + bay + T / 2 : x0 + w - T);
  const strips: { x: number; w: number }[] = [];
  for (let i = 0; i < bays; ) { let j = i; while (j + 1 < bays && fits(right(j + 1) - left(i))) j++; strips.push({ x: left(i), w: r1(right(j) - left(i)) }); i = j + 1; }
  [...new Set(strips.map((q) => q.w))].forEach((bw, i) => k.box(`back${i || ""}`, "Back panel", "ply6", "inside", [bw, h, 6], strips.filter((q) => q.w === bw).map((q) => [q.x, y0, z0]), [0, 0, -1]));
  if (bays > 1) k.box("divider", "Vertical divider", "ply18", "inside", [T, h - 2 * T, di], bx.slice(1).map((x) => [x - T, y0 + T, zi]), [0, 0, 0]);
  k.hard("confirmat", "Confirmat screw 7 × 50", 8 + (bays - 1) * 4, "pcs", 4);
  k.hard("dowel", "Beech dowel 8 × 35", 8 + (bays - 1) * 4, "pcs", 2);
  return { bay, bx, zi, di, yi: y0 + T, hi: h - 2 * T };
}
function doors(k: Kit, x0: number, y0: number, w: number, h: number, z: number, cols: { s: number; w: number }[], at: number[]) {
  const dw = cols[0].w;
  k.box("doors", "Door", "ply18", "color", [dw, h, T], at.map((i) => [x0 + cols[i].s, y0, z]), [0, 0, 1.6], { front: true });
  const hl = Math.min(320, Math.round(h / 3));
  k.box("door-handles", `Bar handle ${hl} mm`, "bought", "metal", [12, hl, 28], at.map((i) => [x0 + cols[i].s + (i % 2 ? 40 : dw - 52), y0 + (h - hl) / 2, z + T]), [0, 0, 2.1], { outside: true });
  k.hard("hinge", "Soft-close cup hinge 35 mm", at.length * hinges(h), "pcs", 145);
  k.hard("handle", `Bar handle ${hl} mm`, at.length, "pcs", 320);
}

// ------------------------------------------------------------------ sofa
const bent = (p: Params) => p.shape === "angled" || p.shape === "curved", SOFA_SHAPE: Record<string, string> = { boxy: "Straight", rounded: "Rounded", angled: "Angled", curved: "Curved" };
/** Good starting sizes for each sofa shape. */
export const SOFA_START: Record<string, Params> = {
  boxy: {}, rounded: { shape: "rounded", cloth: "boucle", width: 2400, armWidth: 120, armHeight: 600, height: 760, cushion: 160, legHeight: 100, scatter: 3, legs: "round", wood: "wenge" },
  angled: { shape: "angled", cloth: "boucle", width: 2700, seats: 2, split: 40, bend: 28, armWidth: 110, armHeight: 580, height: 720, cushion: 170, legHeight: 100, scatter: 3, legs: "plinth", wood: "wenge" },
  curved: { shape: "curved", cloth: "boucle", width: 2400, seats: 3, bend: 40, armWidth: 120, armHeight: 580, height: 740, cushion: 160, legHeight: 100, scatter: 3, legs: "plinth", wood: "wenge" },
};
const SOFA_LEGS = pick("legs", "Leg style", "tapered", ["leg style", "legs", "leg"], [["tapered", "Tapered", ["taper"]], ["straight", "Straight", ["square", "block"]], ["round", "Round legs", ["round leg", "cylinder legs", "cylindrical legs"]], ["plinth", "Plinth", ["curved plinth", "plinth base", "block base"]]]);
const sofa: Template = {
  id: "sofa", name: "Sofa", code: "SF", blurb: "Straight, rounded, angled or curved", words: ["sofa", "couch", "settee", "armchair"],
  params: [W(700, 3000, 2100), D(750, 1100, 900), H(700, 1000, 850), count("seats", "Seats", 1, 4, 3, ["seat", "seats", "seater", "people", "person"]),
    pick("shape", "Shape", "boxy", ["shape", "style"], [["boxy", "Boxy", ["square shape", "straight sofa", "straight shape"]], ["rounded", "Rounded", ["rounded shape", "round shape", "rounded back", "round arms", "rounded arms", "soft shape"]], ["angled", "Angled", ["angle shape", "bent", "kinked", "boomerang"]], ["curved", "Curved", ["curve", "curvy", "crescent", "banana"]]]),
    { ...pick("side", "End that turns forward", "left", ["turned end"], [["left", "Left end", ["left side"]], ["right", "Right end", ["right side"]]]), when: (p) => p.shape === "angled" },
    num("seatHeight", "Seat height", 380, 500, 5, 430, ["seat height"]), num("armWidth", "Arm width", 90, 260, 5, 150, ["arm width", "arms", "arm"]), num("armHeight", "Arm height", 520, 720, 5, 620, ["arm height"]),
    num("cushion", "Seat cushion", 100, 180, 5, 140, ["cushion", "cushion thickness", "seat cushion"]), num("legHeight", "Leg height", 60, 200, 5, 120, ["leg height"]),
    { ...num("bend", "Bend", 10, 60, 1, 28, ["bend", "angle"]), unit: "deg", when: bent }, { ...num("split", "Turned end’s share", 28, 60, 1, 40, ["split", "share", "short side"]), unit: "%", when: (p) => p.shape === "angled" }, count("scatter", "Loose cushions", 0, 6, 0, ["loose cushion", "loose cushions", "scatter cushions", "throw cushions", "throw pillows", "pillows", "pillow"]),
    SOFA_LEGS, colorDef("Fabric colour", "terracotta"), pick("cloth", "Fabric type", "weave", ["fabric type", "texture"], [["weave", "Plain weave", ["cotton"]], ["boucle", "Bouclé", ["boucle", "teddy"]], ["velvet", "Velvet", ["suede"]], ["linen", "Linen", []], ["leather", "Leather", ["leatherette"]]]),
    pick("piping", "Piping", "no", [], [["no", "No piping", ["remove piping", "without piping", "remove the piping"]], ["yes", "Piping", ["contrast piping"]]]), { ...colorDef("Piping and print colour", "cobalt"), key: "accent", words: ["accent", "piping colour"], when: (p) => p.piping === "yes" || (Number(p.scatter) > 0 && p.print === "brush") },
    { ...pick("print", "Loose cushion fabric", "plain", ["pattern"], [["plain", "Plain", ["plain cushions", "no pattern"]], ["brush", "Brush-stroke print", ["patterned", "printed", "print", "brush strokes", "pattern"]]]), when: (p) => Number(p.scatter) > 0 }, woodDef("sheesham")],
  build(p) {
    const s0 = n(p, "seats"), title = `${SOFA_SHAPE[String(p.shape)]} ${s0 === 1 ? "armchair" : bent(p) ? `sofa, ${s0} seat cushions` : `${s0}-seat sofa`}`;
    if (p.shape !== "boxy") return { ...softSofa(p), title };
    const k = new Kit(), w = n(p, "width"), d = n(p, "depth"), h = n(p, "height"), s = n(p, "seats"), sh = n(p, "seatHeight"), aw = n(p, "armWidth"), ah = n(p, "armHeight"), ct = n(p, "cushion"), lh = n(p, "legHeight");
    const pad = 15, x0 = -w / 2, z0 = -d / 2, inner = w - 2 * aw, backT = 140, backC = 150, hb = sh - ct - lh, core = aw - 2 * pad, R = 38;
    // frame, inside the covers
    const armH = ah - lh - pad, armD = d - 2 * pad, ax = [x0 + pad, x0 + w - aw + pad];
    k.box("arm-skin", "Arm side panel", "ply12", "inside", [12, armH, armD], ax.flatMap((x): V3[] => [[x, lh, z0 + pad], [x + core - 12, lh, z0 + pad]]), [0.9, 0, 0]);
    k.box("arm-post", "Arm post", "timber", "wood", [core - 24, armH, 50], ax.flatMap((x): V3[] => [[x + 12, lh, z0 + pad], [x + 12, lh, z0 + pad + armD - 50]]), [0.9, 0, 0]);
    k.box("arm-rail", "Arm rail", "timber", "wood", [core - 24, 50, armD - 100], ax.flatMap((x): V3[] => [[x + 12, lh, z0 + pad + 50], [x + 12, lh + armH - 50, z0 + pad + 50]]), [0.9, 0, 0]);
    const cx = x0 + aw - pad, cl = inner + 2 * pad, rh = hb - pad;
    k.box("seat-rail", "Seat rail, front and back", "timber", "wood", [cl, rh, R], [[cx, lh, z0 + pad], [cx, lh, d / 2 - pad - R]], [0, -0.35, 0]);
    k.box("cross-rail", "Seat cross rail", "timber", "wood", [R, rh, armD - 2 * R], Array.from({ length: s + 1 }, (_, i) => [cx + ((cl - R) / s) * i, lh, z0 + pad + R] as V3), [0, -0.35, 0]);
    const by = lh + rh, bh = h - pad - by;
    const bl = inner - 2 * pad, bx = -bl / 2; // stays inside the back cover, clear of the arms
    k.box("back-post", "Back upright", "timber", "wood", [R, bh - R, R], Array.from({ length: s + 1 }, (_, i) => [bx + ((bl - R) / s) * i, by, z0 + pad] as V3), [0, 0.15, -0.9]);
    k.box("back-rail", "Back top rail", "timber", "wood", [bl, R, R], [[bx, by + bh - R, z0 + pad]], [0, 0.15, -0.9]);
    const lx = w / 2 - pad - core / 2, lz = d / 2 - pad - 25, mids = Array.from({ length: Math.max(0, s - 2) }, (_, i) => -inner / 2 + (inner / (s - 1)) * (i + 1));
    const midFeet = mids.flatMap((x): [number, number][] => [[x, d / 2 - pad - R / 2], [x, z0 + pad + R / 2]]);
    if (p.legs === "plinth") { k.box("legs", "Plinth, shaped from glued blocks", "timber", "wood", [aw - 30, lh, d - 50], [[x0 + 15, 0, z0 + 25], [w / 2 - aw + 15, 0, z0 + 25]], [0, -1, 0]); if (midFeet.length) k.box("centre-foot", "Centre support foot", "timber", "wood", [45, lh, 45], midFeet.map(([x, z]) => [x - 22.5, 0, z - 22.5]), [0, -1, 0]); k.hard("plinthfix", "Plinth screw 6 × 80 with plug", 8 + midFeet.length * 2, "pcs", 6); k.hard("glides", "Felt floor glide", 8 + midFeet.length, "pcs", 12); }
    else if (p.legs === "round") { k.turned("legs", "Legs, round", "timber", "wood", [[24, 0], [26, lh]], [[-lx, 0, lz], [lx, 0, lz], [-lx, 0, -lz], [lx, 0, -lz], ...midFeet.map(([x, z]): V3 => [x, 0, z])], [0, -1, 0]); k.hard("legfix", "Leg plate with M8 hanger bolt", 4 + midFeet.length, "set", 65); k.hard("glides", "Felt floor glide", 4 + midFeet.length, "pcs", 12); }
    else k.legs(p, lh, 45, [[-lx, lz], [lx, lz], [-lx, -lz], [lx, -lz], ...mids.flatMap((x): [number, number][] => [[x, d / 2 - pad - R / 2], [x, z0 + pad + R / 2]])]);
    // covers and cushions
    const soft = { shape: "soft" as const };
    k.box("arm-cover", "Arm, foam and fabric", "cover", "color", [aw, ah - lh, d], [[x0, lh, z0], [w / 2 - aw, lh, z0]], [2, 0, 0], soft);
    k.box("back-cover", "Back, foam and fabric", "cover", "color", [inner, h - lh, backT], [[-inner / 2, lh, z0]], [0, 0.3, -2], soft);
    k.box("base-cover", "Seat base cover", "cover", "color", [inner, hb, d - backT], [[-inner / 2, lh, z0 + backT]], [0, -0.1, 1.5], soft);
    const cw = r1(inner / s);
    k.box("seat-cushion", "Seat cushion", "cushion", "color", [cw, ct, d - backT], Array.from({ length: s }, (_, i) => [-inner / 2 + cw * i, sh - ct, z0 + backT] as V3), [0, 1.1, 0.4], soft);
    k.box("back-cushion", "Back cushion", "cushion", "color", [cw, h - sh - 20, backC], Array.from({ length: s }, (_, i) => [-inner / 2 + cw * i, sh, z0 + backT] as V3), [0, 1.7, 0], soft);
    k.hard("spring", "Zigzag spring with clips", Math.round(inner / 110), "pcs", 48); k.hard("webbing", "Elastic webbing 70 mm", Math.ceil((inner / 150) * ((h - sh) / 1000) + 2 * (inner / 1000)), "m", 38);
    k.hard("frame-screw", "Frame screw 5 × 70", 8 * (s + 1) + 24, "pcs", 4); k.hard("zip", "Cushion zip with slider", s * 2, "pcs", 45);
    if (p.piping === "yes") {
      const F = d / 2 + 1, arm = (a: number, b: number): V3[] => [[a, ah, z0 + 20], [a, ah, F], [b, ah, F], [b, ah, z0 + backT]], seat = (i: number): V3[] => { const a = -inner / 2 + cw * i + 4, b = a + cw - 8; return [[a, sh - 6, z0 + backT + backC], [a, sh - 6, F], [b, sh - 6, F], [b, sh - 6, z0 + backT + backC]]; };
      const q = pipingPart([arm(x0 + 2, x0 + aw - 2), arm(w / 2 - 2, w / 2 - aw + 2)], [0, 0, 0]), u = pipingPart(Array.from({ length: s }, (_, i) => seat(i)), [0, 1.1, 0.4]); k.parts.push({ ...q.part, name: "Piping cord, arms" }, { ...u.part, id: "piping-seat", name: "Piping cord, seat cushions" }); k.hard("piping", "Piping cord 6 mm, fabric covered", Math.ceil((q.metres + u.metres) * 1.1), "m", 42);
    }
    const ls = n(p, "scatter"), lw = Math.min(450, inner / Math.max(1, ls) - 8), lt = Math.min(140, lw * 0.34);
    for (let i = 0; i < ls; i++) k.parts.push(meshPart(`scatter-${i}`, `Loose cushion ${i + 1}`, "cushion", "print", leaning(lw, Math.min(420, lw), lt, ([x, y, z]) => [x + (i - (ls - 1) / 2) * (lw + 8), y + sh + 1, z + z0 + backT + backC + 3]), [0, 2.2, 0.6], { cut: [lw, Math.min(420, lw), lt], outside: true }));
    k.hard("zip-loose", "Loose cushion zip with slider", ls, "pcs", 45);
    k.dims.push({ view: "front", dir: "h", stops: [x0, x0 + aw, w / 2 - aw, w / 2] }, { view: "front", dir: "v", stops: [0, lh, sh - ct, sh, ah, h] }, { view: "side", dir: "h", stops: [z0, z0 + backT, z0 + backT + backC, d / 2] });
    return { ...done(k, w, d, h, { details: ["arm", "backjoint", "seat", "leg", "seam", "fill"], sectionX: -inner / 2 + cw / 2 + 60 > w / 2 ? 0 : -inner / 2 + cw / 2, hours: { carpentry: 9 + 2 * s, upholstery: 10 + 5 * s, polish: 1.5 },
      problem: ah > h ? `the arms (${ah} mm) would be higher than the back (${h} mm)` : hb < 60 && `the legs and cushion leave only ${hb} mm for the seat frame, which needs 60 mm`,
      facts: { seatHeight: sh, seatDepth: d - backT - backC, perSeat: inner / s, armOverSeat: ah - sh, baseFrame: rh },
      notes: ["Frame joints: glue and screw, two screws at each joint.", "Seat foam 40 kg/m³, back foam 28 kg/m³, with polyfill wrap.", "Black dust cover under the seat."] }), title };
  },
};

// ------------------------------------------------------------------ bedside table
const bedside: Template = {
  id: "bedside", name: "Bedside table", code: "BT", blurb: "Drawers on soft-close runners, on legs", words: ["bedside", "bedside table", "night stand", "nightstand"],
  params: [W(350, 700, 450), D(300, 550, 400), H(400, 750, 550), count("drawers", "Drawers", 1, 3, 2, ["drawer", "drawers"]), pick("shelf", "Open shelf", "none", ["open shelf", "shelf", "niche"], [["none", "No shelf", ["without shelf", "no open shelf"]], ["open", "Open shelf", ["with shelf", "niche"]]]),
    num("legHeight", "Leg height", 60, 250, 5, 120, ["leg height"]), LEGS, colorDef("Front colour", "ivory"), woodDef("oak")],
  build(p) {
    const k = new Kit(), w = n(p, "width"), d = n(p, "depth"), h = n(p, "height"), lh = n(p, "legHeight"), q = n(p, "drawers"), open = p.shelf === "open";
    const x0 = -w / 2, z0 = -d / 2, cd = d - T - FRONT_CLEAR, ch = h - T - lh;
    k.box("tabletop", "Table top", "ply18", "wood", [w, T, d], [[x0, h - T, z0]], [0, 1.7, 0], { front: true });
    const c = carcass(k, x0, lh, z0, w, ch, cd, 1), zf = z0 + cd;
    const nicheH = open ? Math.round(ch * 0.36) : 0;
    if (open) k.box("shelf", "Fixed shelf", "ply18", "inside", [c.bay, T, c.di], [[c.bx[0], lh + nicheH, c.zi]], [0, 0.1, 0]);
    const fy0 = lh + nicheH, fh = ch - nicheH - GAP, rows = spread(fh, q, GAP);
    const lo = open ? lh + nicheH + T : lh + T, hi = lh + ch - T, openH = (hi - lo) / q;
    k.drawers("drawer", [c.bx[0]], c.bay, rows.map((_, i) => ({ y: lo + openH * i, h: openH })), c.zi, zf, { xs: [x0], w, z: zf + FRONT_CLEAR, ys: rows.map((r) => ({ y: r1(fy0 + r.s), h: r.w })) }, "color");
    k.box("knob", "Bar handle 128 mm", "bought", "metal", [128, 12, 28], rows.map((r) => [-64, fy0 + r.s + r.w / 2 - 6, zf + FRONT_CLEAR + T]), [0, 0, 2.2], { outside: true });
    k.hard("handle", "Bar handle 128 mm", q, "pcs", 220);
    k.legs(p, lh, 38, [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => [a * (w / 2 - 45), b * (d / 2 - 50)] as [number, number]));
    k.dims.push({ view: "front", dir: "v", stops: [0, lh, ...(open ? [fy0] : []), h - T, h] }, { view: "side", dir: "h", stops: [z0, zf, d / 2] }, { view: "front", dir: "h", stops: [x0, x0 + w] });
    return done(k, w, d, h, { details: ["corner", "drawer", "leg", "glide"], sectionX: 60, laminate: true, hours: { carpentry: 5 + 2 * q, upholstery: 0, polish: 2 }, problem: openH < 90 && `${q} drawer${q > 1 ? "s" : ""} would leave only ${Math.round(openH)} mm for each one, which needs 90 mm. Use fewer drawers, shorter legs or more height`,
      facts: { drawerFront: rows[0].w, drawerOpening: openH, shelfSpan: c.bay }, notes: ["Edge band all exposed board edges, 2 mm on fronts."] });
  },
};

// ------------------------------------------------------------------ wardrobe
const wardrobe: Template = {
  id: "wardrobe", name: "Wardrobe", code: "WR", blurb: "Hinged or sliding, hanging and shelves", words: ["wardrobe", "almirah", "cupboard", "closet"],
  params: [W(800, 2400, 1800, 10, "One cabinet is limited by the 2440 mm board. For a wider wall, make two side by side."), D(500, 700, 600), H(1800, 2400, 2100), count("doors", "Doors", 2, 6, 4, ["door", "doors", "shutter", "shutters"]), pick("opening", "Doors open", "hinged", ["opening", "door type"], [["hinged", "Hinged", ["swing", "openable"]], ["sliding", "Sliding", ["slide", "slider"]]]),
    count("shelves", "Shelves per bay", 2, 6, 4, ["shelf", "shelves"]), colorDef("Door colour", "ivory"), woodDef("walnut")],
  build(p) {
    const k = new Kit(), w = n(p, "width"), d = n(p, "depth"), h = n(p, "height"), slide = p.opening === "sliding", q = slide ? Math.min(3, n(p, "doors")) : n(p, "doors"), sh = n(p, "shelves");
    const pl = 80, x0 = -w / 2, z0 = -d / 2, cd = slide ? d - 80 : d - T - FRONT_CLEAR, ch = h - pl, bays = Math.max(slide ? q : Math.ceil(q / 2), Math.ceil((w - 2 * T) / 1000)), zf = z0 + cd;
    k.box("plinth", "Plinth, front and back", "ply18", "dark", [w, pl, T], [[x0, 0, z0 + 20], [x0, 0, zf - 50]], [0, -1.1, 0]);
    k.box("plinth-end", "Plinth end", "ply18", "dark", [T, pl, cd - 70 - T], [[x0, 0, z0 + 20 + T], [w / 2 - T, 0, z0 + 20 + T]], [0, -1.1, 0]);
    const c = carcass(k, x0, pl, z0, w, ch, cd, bays), sd = c.di - 20;
    const hang = c.bx.filter((_, i) => i % 2 === 0), stack = c.bx.filter((_, i) => i % 2 === 1);
    const topY = c.yi + c.hi - 320;
    k.box("top-shelf", "Fixed top shelf", "ply18", "inside", [c.bay, T, sd], hang.map((x) => [x, topY, c.zi]), [0, 0, 0.6]);
    k.bar("rod", "Hanging rod 25 mm", "metal", c.bay, 25, hang.map((x) => [x + c.bay / 2, topY - 60, c.zi + 280]), [0, -0.1, 0.8]);
    k.hard("rod", `Hanging rod 25 mm, ${Math.round(c.bay)} mm long, with sockets`, hang.length, "set", 260);
    k.box("shelf", "Adjustable shelf", "ply18", "inside", [c.bay, T, sd], stack.flatMap((x) => Array.from({ length: sh }, (_, i) => [x, r1(c.yi + ((c.hi + T) / (sh + 1)) * (i + 1) - T), c.zi] as V3)), [0, 0, 0.6]);
    k.hard("pin", "Shelf support pin 5 mm", stack.length * sh * 4, "pcs", 4);
    let frontW: number, frontH: number;
    if (slide) {
      const lap = 50, dw = r1((w + lap * (q - 1)) / q), y0 = pl + 20, dh = ch - 20 - 60;
      k.box("track-top", "Top track and fascia", "bought", "metal", [w, 60, 80], [[x0, h - 60, zf]], [0, 0.6, 1.2]);
      k.box("track-bottom", "Bottom track", "bought", "metal", [w, 20, 80], [[x0, pl, zf]], [0, -0.7, 1.2]);
      k.box("sliding-door", "Sliding door", "ply18", "color", [dw, dh, T], Array.from({ length: q }, (_, i) => [x0 + i * (dw - lap), y0, zf + (i % 2 ? 44 : 12)] as V3), [0, 0, 2.2], { front: true });
      k.hard("track", `Sliding track and roller kit, ${q} doors, ${w} mm`, 1, "set", 1900 + w * 1.6); frontW = dw; frontH = dh;
    } else {
      const cols = spread(w, q, GAP); frontW = cols[0].w; frontH = ch;
      doors(k, x0, pl, w, ch, zf + FRONT_CLEAR, cols, cols.map((_, i) => i));
    }
    k.hard("wallfix", "Wall anchor bracket", 2, "pcs", 45);
    k.dims.push({ view: "front", dir: "h", stops: slide ? [x0, w / 2] : spread(w, q, GAP).flatMap((s) => [x0 + s.s, x0 + s.s + s.w]) }, { view: "front", dir: "v", stops: [0, pl, h] }, { view: "side", dir: "h", stops: [z0, zf, d / 2] });
    return done(k, w, d, h, { details: slide ? ["corner", "shelf", "track"] : ["corner", "shelf", "hinge"], sectionX: c.bx[bays > 1 ? 1 : 0] + c.bay / 2, laminate: true, hours: { carpentry: 14 + 5 * bays + 1.5 * q, upholstery: 0, polish: 3 },
      facts: { doorWidth: slide ? 0 : frontW, doorHeight: frontH, shelfSpan: c.bay, hangDepth: cd - 6, hangDrop: topY - 60 - c.yi, tall: h / d }, notes: ["Fix to the wall with both anchor brackets before loading.", "Shelf pin holes at 32 mm pitch.", ...(slide ? [] : ["Leave a 3 mm gap between doors."])] });
  },
};

// ------------------------------------------------------------------ TV unit
const tv: Template = {
  id: "tv", name: "TV unit", code: "TV", blurb: "Low cabinet with an optional slatted wall panel", words: ["tv unit", "tv", "media unit", "television"],
  params: [W(1000, 2400, 1800, 10, "One cabinet is limited by the 2440 mm board. For a wider wall, make two side by side."), D(300, 550, 400), H(350, 700, 480), count("doors", "Compartments", 2, 5, 4, ["compartment", "compartments", "door", "doors"]), count("drawers", "Of these, drawers", 0, 5, 2, ["drawer", "drawers"]),
    pick("panel", "Wall panel", "slats", ["panel", "wall panel", "back panel"], [["slats", "Slatted panel", ["slats", "fluted", "with panel"]], ["none", "No panel", ["without panel", "remove panel"]]]), num("panelHeight", "Panel top from floor", 1200, 2100, 10, 1700, ["panel height"]),
    num("legHeight", "Leg height", 60, 200, 5, 120, ["leg height"]), LEGS, colorDef("Front colour", "ivory"), woodDef("walnut")],
  build(p) {
    const k = new Kit(), w = n(p, "width"), d = n(p, "depth"), ch0 = n(p, "height"), q = n(p, "doors"), dr = Math.min(q, n(p, "drawers")), lh = n(p, "legHeight"), panel = p.panel !== "none", ph = n(p, "panelHeight");
    const x0 = -w / 2, z0 = -d / 2, cd = d - T - FRONT_CLEAR, ch = ch0 - T - lh, zf = z0 + cd, H0 = panel ? ph : ch0;
    k.box("tabletop", "Unit top", "ply18", "wood", [w, T, d], [[x0, ch0 - T, z0]], [0, 1.2, 0], { front: true });
    const c = carcass(k, x0, lh, z0, w, ch, cd, q), cols = spread(w, q, GAP), fh = ch - GAP;
    const order = Array.from({ length: q }, (_, i) => i), dset = order.filter((i) => i < Math.ceil(dr / 2) || i >= q - Math.floor(dr / 2));
    if (dset.length) k.drawers("drawer", dset.map((i) => c.bx[i]), c.bay, [{ y: c.yi, h: c.hi }], c.zi, zf, { xs: dset.map((i) => x0 + cols[i].s), w: cols[0].w, z: zf + FRONT_CLEAR, ys: [{ y: lh, h: fh }] }, "wood");
    if (dset.length) { k.box("knob", "Bar handle 128 mm", "bought", "metal", [128, 12, 28], dset.map((i) => [x0 + cols[i].s + cols[i].w / 2 - 64, lh + fh / 2 - 6, zf + FRONT_CLEAR + T]), [0, 0, 2.2], { outside: true }); k.hard("handle2", "Bar handle 128 mm", dset.length, "pcs", 220); }
    const rest = order.filter((i) => !dset.includes(i));
    if (rest.length) doors(k, x0, lh, w, fh, zf + FRONT_CLEAR, cols, rest);
    const lx = w / 2 - 60, lz = d / 2 - 55, xs = w > 1500 ? [-lx, 0, lx] : [-lx, lx];
    k.legs(p, lh, 40, xs.flatMap((x): [number, number][] => [[x, lz], [x, -lz]]));
    if (panel) {
      const bh = ph - ch0, cols2 = Math.ceil(w / 1220), pw = r1(w / cols2);
      k.box("panel-back", "Wall panel backing", "ply18", "dark", [pw, bh, T], Array.from({ length: cols2 }, (_, i) => [x0 + pw * i, ch0, z0] as V3), [0, 0.5, -0.8]);
      const pitch = 55, sn = Math.floor((w - 30) / pitch) + 1, m = (w - 30 - (sn - 1) * pitch) / 2;
      k.box("slat", "Slat", "timber", "wood", [30, bh, 20], Array.from({ length: sn }, (_, i) => [r1(x0 + m + pitch * i), ch0, z0 + T] as V3), [0, 0.5, 0.3]);
      k.hard("cleat", "Aluminium wall cleat", Math.max(2, Math.ceil(w / 900)), "pair", 240);
    }
    k.hard("grommet", "Cable grommet 60 mm", 1, "pcs", 60);
    k.dims.push({ view: "front", dir: "h", stops: cols.flatMap((s) => [x0 + s.s, x0 + s.s + s.w]) }, { view: "front", dir: "v", stops: [0, lh, ch0 - T, ch0, ...(panel ? [ph] : [])] }, { view: "side", dir: "h", stops: [z0, zf, d / 2] });
    return done(k, w, d, H0, { details: dset.length ? ["corner", "drawer", rest.length ? "hinge" : "leg", "glide"] : ["corner", "hinge", "leg", "glide"], sectionX: c.bx[0] + c.bay / 2 + 70, laminate: true, hours: { carpentry: 10 + 2 * q + (panel ? 7 : 0), upholstery: 0, polish: 4 },
      facts: { doorWidth: rest.length ? cols[0].w : 0, shelfSpan: c.bay, drawerOpening: dset.length ? c.hi : 0 }, notes: ["Leave a 3 mm gap between fronts.", "Keep a 60 mm cable hole behind the television.", ...(panel ? ["Hang the panel on wall cleats. It does not rest its weight on the unit."] : [])] });
  },
};

// ------------------------------------------------------------------ bed
const MATTRESS: Record<string, [number, number]> = { single: [914, 1981], queen: [1524, 1981], king: [1829, 1981] };
const bed: Template = {
  id: "bed", name: "Storage bed", code: "BD", blurb: "Padded headboard, box storage below", words: ["bed", "storage bed", "cot"],
  params: [pick("mattress", "Mattress", "queen", ["mattress", "size", "bed size"], [["single", "Single 36 × 78 in", ["single"]], ["queen", "Queen 60 × 78 in", ["queen", "double"]], ["king", "King 72 × 78 in", ["king"]]]),
    num("height", "Headboard height", 800, 1500, 10, 1100, ["height", "headboard", "headboard height", "high", "tall"], { size: true }), num("railHeight", "Side height", 220, 380, 5, 300, ["side height", "rail height", "bed height"]),
    pick("storage", "Storage", "hydraulic", ["storage"], [["hydraulic", "Hydraulic lift", ["hydraulic", "lift", "with storage", "gas lift"]], ["none", "No storage", ["without storage"]]]), colorDef("Headboard fabric", "terracotta"), woodDef("walnut")],
  build(p) {
    const k = new Kit(), [mw, ml] = MATTRESS[String(p.mattress)], h = n(p, "height"), rh = n(p, "railHeight"), store = p.storage !== "none";
    const ft = 60, pad = 50, lip = 50, w = mw + 2 * T + 20, box = T + ml + 20 + (pad - T) + T, d = T + box, x0 = -w / 2, z0 = -d / 2, zb = z0 + T, inner = w - 2 * T, li = box - 2 * T, deckY = ft + rh - lip;
    const hp = h - ft > 1210 ? 2 : 1; // a tall headboard is made in two halves, joined under the padding
    k.box("headboard", "Headboard panel", "ply18", "inside", [w / hp, h - ft, T], Array.from({ length: hp }, (_, i) => [x0 + (w / hp) * i, ft, z0] as V3), [0, 0.2, -1.2]);
    k.box("rail", "Side panel", "ply18", "wood", [T, rh, box], [[x0, ft, zb], [w / 2 - T, ft, zb]], [1, 0, 0], { front: true });
    k.box("end", "Head and foot panel", "ply18", "wood", [inner, rh, T], [[x0 + T, ft, zb], [x0 + T, ft, d / 2 - T]], [0, 0, 1], { front: true });
    const zi = zb + T, half = r1(li / 2), base = store ? 12 : 0;
    if (store) k.box("floor", "Storage floor", "ply12", "inside", [inner, 12, half], [[x0 + T, ft, zi], [x0 + T, ft, zi + half]], [0, -0.5, 0]);
    const ph = deckY - T - ft - base;
    k.box("spine", "Centre support", "ply18", "inside", [T, ph, li], [[-T / 2, ft + base, zi]], [0, 0.1, 0]);
    k.box("batten", "Deck batten", "timber", "wood", [25, 40, li], [[x0 + T, deckY - T - 40, zi], [w / 2 - T - 25, deckY - T - 40, zi]], [0, 0.35, 0]);
    k.box("deck", "Mattress deck", "ply18", "inside", [inner, T, half], [[x0 + T, deckY - T, zi], [x0 + T, deckY - T, zi + half]], [0, 1, 0]);
    k.box("foot", "Foot block", "timber", "dark", [60, ft, 60], [-1, 0, 1].flatMap((a) => [-1, 1].map((b) => [a * (w / 2 - 50) - 30, 0, b * (d / 2 - 75) - 30 + 0] as V3)), [0, -1, 0]);
    k.box("head-cover", "Headboard, foam and fabric", "cover", "color", [w, h - ft - rh, pad], [[x0, ft + rh, zb]], [0, 0.6, -0.4], { shape: "soft" });
    k.box("mattress", "Mattress (not supplied)", "bought", "mattress", [mw, 200, ml], [[-mw / 2, deckY, zb + pad]], [0, 2, 0], { shape: "soft", loose: true });
    k.hard("bracket", "Bed corner bracket with M8 bolts", 4, "set", 180); if (store) { k.hard("lift", "Hydraulic bed lift, pair", p.mattress === "king" ? 2 : 1, "set", 3200); k.hard("deckhinge", "Heavy piano hinge", 2, "pcs", 260); }
    k.hard("glides", "Felt floor glide", 6, "pcs", 12); k.hard("screw", "Screw 4 × 40", 60, "pcs", 2);
    k.dims.push({ view: "front", dir: "v", stops: [0, ft, ft + rh, h] }, { view: "front", dir: "h", stops: [x0, w / 2] }, { view: "side", dir: "h", stops: [z0, zb, d / 2] }, { view: "side", dir: "v", stops: [0, deckY, h] });
    return done(k, w, d, h, { details: ["deck", "corner", "glide"], sectionX: w / 4, laminate: true, hours: { carpentry: 16, upholstery: 7, polish: 3 }, facts: { bedHeight: deckY + 200, deckSpan: inner / 2 }, notes: ["10 mm clearance each side of the mattress.", "Mattress shown 200 mm thick for scale."] });
  },
};

// ------------------------------------------------------------------ tables
const table = (id: string, name: string, code: string, words: string[], blurb: string, dw: [number, number, number], dd: [number, number, number], dh: [number, number, number], leg: number): Template => ({
  id, name, code, blurb, words,
  params: [W(...dw), D(...dd), H(...dh), num("top", "Top thickness", 20, 50, 1, id === "dining" ? 30 : 25, ["top thickness", "top"]), pick("topMaterial", "Top", "wood", ["top material", "table top"], [["wood", "Wood top", ["wooden top"]], ["stone", "Stone top", ["marble", "granite", "marble top"]]]),
    num("leg", "Leg size", 40, 110, 5, leg, ["leg size", "leg thickness"]), LEGS, woodDef(id === "dining" ? "sheesham" : "walnut")],
  build(p) {
    const k = new Kit(), w = n(p, "width"), d = n(p, "depth"), h = n(p, "height"), t = n(p, "top"), stone = p.topMaterial === "stone", s = n(p, "leg"), x0 = -w / 2, z0 = -d / 2, inset = 40;
    const sub = stone ? 18 : 0, lh = h - t - sub, ap = id === "dining" ? 90 : 60, at = 22;
    k.box("top", stone ? "Stone top" : "Table top, edge-glued boards", stone ? "stone" : "timber", stone ? "stone" : "wood", [w, t, d], [[x0, h - t, z0]], [0, 1.4, 0], { front: true });
    if (stone) k.box("subtop", "Plywood under stone", "ply18", "inside", [w - 40, 18, d - 40], [[x0 + 20, lh, z0 + 20]], [0, 0.9, 0]);
    const ax = w - 2 * inset - 2 * s, az = d - 2 * inset - 2 * s, off = (s - at) / 2;
    k.legs(p, lh, s, [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => [a * (w / 2 - inset - s / 2), b * (d / 2 - inset - s / 2)] as [number, number]));
    k.box("apron-long", "Long apron", "timber", "wood", [ax, ap, at], [[-ax / 2, lh - ap, z0 + inset + off], [-ax / 2, lh - ap, d / 2 - inset - off - at]], [0, 0.35, 0]);
    k.box("apron-short", "Short apron", "timber", "wood", [at, ap, az], [[x0 + inset + off, lh - ap, -az / 2], [w / 2 - inset - off - at, lh - ap, -az / 2]], [0, 0.35, 0]);
    if (w > 1400) k.box("cross", "Cross rail under top", "timber", "wood", [50, 40, d - 2 * inset - 2 * off - 2 * at], [[-25, lh - 40, z0 + inset + off + at]], [0, 0.6, 0]);
    k.hard("clip", "Table-top clip with screw", 2 * Math.ceil(ax / 400) + 4, "pcs", 14); k.hard("dowel", "Beech dowel 10 × 60", 16, "pcs", 4);
    if (stone) k.hard("silicone", "Stone adhesive cartridge", 2, "pcs", 260);
    k.dims.push({ view: "front", dir: "h", stops: [x0, x0 + inset, x0 + inset + s, w / 2 - inset - s, w / 2 - inset, w / 2] }, { view: "front", dir: "v", stops: [0, lh - ap, lh, h] }, { view: "side", dir: "h", stops: [z0, z0 + inset, d / 2 - inset, d / 2] });
    return done(k, w, d, h, { details: ["tabletop", "leg", "glide"], sectionX: w > 1400 ? w / 4 : 0, hours: { carpentry: id === "dining" ? 18 : 10, upholstery: 0, polish: id === "dining" ? 8 : 4 },
      facts: id === "dining" ? { tableHeight: h, kneeRoom: lh - ap, seatsAt: 2 * Math.floor(ax / 600) + (d >= 800 ? 2 : 0), place: ax / Math.max(1, Math.floor(ax / 600)) } : { coffeeHeight: h }, notes: [stone ? "Bed the stone on the plywood with flexible stone adhesive." : "Clips let the solid top move with the seasons. Do not glue it to the frame."] });
  },
});
const dining = table("dining", "Dining table", "DT", ["dining table", "dining"], "Four legs, solid or stone top", [900, 2400, 1800], [700, 1200, 900], [700, 800, 750], 80);
const coffee = table("coffee", "Coffee table", "CT", ["coffee table", "centre table", "center table"], "Low table, solid or stone top", [600, 1500, 1100], [450, 900, 600], [300, 500, 400], 50);

// ------------------------------------------------------------------ round side table
const side: Template = {
  id: "side", name: "Round side table", code: "ST", blurb: "Turned pedestal or drum with a round top", words: ["side table", "pedestal table", "round table", "accent table", "end table"],
  params: [num("width", "Top diameter", 300, 800, 10, 500, ["diameter", "width", "wide", "top diameter"], { size: true }), H(400, 1100, 600), num("top", "Top thickness", 15, 50, 1, 30, ["top thickness"]),
    pick("base", "Base", "turned", ["base", "pedestal", "column"], [["turned", "Turned bell", ["bell", "turned", "sculpted"]], ["drum", "Drum", ["cylinder", "drum"]], ["cone", "Cone", ["cone", "conical"]]]),
    num("baseWidth", "Base diameter", 180, 600, 10, 300, ["base diameter", "base width"]), pick("topMaterial", "Top", "stone", ["top material"], [["stone", "Stone top", ["marble", "stone"]], ["wood", "Wood top", ["wooden top"]]]), colorDef("Base colour", "wine"), woodDef("walnut")],
  build(p) {
    const k = new Kit(), w = n(p, "width"), h = n(p, "height"), t = n(p, "top"), b = Math.min(n(p, "baseWidth"), w), gl = 10, plate = 6, ch = h - t - plate - gl, R = b / 2, kind = String(p.base), stone = p.topMaterial !== "wood";
    // half-widths and heights as shares of the base, taken from a classic bell pedestal
    const neck = Math.max(26, R * 0.24), ball = Math.max(40, R * 0.5);
    const prof: [number, number][] = kind === "drum" ? [[R, 0], [R, ch]] : kind === "cone" ? [[R, 0], [Math.max(45, R * 0.4), ch]]
      : ([[R, 0], [R * 0.985, 0.12], [R * 0.95, 0.24], [R * 0.84, 0.34], [R * 0.6, 0.415], [neck * 1.15, 0.47], [neck, 0.51], [ball * 0.82, 0.545], [ball * 0.86, 0.565], [neck, 0.6], [neck * 1.1, 0.625], [ball * 0.8, 0.67], [ball * 0.98, 0.73], [ball, 0.77], [ball * 0.95, 0.82], [ball * 0.72, 0.88], [neck, 0.925], [neck, 0.96], [neck * 1.5, 1]] as [number, number][]).map(([r, y]) => [r1(r), r1(y * ch)]);
    k.turned("glide", "Adjustable glide", "bought", "dark", [[14, 0], [14, gl]], [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, c]) => [a * R * 0.6, 0, c * R * 0.6] as V3), [0, -0.8, 0]);
    k.turned("base", kind === "drum" ? "Drum base, 18 mm wall" : kind === "cone" ? "Cone base" : "Turned pedestal", "timber", "color", prof, [[0, gl, 0]], [0, 0, 0], kind === "drum" ? { wall: 18 } : {});
    const pr = kind === "drum" ? R - 25 : Math.min(w / 2 - 60, 110);
    k.turned("plate", "Steel top plate 6 mm", "metal", "metal", [[pr, 0], [pr, plate]], [[0, gl + ch, 0]], [0, 0.45, 0]);
    k.turned("top", stone ? "Round stone top" : "Round wood top", stone ? "stone" : "timber", stone ? "stone" : "wood", [[w / 2, 0], [w / 2, t]], [[0, gl + ch + plate, 0]], [0, 0.9, 0], { front: true });
    k.hard("glides", "Adjustable glide M8 with insert", 4, "pcs", 38); k.hard("bolt", "Centre bolt M10 × 80 with insert", 1, "set", 70); k.hard("topfix", stone ? "Stone adhesive cartridge" : "Countersunk screw 5 × 25", stone ? 1 : 6, "pcs", stone ? 260 : 3);
    k.dims.push({ view: "front", dir: "h", stops: [-w / 2, w / 2] }, { view: "front", dir: "v", stops: [0, gl, gl + ch, h - t, h] });
    return done(k, w, w, h, { details: ["column", "glide"], sectionX: 0, hours: { carpentry: kind === "turned" ? 7 : 5, upholstery: 0, polish: 4 }, facts: { baseShare: b / w, tallRound: h / b }, notes: ["Glue up kiln-dried blocks before turning. Seal the inside faces.", "High-gloss lacquer in three coats, or as approved sample."] });
  },
};

// ------------------------------------------------------------------ mandir
const mandir: Template = {
  id: "mandir", name: "Mandir", code: "MD", blurb: "Cabinet base, turned pillars and dome", words: ["mandir", "temple", "pooja unit", "puja unit", "pooja mandir"],
  params: [W(600, 1200, 900), D(350, 600, 450), H(1400, 2200, 1800), num("baseHeight", "Platform height", 450, 900, 10, 750, ["platform height", "base height"]), count("doors", "Doors", 2, 4, 2, ["door", "doors"]),
    pick("crown", "Top", "dome", ["crown", "top", "dome"], [["dome", "Dome", ["gumbad", "with dome"]], ["steps", "Stepped", ["flat", "without dome", "steps"]]]), colorDef("Door colour", "ivory"), woodDef("teak")],
  build(p) {
    const k = new Kit(), w = n(p, "width"), d = n(p, "depth"), h = n(p, "height"), bh = n(p, "baseHeight"), q = n(p, "doors"), dome = p.crown === "dome", x0 = -w / 2, z0 = -d / 2, pl = 80, st = 20;
    const cd = d - 40 - T - FRONT_CLEAR, zc = z0, cw = w - 40, ch = bh - st - T - pl, zf = zc + cd;
    k.box("plinth", "Plinth, front and back", "ply18", "dark", [cw, pl, T], [[-cw / 2, 0, zc + 20], [-cw / 2, 0, zf - 50]], [0, -1, 0]);
    k.box("plinth-end", "Plinth end", "ply18", "dark", [T, pl, cd - 70 - T], [[-cw / 2, 0, zc + 20 + T], [cw / 2 - T, 0, zc + 20 + T]], [0, -1, 0]);
    const bays = Math.ceil(q / 2), c = carcass(k, -cw / 2, pl, zc, cw, ch, cd, bays), cols = spread(cw, q, GAP);
    k.box("shelf", "Shelf", "ply18", "inside", [c.bay, T, c.di - 20], c.bx.map((x) => [x, r1(c.yi + c.hi / 2), c.zi]), [0, 0, 0.6]); k.hard("pin", "Shelf support pin 5 mm", 4 * bays, "pcs", 4);
    doors(k, -cw / 2, pl, cw, ch, zf + FRONT_CLEAR, cols, cols.map((_, i) => i));
    k.box("subtop", "Platform board", "ply18", "wood", [w, T, d], [[x0, bh - st - T, z0]], [0, 0.5, 0], { front: true });
    k.box("platform", "Marble platform", "stone", "stone", [w, st, d], [[x0, bh - st, z0]], [0, 0.8, 0]);
    const crown = Math.round((h - bh) * (dome ? 0.36 : 0.16)), cy = h - crown, pd = 60, ph = cy - T - bh, pr = pd / 2;
    k.box("shrine-back", "Shrine back panel", "ply18", "wood", [w - 40, ph, T], [[x0 + 20, bh, z0]], [0, 0.9, -1], { front: true });
    const pil: [number, number][] = ([[1, 0], [1, 0.06], [0.72, 0.09], [0.86, 0.14], [0.7, 0.2], [0.62, 0.5], [0.7, 0.8], [0.86, 0.86], [0.72, 0.91], [1, 0.94], [1, 1]] as [number, number][]).map(([a, y]) => [r1(a * pr), r1(y * ph)]);
    k.turned("pillar", "Turned pillar", "timber", "wood", pil, [[x0 + 20 + pr, bh, d / 2 - 20 - pr], [w / 2 - 20 - pr, bh, d / 2 - 20 - pr]], [0.4, 1.1, 0.8]);
    k.box("canopy", "Canopy board", "ply18", "wood", [w, T, d], [[x0, cy - T, z0]], [0, 1.6, 0], { front: true });
    if (dome) {
      const s1 = Math.round(crown * 0.14), s2 = s1, fin = Math.round(crown * 0.2), dh = crown - s1 - s2 - fin, dr = Math.min(w, d) / 2 - 50;
      k.box("tier1", "Lower tier", "timber", "wood", [w - 80, s1, d - 60], [[x0 + 40, cy, z0 + 30]], [0, 1.95, 0]); k.box("tier2", "Upper tier", "timber", "wood", [2 * dr + 30, s2, 2 * dr + 30], [[-dr - 15, cy + s1, -dr - 15]], [0, 2.2, 0]);
      k.turned("dome", "Dome", "timber", "wood", ([[0.86, 0], [0.97, 0.14], [1, 0.3], [0.96, 0.46], [0.84, 0.62], [0.62, 0.78], [0.34, 0.91], [0.12, 1]] as [number, number][]).map(([a, y]) => [r1(a * dr), r1(y * dh)]), [[0, cy + s1 + s2, 0]], [0, 2.55, 0], { wall: 25 });
      k.turned("finial", "Brass kalash", "bought", "metal", ([[0.9, 0], [0.5, 0.15], [1, 0.4], [0.5, 0.62], [0.55, 0.7], [0.05, 1]] as [number, number][]).map(([a, y]) => [r1(a * fin * 0.36), r1(y * fin)]), [[0, h - fin, 0]], [0, 2.9, 0]); k.hard("kalash", `Brass kalash ${fin} mm`, 1, "pcs", 850);
    } else { const s = r1(crown / 3); [0, 1, 2].forEach((i) => k.box(`tier${i + 1}`, `Tier ${i + 1}`, "timber", "wood", [w - 80 - i * 120, s, d - 60 - i * 70], [[x0 + 40 + i * 60, cy + s * i, z0 + 30 + i * 35]], [0, 1.95 + i * 0.25, 0])); }
    k.hard("bell", "Brass bell with hook", 1, "pcs", 380); k.hard("wallfix", "Wall anchor bracket", 2, "pcs", 45); k.hard("silicone", "Stone adhesive cartridge", 1, "pcs", 260);
    k.dims.push({ view: "front", dir: "v", stops: [0, pl, bh - st - T, bh, cy, h] }, { view: "front", dir: "h", stops: [x0, x0 + 20, w / 2 - 20, w / 2] }, { view: "side", dir: "h", stops: [z0, zf, d / 2] });
    return done(k, w, d, h, { details: ["corner", "hinge", "shelf"], sectionX: c.bx[0] + c.bay / 2, laminate: true, hours: { carpentry: 34, upholstery: 0, polish: 12 }, facts: { doorWidth: cols[0].w, shelfSpan: c.bay, platform: bh, shrine: ph, tall: h / d }, notes: ["Keep lamps clear of the canopy and use a metal tray.", "Fix to the wall with both anchor brackets."] });
  },
};

export const TEMPLATES: Template[] = [sofa, bed, wardrobe, tv, mandir, dining, coffee, side, bedside];
export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
/** The product behind a design. A described piece carries its own description, so its settings depend on it. */
export const templateFor = (id: string | null | undefined, p: Params): Template | null => (id === CUSTOM ? freeTemplate(p) : TEMPLATES.find((t) => t.id === id) ?? null);

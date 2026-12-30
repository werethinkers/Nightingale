// The design sheet. Everything is placed once, in paper millimetres, and the screen, the PDF and the CAD file
// are three printings of the same marks. That is why the CAD always matches the sheet.
import { MATS, hexOf, fmt, sizeText, qtyOf, colourName, WOODS, type Design, type DimChain } from "./model";
import { anchors, draw, project, type Drawing, type P2, type ViewName } from "./lines";
import { details } from "./details";
import type { Check } from "./checks";
import type { Boq } from "./boq";
import { overview } from "./overview";
import { both, cutList, foamList, inches, masterSizes, phases, qualityChecks, tolerances, trims } from "./guide";

export type Layer = "OUTLINE" | "CUSHION" | "PIPING" | "PLINTH" | "CUT" | "HATCH" | "DIMENSIONS" | "TEXT" | "CENTER" | "FRAME" | "BALLOONS" | "SWATCH";
export type Mark =
  | { k: "poly"; layer: Layer; pts: P2[]; closed?: boolean; fill?: string }
  | { k: "circle"; layer: Layer; c: P2; r: number; fill?: string }
  | { k: "text"; layer: Layer; at: P2; h: number; s: string; align?: "l" | "c" | "r"; bold?: boolean; color?: string }
  /** A picture of the 3D model. `line` is the same view as drawn lines, for CAD and for when there is no picture. */
  | { k: "image"; layer: "OUTLINE"; at: P2; w: number; h: number; src?: string; line: Mark[] }
  | { k: "hatch"; layer: "HATCH"; rings: P2[][]; angle: number; gap: number }
  /** `value` is real millimetres; a and b are the measured points, `line` is where the dimension line sits. */
  | { k: "dim"; layer: "DIMENSIONS"; dir: "h" | "v"; a: P2; b: P2; line: number; value: number; scale: number; text: P2; vertical: boolean };
export type Sheet = { title: string; w: number; h: number; scale: number; marks: Mark[]; /** Reading pages, not drawings, so they stay out of the CAD file. */ doc?: boolean };
/** Exploded and finished pictures from the 3D view, with the drawing-page box each one covers. */
export type Shot = { src: string; box: { x0: number; x1: number; y0: number; y1: number } };
export type Views = Partial<Record<"front" | "rear" | "side" | "top", Shot>>;
export type Meta = { views?: Views; date: string; checks: Check[]; pieces?: number; shot?: Shot };
export const spreadOf = (d: Design) => Math.max(d.W, d.D, d.H) * 0.3;

/* A3 landscape */
export const PW = 420, PH = 297, M = 10, TB = 20, Y0 = M + TB + 6, TXT = 2.5;
export const tw = (s: string, h: number, bold = false) => s.length * h * (bold ? 0.6 : 0.53);
/** Running text comes out wider than numbers and short labels do. */
const WIDE = 1.12;
export const wrap = (s: string, w: number, h: number) => { const out: string[] = []; let l = ""; for (const q of s.split(" ")) { if (l && tw(`${l} ${q}`, h) * WIDE > w) { out.push(l); l = q; } else l = l ? `${l} ${q}` : q; } if (l) out.push(l); return out; };
export const clip = (s: string, w: number, h: number) => { let q = s; while (q.length > 3 && tw(q, h) * WIDE > w) q = q.slice(0, -1); return q === s ? s : `${q.trimEnd().slice(0, -1)}…`; };

export class Page {
  marks: Mark[] = [];
  line(a: P2, b: P2, layer: Layer = "FRAME") { this.marks.push({ k: "poly", layer, pts: [a, b] }); }
  rect(x: number, y: number, w: number, h: number, layer: Layer = "FRAME", fill?: string) { this.marks.push({ k: "poly", layer, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true, fill }); }
  text(x: number, y: number, s: string, h = TXT, o: { align?: "l" | "c" | "r"; bold?: boolean; color?: string } = {}) { this.marks.push({ k: "text", layer: "TEXT", at: [x, y], h, s, ...o }); }
  /** A run of dimensions. Segments too short for their number lift it clear, on alternating rows. */
  chain(dir: "h" | "v", stops: { p: number; edge: number; mm: number }[], at: number, scale: number, out: 1 | -1) {
    let up = 0;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i], value = Math.abs(b.mm - a.mm), len = b.p - a.p; if (value < 0.05 || (stops.length > 2 && value <= 4)) continue;
      const need = tw(fmt(value), TXT) + 1.5, tight = len < need, end = tight ? (i === 1 ? -1 : i === stops.length - 1 ? 1 : 0) : 0; up = !tight || end || (up === 1 && need - len < 3) ? 0 : (up % 2) + 1;
      const mid = end < 0 ? a.p - need / 2 - 0.6 : end > 0 ? b.p + need / 2 + 0.6 : (a.p + b.p) / 2, q = at + (dir === "h" ? 0.9 : -0.9) + (up ? (out === 1 ? 1 : -1) * (up * 3 + (out === 1 ? 0 : 0.8)) : 0);
      const pa: P2 = dir === "h" ? [a.p, a.edge] : [a.edge, a.p], pb: P2 = dir === "h" ? [b.p, b.edge] : [b.edge, b.p];
      this.marks.push({ k: "dim", layer: "DIMENSIONS", dir, a: pa, b: pb, line: at, value, scale, text: dir === "h" ? [mid, q] : [q, mid], vertical: dir === "v" });
    }
  }
  drawing(g: Drawing, x: number, y: number, s: number, o: { section?: boolean } = {}): (p: P2) => P2 {
    const f = (p: P2): P2 => [x + (p[0] - g.box.x0) / s, y + (p[1] - g.box.y0) / s];
    for (const l of g.lines) this.marks.push(l.circle ? { k: "circle", layer: l.tag ?? "OUTLINE", c: f(l.circle.c), r: l.circle.r / s } : { k: "poly", layer: l.tag ?? "OUTLINE", pts: l.pts.map(f) });
    if (o.section) for (const c of g.cuts) {
      const rings = c.rings.map((r) => r.map(f)), kind = MATS[c.part.mat].kind;
      for (const r of rings) this.marks.push({ k: "poly", layer: "CUT", pts: r, closed: true });
      // frames sit inside their covers, so covers are left open and the frame is hatched
      if (kind !== "cover" && kind !== "bought") this.marks.push({ k: "hatch", layer: "HATCH", rings, angle: kind === "cushion" ? 90 : kind === "sheet" ? 45 : 135, gap: kind === "cushion" ? 3 : kind === "timber" ? 1.6 : 1.1 });
    }
    return f;
  }
  table(x: number, top: number, cols: { h: string; w: number; r?: boolean }[], rows: { c: string[]; bold?: boolean; swatch?: string }[], rh = 5.4, th = 2.3): number {
    const W = cols.reduce((s, c) => s + c.w, 0); let y = top - rh, cx = x;
    this.rect(x, y, W, rh, "FRAME", "#ECE7DD"); for (const c of cols) { this.text(c.r ? cx + c.w - 1.5 : cx + 1.5, y + rh / 2 - th / 2.7, c.h, th, { bold: true, align: c.r ? "r" : "l" }); cx += c.w; }
    for (const r of rows) {
      y -= rh; cx = x;
      cols.forEach((c, i) => { let ix = 1.5; if (!i && r.swatch) { this.rect(cx + 1.2, y + 1, rh - 2, rh - 2, "SWATCH", r.swatch); ix = rh + 0.6; } this.text(c.r ? cx + c.w - 1.5 : cx + ix, y + rh / 2 - th / 2.7, clip(r.c[i] ?? "", c.w - ix - 1, th), th, { bold: r.bold, align: c.r ? "r" : "l" }); cx += c.w; });
      this.line([x, y], [x + W, y], "FRAME");
    }
    cx = x; for (const c of [...cols, { w: 0 }]) { this.line([cx, y], [cx, top], "FRAME"); cx += c.w; }
    return y;
  }
  heading(x: number, y: number, s: string) { this.text(x, y, s, 3.6, { bold: true }); }
}

function frame(p: Page, d: Design, title: string, n: number, of: number, scale: string, meta: Meta) {
  p.rect(M, M, PW - 2 * M, PH - 2 * M); p.line([M, M + TB], [PW - M, M + TB]);
  // the Arqzen mark: an arch with its setting-out line
  const lx = M + 5, ly = M + 4.5, arc = (r: number): P2[] => Array.from({ length: 17 }, (_, i): P2 => [lx + 5.5 - r * Math.cos((i / 16) * Math.PI), ly + 5.5 + r * Math.sin((i / 16) * Math.PI)]);
  p.marks.push({ k: "poly", layer: "SWATCH", closed: true, fill: "#B4492D", pts: [[lx, ly], ...arc(5.5), [lx + 11, ly], [lx + 7.9, ly], ...arc(2.4).reverse(), [lx + 3.1, ly]] }, { k: "circle", layer: "SWATCH", c: [lx + 5.5, ly + 1.35], r: 1.35, fill: "#B4492D" });
  p.text(M + 20, M + 9.6, "Arqzen", 5, { bold: true }); p.text(M + 20, M + 5, "Product design sheet", 2.2);
  const cell = (x: number, w: number, k: string, v: string, h = 3) => { p.line([x, M], [x, M + TB]); p.text(x + 2.5, M + TB - 5, k, 2, { color: "#6F675C" }); p.text(x + 2.5, M + 6, clip(v, w - 4, h), h, { bold: true }); };
  const bad = meta.checks.filter((c) => c.state === "fail").length, tips = meta.checks.filter((c) => c.state === "advice").length;
  cell(68, 78, "Product", d.name, 3.6); cell(146, 74, "Drawing", title); cell(220, 50, "Overall W × D × H, mm", `${fmt(d.W)} × ${fmt(d.D)} × ${fmt(d.H)}`); cell(270, 26, "Scale at A3", scale, scale.length > 8 ? 2.5 : 3); cell(296, 40, "Checks", bad ? `${bad} to fix` : `${meta.checks.length - tips} passed${tips ? `, ${tips} ${tips === 1 ? "note" : "notes"}` : ""}`); cell(336, 32, "Date", meta.date); cell(368, 42, "Drawing no.", `${d.code}-${fmt(d.W)}-${n}/${of}`);
}

export const SCALES = [1, 2, 2.5, 4, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];

/** Overall and running dimensions around a placed view. */
export function dimension(p: Page, d: Design, view: DimChain["view"], x: number, y: number, s: number, w: number, h: number, o: { left?: boolean; below?: boolean; above?: boolean }) {
  const flip = view === "side", U = (v: number) => (view === "top" ? [x + (v + d.W / 2) / s] : flip ? [x + (d.D / 2 - v) / s] : [x + (v + d.W / 2) / s])[0], V = (v: number) => (view === "top" ? y + (d.D / 2 - v) / s : y + v / s);
  const chains = d.dims.filter((q) => q.view === view), hs = o.below ? chains.filter((q) => q.dir === "h" && q.stops.length > 2) : [], vs = o.left ? chains.filter((q) => q.dir === "v" && q.stops.length > 2) : [];
  let off = o.below ? 12 : 9;
  for (const q of hs) { const st = q.stops.map((v) => ({ p: U(v), edge: y, mm: v })).sort((a, b) => a.p - b.p); p.chain("h", st, y - off, s, -1); off += 9; }
  if (o.below) p.chain("h", [{ p: x, edge: y, mm: 0 }, { p: x + w / s, edge: y, mm: w }], y - off, s, -1);
  if (o.above) p.chain("h", [{ p: x, edge: y + h / s, mm: 0 }, { p: x + w / s, edge: y + h / s, mm: w }], y + h / s + 7, s, 1);
  let l = 9;
  for (const q of vs) { p.chain("v", q.stops.map((v) => ({ p: V(v), edge: x, mm: v })).sort((a, b) => a.p - b.p), x - l, s, -1); l += 9; }
  if (o.left) p.chain("v", [{ p: y, edge: x, mm: 0 }, { p: y + h / s, edge: x, mm: h }], x - l, s, -1);
}

function views(d: Design): { page: Page; scale: number } {
  const p = new Page(), body = d.parts.filter((q) => !q.loose), L = 30, gap = 32, B = 29;
  const s = SCALES.find((k) => d.W / k + (2 * d.D) / k + L + 2 * gap + 8 <= PW - 2 * M && (d.H + d.D) / k + B + 37 <= PH - M - Y0) ?? 50;
  const proud = Math.max(0, ...body.filter((q) => q.outside).flatMap((q) => q.at.map((a) => a[2] + q.size[2] / 2 - d.D / 2)));
  const x = M + L, y = Y0 + B, g = (v: ViewName) => draw(d, v), put = (v: ViewName, px: number, py: number, u0: number, v0: number, o = {}) => { const q = g(v); p.drawing(q, px + (q.box.x0 - u0) / s, py + (q.box.y0 - v0) / s, s, o); };
  put("front", x, y, -d.W / 2, 0); dimension(p, d, "front", x, y, s, d.W, d.H, { left: true, below: true }); p.text(x, y + d.H / s + 8, "Front view", 3, { bold: true });
  const x2 = x + d.W / s + gap; put("side", x2, y, -d.D / 2, 0); dimension(p, d, "side", x2, y, s, d.D, d.H, { left: d.dims.some((q) => q.view === "side" && q.dir === "v"), below: true }); p.text(x2, y + d.H / s + 8, "Right side view", 3, { bold: true });
  const x3 = x2 + d.D / s + gap; put("section", x3, y, -d.D / 2, 0, { section: true }); p.text(x3, y + d.H / s + 8, "Section A-A", 3, { bold: true }); p.chain("h", [{ p: x3, edge: y, mm: 0 }, { p: x3 + d.D / s, edge: y, mm: d.D }], y - 12, s, -1);
  const y2 = y + d.H / s + 18 + proud / s; put("top", x, y2, -d.W / 2, -d.D / 2); dimension(p, d, "top", x, y2, s, d.W, d.D, { left: true, above: true }); p.text(x + d.W / s + 4, y2 + d.D / s - 2, "Top view", 3, { bold: true });
  // where the section is taken
  const cx = x + (d.sectionX + d.W / 2) / s; for (const [a, b] of [[y - 5, y - 1], [y + d.H / s + 1, y + d.H / s + 5]]) p.line([cx, a], [cx, b], "CENTER");
  for (const yy of [y - 5, y + d.H / s + 5]) { p.line([cx, yy], [cx - 5, yy], "CUT"); p.line([cx - 5, yy], [cx - 3.4, yy + 0.8], "CUT"); p.line([cx - 5, yy], [cx - 3.4, yy - 0.8], "CUT"); p.text(cx + 1.2, yy - 1, "A", 3, { bold: true }); }
  // picture of the finished piece in the free corner
  const iso = g("iso"), w = iso.box.x1 - iso.box.x0, h = iso.box.y1 - iso.box.y0, right = PW - M - 8, above = y + d.H / s + 22, past = x3 + d.D / s + 12;
  // use whichever free space shows it larger: above the side views, or beside them
  const [ix, iy] = ([[x + d.W / s + 26, above], [past, Y0 + 8]] as P2[]).sort((a, b) => { const k = (q: P2) => (right - q[0] < 25 ? 1e9 : Math.max(w / (right - q[0]), h / (PH - M - 8 - q[1]))); return k(a) - k(b); })[0], iw = right - ix, ih = PH - M - 8 - iy, si = Math.max(w / iw, h / ih);
  p.drawing(iso, ix + (iw - w / si) / 2, iy + (ih - h / si) / 2, si); p.text(ix + iw / 2, iy + (ih - h / si) / 2 - 5, "Finished piece, not to scale", 2.2, { align: "c", color: "#6F675C" });
  return { page: p, scale: s };
}

function exploded(d: Design): Page {
  const p = new Page(), k = spreadOf(d), body = d.parts.filter((q) => !q.loose), rows = body.length;
  const g = draw(d, "iso", { explode: k }), tx = 236, bx = M + 16, bw = tx - 18 - bx, by = Y0 + 6, bh = PH - M - 14 - by, w = g.box.x1 - g.box.x0, h = g.box.y1 - g.box.y0, s = Math.max(w / bw, h / bh);
  const f = p.drawing(g, bx + (bw - w / s) / 2, by + (bh - h / s) / 2, s), an = anchors(d, k), pts = body.map((q) => ({ no: q.no, a: f(an.get(q.no) ?? project("iso", q.at[0])) }));
  // balloons down both sides, in the order of the parts they point to, so leaders don't cross
  const sorted = [...pts].sort((a, b) => a.a[0] - b.a[0]), half = Math.ceil(sorted.length / 2);
  [sorted.slice(0, half), sorted.slice(half)].forEach((side, i) => {
    side.sort((a, b) => a.a[1] - b.a[1]); const x = i ? tx - 8 : M + 8, gap = Math.min(16, bh / Math.max(1, side.length)); let y = Math.max(by, Math.min(by + bh - gap * side.length, side.reduce((q, b) => q + b.a[1], 0) / side.length - (gap * side.length) / 2)) + gap / 2;
    for (const b of side) { const e = x + (i ? -3.4 : 3.4); p.line([e, y], b.a, "BALLOONS"); p.marks.push({ k: "circle", layer: "BALLOONS", c: b.a, r: 0.5, fill: "#1F1C18" }, { k: "circle", layer: "BALLOONS", c: [x, y], r: 3.4 }); p.text(x, y - 0.95, String(b.no), 2.6, { align: "c", bold: true }); y += gap; }
  });
  p.heading(M + 5, PH - M - 7, "Exploded view"); p.heading(tx, PH - M - 7, "Parts list, finished sizes in mm");
  p.table(tx, PH - M - 10, [{ h: "No.", w: 9, r: true }, { h: "Part", w: 65 }, { h: "Qty", w: 10, r: true }, { h: "Length × width × thickness", w: 44 }, { h: "Material", w: 42 }],
    body.map((q) => ({ c: [String(q.no), q.name, String(qtyOf(q)), sizeText(q), q.id.startsWith("scatter") ? "Feather and fibre" : MATS[q.mat].name] })), Math.min(6, (PH - M - 14 - Y0) / (rows + 1)));
  return p;
}

function build(d: Design, meta: Meta): Page {
  const p = new Page(), ds = details(d), cw = 118, ch = 118, x0 = M + 4, top = PH - M - 4;
  ds.slice(0, 4).forEach((q, i) => {
    const cx = x0 + (i % 2) * cw, cy = top - ch * (Math.floor(i / 2) + 1), [bx, by, bw, bh] = q.box, s = [0.5, 1, 2, 2.5, 4, 5, 7.5, 10].find((k) => bw / k <= 46 && bh / k <= 66) ?? 15;
    const ox = cx + 20 - bx / s, oy = cy + 20 + (70 - bh / s) / 2 - by / s, f = (a: P2): P2 => [ox + a[0] / s, oy + a[1] / s];
    p.rect(cx, cy, cw - 3, ch - 3); p.text(cx + 3, cy + ch - 9, `${String.fromCharCode(65 + i)}. ${q.title}`, 3, { bold: true }); p.text(cx + cw - 6, cy + ch - 9, s < 1 ? `Scale ${1 / s}:1` : `Scale 1:${s}`, 2.2, { align: "r", color: "#6F675C" });
    const labels = q.shapes.filter((e) => e.t === "label").sort((a, b) => b.at[1] - a.at[1]), lx = cx + 76; let ly = Infinity;
    const placed = labels.map((l) => { const at = f(l.at), lines = wrap(l.text, cw - 90, 2.3); ly = Math.min(at[1], ly - 2.5); const y = ly; ly -= lines.length * 3.2; return { at, lines, y }; }), low = Math.min(0, ...[ly - (cy + 5)].map((v) => v)); const shift = low < 0 ? -low : 0;
    for (const e of q.shapes) {
      if (e.t === "poly") { const pts = e.pts.map(f); p.marks.push({ k: "poly", layer: e.fill === "none" ? "OUTLINE" : "CUT", pts, closed: true }); if (e.fill !== "none") p.marks.push({ k: "hatch", layer: "HATCH", rings: [pts], angle: { ply: 45, wood: 135, stone: 60, foam: 90, metal: 45 }[e.fill], gap: { ply: 1.2, wood: 1.8, stone: 2.4, foam: 2.6, metal: 0.6 }[e.fill] }); }
      else if (e.t === "center") p.line(f(e.a), f(e.b), "CENTER");
      else if (e.t === "circle") p.marks.push({ k: "circle", layer: "OUTLINE", c: f(e.c), r: e.r / s });
      else if (e.t === "dim") { // dimension lines keep a readable distance on paper whatever the scale
        const away = e.at >= e.from ? 1 : -1, edge = e.dir === "h" ? f([0, e.from])[1] : f([e.from, 0])[0], q2 = (v: number) => (e.dir === "h" ? f([v, 0])[0] : f([0, v])[1]);
        p.chain(e.dir, [{ p: q2(e.a), edge, mm: e.a }, { p: q2(e.b), edge, mm: e.b }], edge + away * 7, s, away as 1 | -1);
      }
    }
    for (const l of placed) { const y = l.y + shift; p.line(l.at, [lx - 1.2, y + 0.8], "BALLOONS"); p.marks.push({ k: "circle", layer: "BALLOONS", c: l.at, r: 0.45, fill: "#1F1C18" }); l.lines.forEach((t, j) => p.text(lx, y - j * 3.2, t, 2.3)); }
  });
  const x = x0 + 2 * cw + 3, W = PW - M - 4 - x; let y = top - 5;
  p.heading(x, y, "Materials and finishes"); y -= 3;
  const used = [...new Set(d.parts.filter((q) => !q.loose).map((q) => (["cover", "cushion"].includes(q.mat) ? "color" : q.role === "color" && MATS[q.mat].kind === "sheet" ? "front" : q.role)))], wood = WOODS.find((w) => w.v === d.params.wood)?.label, col = colourName(d.params.color);
  const mat: Record<string, [string, string]> = { color: d.template === "side" ? [`${col} lacquer`, "Pedestal, high gloss"] : [`${col} fabric`, "All padded surfaces"], front: [`${col} laminate, 1 mm`, "Fronts and outer sides"], wood: [d.parts.some((q) => q.role === "wood" && MATS[q.mat].kind === "sheet") ? `${wood} and ${wood} veneer, clear matt` : `${wood}, clear matt polish`, "Exposed wood"], stone: ["Polished stone", "Top surface, eased edges"], metal: ["Brushed brass finish", "Handles and visible metal"], inside: ["Light wood liner, 0.8 mm", "Inside faces"], dark: ["Matt black", "Plinth and hidden faces"] };
  if (d.template === "custom") { const rows = new Map<string, { c: string[]; swatch: string }>(); for (const q of d.parts) if (q.look) { const have = rows.get(q.look.id); if (have) { if (have.c[1].length < 26) have.c[1] += `, ${q.name.toLowerCase()}`; } else rows.set(q.look.id, { c: [`${q.look.name}, ${q.look.shine}`, q.name], swatch: q.look.colour }); } y = p.table(x, y, [{ h: "Finish", w: W * 0.5 }, { h: "Where", w: W * 0.5 }], [...rows.values()]) - 9; }
  else y = p.table(x, y, [{ h: "Finish", w: W * 0.56 }, { h: "Where", w: W * 0.44 }], used.filter((r) => mat[r] && (r !== "inside" || d.laminate) && (r !== "metal" || d.parts.some((q) => q.role === "metal" && !q.id.includes("runner")))).map((r) => ({ c: mat[r], swatch: hexOf(d, r === "front" ? "color" : (r as "wood")) }))) - 9;
  p.heading(x, y, "Hardware for one piece"); y -= 3;
  y = p.table(x, y, [{ h: "Item", w: W - 34 }, { h: "Qty", w: 16, r: true }, { h: "Unit", w: 18 }], d.hardware.map((h) => ({ c: [h.name, String(h.qty), h.unit] })), Math.min(5.4, 90 / (d.hardware.length + 1))) - 9;
  p.heading(x, y, "Workshop notes"); y -= 5.5;
  [`Sizes are finished sizes in millimetres. ${tolerances(d)}`, ...d.notes, "Confirm material samples and site sizes before cutting."].forEach((t, i) => wrap(`${i + 1}. ${t}`, W, 2.4).forEach((l) => { p.text(x, y, l, 2.4); y -= 3.7; }));
  y -= 4; p.heading(x, y, "Checks on this drawing"); y -= 5.5;
  for (const c of meta.checks.slice(0, Math.max(0, Math.floor((y - Y0) / 3.8)))) { p.text(x, y, clip(`${c.state === "ok" ? "Passed" : c.state === "advice" ? "Note" : "To fix"}: ${c.label}. ${c.detail}`, W, 2.3), 2.3, { color: c.state === "fail" ? "#A3261B" : undefined }); y -= 3.8; }
  return p;
}

/** Four studio pictures at one scale. Without a 3D view they fall back to drawn lines, which is also what CAD gets. */
function studio(d: Design, meta: Meta): Page {
  const p = new Page(), names = { front: "Front", rear: "Rear", side: "Right side", top: "Top" } as const, cw = (PW - 2 * M) / 2, ch = (PH - M - (M + TB)) / 2, list = (["front", "rear", "side", "top"] as const).map((v) => { const g = draw(d, v), b = meta.views?.[v]?.box ?? g.box; return { v, g, b, w: b.x1 - b.x0, h: b.y1 - b.y0 }; }), s = Math.max(...list.map((q) => Math.max(q.w / (cw - 30), q.h / (ch - 34))));
  p.line([M + cw, M + TB], [M + cw, PH - M]); p.line([M, M + TB + ch], [PW - M, M + TB + ch]);
  list.forEach(({ v, g, b, w, h }, i) => {
    const x = M + (i % 2) * cw, y = M + TB + (i < 2 ? ch : 0), ox = x + (cw - w / s) / 2, oy = y + 13 + (ch - 28 - h / s) / 2, q = new Page(); q.drawing(g, ox + (g.box.x0 - b.x0) / s, oy + (g.box.y0 - b.y0) / s, s);
    p.marks.push({ k: "image", layer: "OUTLINE", at: [ox, oy], w: w / s, h: h / s, src: meta.views?.[v]?.src, line: q.marks }); p.text(x + 5, y + ch - 8, names[v], 3.6, { bold: true });
    p.text(x + 5, y + 5, v === "side" ? `${both(d.D)} deep, ${both(d.H)} high` : v === "top" ? `${both(d.W)} wide, ${both(d.D)} deep` : `${both(d.W)} wide, ${both(d.H)} high`, 2.5, { color: "#6F675C" });
  });
  return p;
}
/** Cut lists and written steps for the workshop floor. */
function guidePages(d: Design): { title: string; page: Page }[] {
  const out: { title: string; page: Page }[] = [], top = PH - M - 9, cut = cutList(d), foam = foamList(d), trim = trims(d), n1 = (v: number) => fmt(v), lists = (title: string, cols: { h: string; w: number; r?: boolean }[], rows: string[][], foot: string[] = []) => {
    const per = 38; for (let i = 0; i < rows.length; i += per) { const p = new Page(); p.heading(M + 5, top, title); let y = p.table(M + 5, top - 3, cols, rows.slice(i, i + per).map((c) => ({ c })), 5.6, 2.2) - 6; if (i + per >= rows.length) for (const t of foot) { p.text(M + 5, y, t, 2.4); y -= 4.4; } out.push({ title, page: p }); }
  };
  lists("Carpenter cut list", [{ h: "Part", w: 13 }, { h: "Component", w: 78 }, { h: "Material", w: 52 }, { h: "Length", w: 19, r: true }, { h: "Width", w: 18, r: true }, { h: "Thick", w: 15, r: true }, { h: "Qty", w: 12, r: true }, { h: "Shaping and joinery", w: 183 }], cut.map((c) => [c.id, c.name, c.material, n1(c.l), n1(c.w), n1(c.t), String(c.qty), c.how]), ["Finished sizes in mm. Curved parts show the blank they are cut from. Part numbers match the exploded view."]);
  if (foam.length) lists("Foam and upholstery cut sheet", [{ h: "Part", w: 13 }, { h: "Component", w: 58 }, { h: "Fill", w: 56 }, { h: "Length", w: 17, r: true }, { h: "Width", w: 17, r: true }, { h: "Thick", w: 14, r: true }, { h: "Qty", w: 11, r: true }, { h: "Wrap", w: 86 }, { h: "Closing", w: 78 }, { h: "Feel", w: 40 }], foam.map((c) => [c.id, c.name, c.fill, n1(c.l), n1(c.w), n1(c.t), String(c.qty), c.wrap, c.closure, c.feel]), ["Finished sizes in mm. Cut foam 5 mm over so covers stay full. Covers fixed to the frame show the overall size they wrap.", ...trim.map((t) => `${t.name}: ${fmt(t.metres)} m. ${t.note}`)]);
  // sizes, steps and checks run down two columns, on as many pages as they need
  let p = new Page(), col = 0, y = top; const W = (PW - 2 * M - 22) / 2, X = () => M + 6 + col * (W + 10), next = () => { if (col) { out.push({ title: "Making guide", page: p }); p = new Page(); col = 0; } else col = 1; y = top; }, room = (h: number) => { if (y - h < Y0) next(); };
  const sizes = masterSizes(d); p.heading(X(), y, "Master sizes"); y = p.table(X(), y - 3, [{ h: "Size", w: W - 60 }, { h: "mm", w: 30, r: true }, { h: "inches", w: 30, r: true }], sizes.map((q) => ({ c: [q.name, fmt(Math.round(q.mm * 10) / 10), inches(q.mm)] })), 5.4, 2.4) - 5; p.text(X(), y, tolerances(d), 2.4); y -= 10;
  const block = (title: string, lines: string[], mark: (i: number) => string) => { const body = lines.map((t) => wrap(t, W - 8, 2.6)); room(8 + (body[0]?.length ?? 0) * 4 + (body[1]?.length ?? 0) * 4); p.heading(X(), y, title); y -= 6; body.forEach((l, i) => { room(l.length * 4); p.text(X(), y, mark(i), 2.6); l.forEach((t) => { p.text(X() + 6, y, t, 2.6); y -= 4; }); y -= 0.8; }); y -= 5; };
  phases(d).forEach((q, i) => block(`${i + 1}. ${q.title}`, q.steps, (k) => `${k + 1}.`)); block("Checks before dispatch", qualityChecks(d), () => "☐"); out.push({ title: "Making guide", page: p });
  return out;
}

const inr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
function boqPages(b: Boq): Page[] {
  const cols = [{ h: "Code", w: 17 }, { h: "Item", w: 74 }, { h: "Specification", w: 91 }, { h: "Unit", w: 20 }, { h: "Needed for 1", w: 32, r: true }, { h: `Buy for ${b.pieces}`, w: 34, r: true }, { h: "Rate", w: 34, r: true }, { h: "Amount", w: 40, r: true }], x = M + 29, per = 40;
  const rows: { c: string[]; bold?: boolean }[] = [];
  for (const g of [...new Set(b.rows.map((r) => r.group))]) { const own = b.rows.filter((q) => q.group === g); rows.push({ c: ["", g], bold: true }); for (const r of own) rows.push({ c: [r.code, r.item, r.spec, r.unit, fmt2(r.perPiece), fmt2(r.buy), inr(r.rate), inr(r.amount)] }); rows.push({ c: ["", "Subtotal", "", "", "", "", "", inr(own.reduce((s, r) => s + r.amount, 0))] }); }
  rows.push({ c: ["", "Materials and labour", "", "", "", "", "", inr(b.cost)], bold: true }, { c: ["", `Contingency ${b.contingency}%`, "", "", "", "", "", inr(b.contingencyAmount)] }, { c: ["", `Workshop margin ${b.margin}%`, "", "", "", "", "", inr(b.marginAmount)] }, { c: ["", "GST 18%", "", "", "", "", "", inr(b.gst)] }, { c: ["", `Total for ${b.pieces} ${b.pieces === 1 ? "piece" : "pieces"}`, "", "", "", "", "", inr(b.total)], bold: true }, ...(b.pieces > 1 ? [{ c: ["", "Price for each piece", "", "", "", "", "", inr(b.total / b.pieces)], bold: true }] : []));
  const out: Page[] = [];
  for (let i = 0; i < rows.length; i += per) { const p = new Page(); p.heading(x, PH - M - 9, `Bill of quantities, ${b.pieces} ${b.pieces === 1 ? "piece" : "pieces"}, ${b.city} rates`); p.table(x, PH - M - 12, cols, rows.slice(i, i + per), 5.4, 2.4); p.text(x, Y0, "Estimate at indicative rates. Get supplier quotes before ordering.", 2.4, { color: "#6F675C" }); out.push(p); }
  return out;
}
export const fmt2 = (n: number) => String(Math.round(n * 100) / 100);

export function sheets(d: Design, meta: Meta, boq?: Boq): Sheet[] {
  const v = views(d), list: { title: string; page: Page; scale: string; doc?: boolean }[] = [{ title: "Design sheet", page: overview(d, meta), scale: "As shown" }, { title: "Views and section", page: v.page, scale: `1:${v.scale}` }, { title: "3D views", page: studio(d, meta), scale: "Not to scale" }, { title: "Exploded view and parts", page: exploded(d), scale: "Not to scale" }, { title: "Details and materials", page: build(d, meta), scale: "As shown" }, ...guidePages(d).map((q) => ({ ...q, scale: "Not to scale", doc: true })), ...(boq ? boqPages(boq).map((page) => ({ title: "Bill of quantities", page, scale: "Not to scale", doc: true })) : [])];
  return list.map((q, i) => { frame(q.page, d, q.title, i + 1, list.length, q.scale, meta); return { title: q.title, w: PW, h: PH, scale: v.scale, marks: q.page.marks, doc: q.doc }; });
}

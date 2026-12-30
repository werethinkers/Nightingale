// The one-page design sheet: exploded picture, four views, construction details, material board, parts schedule and
// title block. Sizes come from the same parts as every other page.
import type { Finish } from "./spec";
import { colourHex, colourName, fmt, hexOf, qtyOf, MATS, WOODS, type Design, type Part } from "./model";
import { anchors, draw, project, type P2, type ViewName } from "./lines";
import { details } from "./details";
import { inches, tolerances } from "./guide";
import { CLOTH } from "./boq";
import { clip, dimension, Page, PH, PW, SCALES, spreadOf, wrap as fold, type Mark, type Meta } from "./sheets";

/** Small lettering runs wider than the page estimate, so allow for it. */
const wrap = (s: string, w: number, h: number) => fold(s, w, h * 1.3);
const GREY = "#6F675C";
/** Parts that a workshop would call by one name, like "Seat cushion 1" and "Seat cushion 2". */
export function groups(d: Design): { no: number; name: string; parts: Part[]; qty: number }[] {
  const out = new Map<string, Part[]>(); for (const p of d.parts.filter((q) => !q.loose)) { const k = p.wires ? "Piping cord" : p.name.replace(/ \d+$/, ""); out.set(k, [...(out.get(k) ?? []), p]); }
  return [...out].map(([name, parts], i) => ({ no: i + 1, name, parts, qty: parts[0].wires ? 1 : parts.reduce((s, p) => s + qtyOf(p), 0) }));
}
const finish = (d: Design, p: Part) => { if (p.look) return p.look.name; const wood = WOODS.find((w) => w.v === d.params.wood)?.label ?? "Wood"; if (p.wires) return colourName(d.params.accent); if (p.role === "print") return d.params.print === "brush" ? "Printed fabric" : colourName(d.params.color); if (p.role === "color") return colourName(d.params.color); if (p.role === "wood" && (d.template !== "sofa" || ["legs", "centre-foot"].includes(p.id))) return `${wood} polish`; return "None"; };

const LOOK: Record<Finish["look"], Swatch["look"]> = { plain: "plain", wood: "wood", weave: "fabric", boucle: "fabric", velvet: "fabric", linen: "fabric", leather: "plain", crocodile: "scales", shagreen: "dots", stripes: "stripes", veins: "veins", speckle: "dots", cane: "web", brushed: "brushed", print: "print", glass: "plain" };
type Swatch = { hex2?: string; hex: string; look: "fabric" | "print" | "wood" | "foam" | "fill" | "web" | "cord" | "plain" | "stripes" | "veins" | "scales" | "dots" | "brushed"; name: string; note: string };
function board(d: Design): Swatch[] {
  const has = (f: (p: Part) => boolean) => d.parts.some((p) => !p.loose && f(p)), cloth = CLOTH[String(d.params.cloth)]?.[0] ?? "fabric", wood = WOODS.find((w) => w.v === d.params.wood)?.label ?? "Wood", out: Swatch[] = [];
  if (d.template === "custom") { const seen = new Map<string, Part[]>(); for (const p of d.parts) if (p.look) seen.set(p.look.id, [...(seen.get(p.look.id) ?? []), p]); return [...seen.values()].sort((a, b) => Number(!!a[0].inner) - Number(!!b[0].inner)).slice(0, 8).map((ps) => { const f = ps[0].look!; return { hex: f.colour, hex2: f.colour2, look: LOOK[f.look], name: f.name, note: `${MATS[ps[0].mat].name}, ${f.shine}` }; }); }
  if (has((p) => p.mat === "cover")) out.push({ hex: hexOf(d, "color"), look: "fabric", name: "Main upholstery", note: `${colourName(d.params.color)} ${cloth}` });
  else if (has((p) => p.role === "color")) out.push({ hex: hexOf(d, "color"), look: "plain", name: "Shown faces", note: `${colourName(d.params.color)} ${d.laminate ? "laminate" : "lacquer"}` });
  if (has((p) => p.role === "print") && d.params.print === "brush") out.push({ hex: hexOf(d, "color"), look: "print", name: "Loose cushions", note: "Brush-stroke print" });
  if (has((p) => p.role === "frame" || (d.template === "sofa" && p.mat === "timber" && p.id !== "legs"))) out.push({ hex: "#C9A272", look: "wood", name: "Hidden frame", note: "Seasoned hardwood" });
  if (has((p) => MATS[p.mat].kind === "sheet")) out.push({ hex: "#D9BF97", look: "wood", name: "Boards", note: "BWR plywood" });
  if (has((p) => p.id.startsWith("seat-cushion"))) out.push({ hex: "#BFE0CB", look: "foam", name: "Seat foam", note: "40 kg/m³, soft top" });
  if (has((p) => p.role === "print" || p.id === "back-cushion")) out.push({ hex: "#EDEBE6", look: "fill", name: "Cushion fill", note: has((p) => p.role === "print") ? "Feather and fibre" : "Foam 28 kg/m³" });
  if (has((p) => p.role === "wood" && (d.template !== "sofa" || p.id === "legs"))) out.push({ hex: hexOf(d, "wood"), look: "wood", name: d.template === "sofa" ? "Legs and base" : "Shown wood", note: `${wood}, matt polish` });
  if (has((p) => p.role === "stone")) out.push({ hex: hexOf(d, "stone"), look: "plain", name: "Top", note: "Polished stone" });
  if (has((p) => p.role === "metal")) out.push({ hex: hexOf(d, "metal"), look: "plain", name: "Metal", note: "Handles and fittings" });
  if (has((p) => p.role === "web")) out.push({ hex: "#34322F", look: "web", name: "Suspension", note: "Elastic webbing 70 mm" });
  if (has((p) => !!p.wires)) out.push({ hex: colourHex(d.params.accent), look: "cord", name: "Piping cord", note: colourName(d.params.accent) });
  return out.slice(0, 8);
}
/** Brush strokes, the same on every printing. */
export const STROKES: [number, number, number, number][] = [[0.18, 0.24, 0.36, -0.6], [0.62, 0.16, 0.42, 0.5], [0.4, 0.52, 0.5, -0.45], [0.8, 0.55, 0.34, -0.9], [0.16, 0.74, 0.3, 0.7], [0.6, 0.84, 0.44, -0.3]];
function swatch(p: Page, s: Swatch, x: number, y: number, w: number, accent: string) {
  const sw = (pts: P2[], fill: string) => p.marks.push({ k: "poly", layer: "SWATCH", pts, closed: true, fill }), R = (a: number, b: number, c: number, e: number, fill: string) => sw([[x + a * w, y + b * w], [x + c * w, y + b * w], [x + c * w, y + e * w], [x + a * w, y + e * w]], fill);
  if (s.look === "cord" || s.look === "web") R(0, 0, 1, 1, "#F6F3EC"); else R(0, 0, 1, 1, s.hex);
  const two = s.hex2 ?? s.hex, shape = (pts: P2[], fill: string) => sw(pts.map(([a, b]): P2 => [x + a * w, y + b * w]), fill);
  if (s.look === "stripes") for (let i = 0; i < 4; i++) shape([[0.02 + i * 0.26, 0], [0.14 + i * 0.26, 0], [Math.min(1, 0.2 + i * 0.26), 1], [0.06 + i * 0.26, 1]], two);
  if (s.look === "veins") for (const [a, b, c, e] of [[0, 0.2, 1, 0.55], [0.1, 1, 0.7, 0], [0.4, 0.42, 1, 0.9]]) p.line([x + a * w, y + b * w], [x + c * w, y + e * w], "HATCH");
  if (s.look === "scales") for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) { const a = i * 0.25 + (j % 2) * 0.04 + 0.02, b2 = j * 0.2 + 0.02; shape([[a, b2], [Math.min(1, a + 0.2), b2 + 0.01], [Math.min(1, a + 0.19), b2 + 0.16], [a + 0.01, b2 + 0.155]], two); }
  if (s.look === "dots") for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) p.marks.push({ k: "circle", layer: "SWATCH", c: [x + ((i + 0.5 + (j % 2) * 0.3) / 6.4) * w, y + ((j + 0.5) / 6) * w], r: 0.42, fill: two });
  if (s.look === "brushed") p.marks.push({ k: "hatch", layer: "HATCH", rings: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w]]], angle: 0, gap: 0.8 });
  if (s.look === "cord") R(0.42, 0.12, 0.58, 0.88, s.hex);
  if (s.look === "web") for (let i = 0; i < 4; i++) { R(0, 0.06 + i * 0.25, 1, 0.2 + i * 0.25, s.hex); R(0.06 + i * 0.25, 0, 0.2 + i * 0.25, 1, "#4A4743"); }
  if (s.look === "print") for (const [cx, cy, l, a] of STROKES) { const c = Math.cos(a), q = Math.sin(a), f = (u: number, v: number): P2 => [x + w * Math.max(0, Math.min(1, cx + (u * c - v * q) * l * 0.5)), y + w * Math.max(0, Math.min(1, cy + (u * q + v * c) * l * 0.5))]; sw([f(-1, -0.12), f(-0.2, -0.26), f(0.9, -0.1), f(1, 0.12), f(0.1, 0.24), f(-0.9, 0.16)], accent); }
  if (s.look === "wood") for (let i = 1; i < 7; i++) p.line([x + 0.3, y + (i / 7) * w + (i % 2) * 0.4], [x + w - 0.3, y + (i / 7) * w], "HATCH");
  if (s.look === "fabric") p.marks.push({ k: "hatch", layer: "HATCH", rings: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w]]], angle: 45, gap: 1.3 });
  p.rect(x, y, w, w);
}

export function overview(d: Design, meta: Meta): Page {
  const X1 = PW - 6, Y1 = PH - 10, p = new Page(), list = groups(d), box = (x: number, y: number, w: number, h: number, t: string) => { p.rect(x, y, w, h); if (t) p.text(x + 3, y + h - 5.4, t, 2.7, { bold: true }); };
  // bands: views on top, details in the middle, schedules at the bottom, above the shared title block
  const low = 36, sched = 62, mid = 50, yS = low, yD = yS + sched + 2, yT = yD + mid + 2, hT = Y1 - yT, xV = 176;

  // ---- exploded picture with named leaders
  box(10, yT, xV - 12, hT, "Exploded view");
  { const k = spreadOf(d), g = draw(d, "iso", { explode: k }), b = meta.shot?.box ?? g.box, lx = 48, bw = xV - 6 - lx, bh = hT - 14, s = Math.max((b.x1 - b.x0) / bw, (b.y1 - b.y0) / bh), ox = lx + (bw - (b.x1 - b.x0) / s) / 2, oy = yT + 4 + (bh - (b.y1 - b.y0) / s) / 2, f = (q: P2): P2 => [ox + (q[0] - b.x0) / s, oy + (q[1] - b.y0) / s];
    const q = new Page(); q.drawing(g, f([g.box.x0, 0])[0], f([0, g.box.y0])[1], s); p.marks.push({ k: "image", layer: "OUTLINE", at: [ox, oy], w: (b.x1 - b.x0) / s, h: (b.y1 - b.y0) / s, src: meta.shot?.src, line: q.marks });
    const an = anchors(d, k), spot = (r: Part): P2 => f(an.get(r.no) ?? project("iso", r.at[0])), rows = list.map((r) => ({ r, a: r.parts.map(spot).sort((u, v) => u[0] - v[0])[0] })).sort((u, v) => v.a[1] - u.a[1]), gap = Math.min(9.5, (hT - 20) / rows.length), small = gap < 5; let y = yT + hT - 12;
    for (const { r, a } of rows) { const t = wrap(`${r.no}. ${r.name}`, 33, 1.9).slice(0, small ? 1 : 2); y = Math.min(y, Math.max(a[1], yT + 5.5 + gap * (rows.length - rows.findIndex((e) => e.r === r) - 1))); t.forEach((l, i) => p.text(12.5, y - i * 2.7, clip(l, 34, 1.9), 1.9)); p.marks.push({ k: "poly", layer: "BALLOONS", pts: [[46, y + 0.6], [49, y + 0.6]] }, { k: "poly", layer: "BALLOONS", pts: [[49, y + 0.6], a] }, { k: "circle", layer: "BALLOONS", c: a, r: 0.45, fill: "#1F1C18" }); y -= gap; }
  }

  // ---- the four views at one scale
  box(xV, yT, X1 - xV - 4, hT, "");
  { const over = Math.max(0, ...d.parts.filter((q) => q.outside && !q.wires).flatMap((q) => q.at.map((a) => a[1] + q.size[1] / 2 - d.H))), w = X1 - 4 - xV, x = xV + 25, y = yT + 18, fe = d.dims.some((q) => q.view === "front" && q.dir === "h") ? 7 : 0, se = d.dims.some((q) => q.view === "side" && q.dir === "h") ? 7 : 0;
    // two ways to set out: section under the side view, or beside it for tall pieces. Use whichever draws larger
    const rise = (k: number, beside: boolean) => (beside ? d.D / k + 24 + Math.max(fe, se) : Math.max(d.D / k + 24 + fe, (d.H + over) / k + 26 + se)), fits = (beside: boolean) => SCALES.find((k) => (d.W + (beside ? 2 : 1) * d.D) / k + (beside ? 94 : 66) <= w && 18 + rise(k, beside) + (d.H + over) / k + 10 <= hT) ?? 100, beside = fits(true) < fits(false), s = Math.min(fits(true), fits(false));
    const spare = Math.max(0, w - (d.W + (beside ? 2 : 1) * d.D) / s - (beside ? 94 : 66)), x2 = x + d.W / s + 28 + Math.min(14, spare / 2), x3 = beside ? x2 + d.D / s + 28 + Math.min(14, spare / 2) : x2;
    const put = (v: ViewName, px: number, py: number, u0: number, v0: number, o = {}) => { const q = draw(d, v); p.drawing(q, px + (q.box.x0 - u0) / s, py + (q.box.y0 - v0) / s, s, o); }, y2 = y + rise(s, beside), ys = beside ? y2 : y;
    const head = (hx: number, hy: number, t: string) => p.text(hx, hy, t, 2.5, { bold: true });
    // plan below, elevations above it, as in the workshop sheet
    put("top", x, y, -d.W / 2, -d.D / 2); dimension(p, d, "top", x, y, s, d.W, d.D, { left: true }); head(x, y + d.D / s + 3, "Top plan");
    put("front", x, y2, -d.W / 2, 0); dimension(p, d, "front", x, y2, s, d.W, d.H, { left: true, below: true }); head(x, y2 + (d.H + over) / s + 5, "Front elevation");
    put("side", x2, y2, -d.D / 2, 0); dimension(p, d, "side", x2, y2, s, d.D, d.H, { below: true }); head(x2, y2 + (d.H + over) / s + 5, "Side elevation");
    put("section", x3, ys, -d.D / 2, 0, { section: true }); dimension(p, { ...d, dims: [] }, "side", x3, ys, s, d.D, d.H, { below: true, left: true }); head(x3, ys + (d.H + over) / s + 5, "Section A-A");
    const cx = x + (d.sectionX + d.W / 2) / s; for (const [a, b] of [[y2 - 2.5, y2 - 0.5], [y2 + d.H / s + 0.6, y2 + d.H / s + 2.6]]) p.line([cx, a], [cx, b], "CENTER"); p.text(cx + 0.8, y2 + d.H / s + 1, "A", 2.2, { bold: true }); p.text(cx + 0.8, y2 - 2.8, "A", 2.2, { bold: true });
    p.text(X1 - 7, yT + 2.5, `Views 1:${s}, sizes in mm`, 1.9, { align: "r", color: GREY });
  }

  // ---- details in a row
  { const ds = details(d).slice(0, 6), w = (X1 - 14) / ds.length;
    ds.forEach((q, i) => {
      const x = 10 + i * w, [bx, by, bw, bh] = q.box, s = [1, 2, 2.5, 4, 5, 7.5, 10, 12.5, 15, 20].find((k) => bw / k <= w * 0.42 && bh / k <= mid - 22) ?? 25, ox = x + 9 - bx / s, oy = yD + 9 + (mid - 22 - bh / s) / 2 - by / s, f = (a: P2): P2 => [ox + a[0] / s, oy + a[1] / s];
      p.rect(x, yD, w - 2, mid); p.text(x + 2.5, yD + mid - 4.6, `${String.fromCharCode(65 + i)}. ${q.title}`, 2.3, { bold: true }); p.text(x + 2.5, yD + 2, `1:${s}`, 1.7, { color: GREY });
      for (const e of q.shapes) if (e.t === "poly") { const pts = e.pts.map(f), hatch = { ply: [45, 0.9], wood: [135, 1.2], stone: [60, 1.6], foam: [90, 1.8], metal: [45, 0.5], none: [0, 0] }[e.fill]; p.marks.push({ k: "poly", layer: e.fill === "none" ? "OUTLINE" : "CUT", pts, closed: true }); if (hatch[1]) p.marks.push({ k: "hatch", layer: "HATCH", rings: [pts], angle: hatch[0], gap: hatch[1] }); } else if (e.t === "circle") p.marks.push({ k: "circle", layer: "OUTLINE", c: f(e.c), r: e.r / s });
      const main = q.shapes.find((e) => e.t === "dim" && e.dir === "h"); if (main?.t === "dim") { const at = f([0, main.from])[1], away = main.at >= main.from ? 1 : -1; p.chain("h", [{ p: f([main.a, 0])[0], edge: at, mm: main.a }, { p: f([main.b, 0])[0], edge: at, mm: main.b }], at + away * 4, s, away as 1 | -1); }
      const labs = q.shapes.flatMap((e) => (e.t === "label" ? [e] : [])).sort((a, b) => b.at[1] - a.at[1]), lx = x + 13 + w * 0.42, text = labs.map((l) => wrap(l.text, x + w - 3 - lx, 1.8)), total = text.reduce((n, t) => n + t.length * 2.5 + 1.6, 0); let y = yD + mid - 11, slack = Math.max(0, (mid - 14 - total) / Math.max(1, labs.length));
      if (slack > 4) slack = 4; labs.forEach((l, j) => { const a = f(l.at); p.line(a, [lx - 0.8, y + 0.6], "BALLOONS"); p.marks.push({ k: "circle", layer: "BALLOONS", c: a, r: 0.35, fill: "#1F1C18" }); text[j].forEach((t) => { p.text(lx, y, t, 1.8); y -= 2.5; }); y -= 1.6 + slack; });
    });
  }

  // ---- material board
  const sws = board(d), xP = 176, wM = xP - 12; box(10, yS, wM, sched, "Materials and finishes");
  { const cols = Math.min(4, Math.max(3, Math.ceil(sws.length / 2))), cw = (wM - 6) / cols, sz = 14.5; sws.forEach((s, i) => { const x = 14 + (i % cols) * cw, y = yS + sched - 10 - sz - Math.floor(i / cols) * 26.5; swatch(p, s, x, y, sz, colourHex(d.params.accent)); p.text(x + sz + 1.8, y + sz - 2.4, `M0${i + 1}`, 2.1, { bold: true }); wrap(s.name, cw - sz - 3, 1.9).slice(0, 2).forEach((l, j) => p.text(x + sz + 1.8, y + sz - 5.6 - j * 2.6, l, 1.9)); wrap(s.note, cw - 3, 1.8).slice(0, 2).forEach((l, j) => p.text(x, y - 2.9 - j * 2.5, l, 1.8, { color: GREY })); }); }
  // ---- parts schedule
  const wP = 148; box(xP, yS, wP, sched, "Parts schedule");
  p.table(xP + 2, yS + sched - 8, [{ h: "No.", w: 8, r: true }, { h: "Component", w: 53 }, { h: "Material", w: 38 }, { h: "Finish", w: 33 }, { h: "Qty", w: 12, r: true }], list.map((r) => ({ c: [String(r.no), r.name, r.parts[0].mat === "bought" ? "Bought in" : r.parts[0].mat === "cover" ? "Foam, wadding, fabric" : r.parts[0].id.startsWith("scatter") ? "Feather and fibre" : MATS[r.parts[0].mat].name, finish(d, r.parts[0]), r.parts[0].wires ? "1 set" : String(r.qty)] })), Math.min(4.1, (sched - 11) / (list.length + 1)), Math.min(1.9, ((sched - 11) / (list.length + 1)) * 0.52));
  // ---- specification
  const xN = xP + wP + 2, wN = X1 - 4 - xN; box(xN, yS, wN, sched, "Specification");
  { let y = yS + sched - 11; const f = d.facts, notes = [`Finished size ${fmt(d.W)} × ${fmt(d.D)} × ${fmt(d.H)} mm (${inches(d.W)} × ${inches(d.D)} × ${inches(d.H)} in).`, tolerances(d), f.seatHeight ? `Seat height ${Math.round(f.seatHeight)} mm${f.seatDepth ? `, clear seat depth ${Math.round(f.seatDepth)} mm` : ""}.` : "", ...d.notes, "Confirm material samples before making."].filter(Boolean); for (const t of notes) { const l = wrap(t, wN - 9, 1.9); if (y - l.length * 2.7 < yS + 1) break; p.text(xN + 3, y, "•", 1.9); l.forEach((q) => { p.text(xN + 5.5, y, q, 1.9); y -= 2.7; }); y -= 0.9; } }
  return p;
}
export type { Mark };

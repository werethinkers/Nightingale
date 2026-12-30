// Construction details, drawn from the same thicknesses and settings as the parts.
import { cutSize, type Design, type DetailId } from "./model";
import type { P2 } from "./lines";

type Fill = "ply" | "wood" | "stone" | "foam" | "metal" | "none";
export type Shape = { t: "poly"; pts: P2[]; fill: Fill } | { t: "circle"; c: P2; r: number } | { t: "center"; a: P2; b: P2 } | { t: "label"; at: P2; text: string; side: "l" | "r" } | { t: "dim"; dir: "h" | "v"; a: number; b: number; at: number; from: number };
export type Detail = { id: DetailId; title: string; shapes: Shape[]; box: [number, number, number, number] };

const rect = (x: number, y: number, w: number, h: number, fill: Fill): Shape => ({ t: "poly", pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill });
const lab = (x: number, y: number, text: string, side: "l" | "r" = "r"): Shape => ({ t: "label", at: [x, y], text, side });
/** Dimension from a to b. `at` is where the dimension line sits, `from` where the measured edge is. */
const dim = (dir: "h" | "v", a: number, b: number, at: number, from: number): Shape => ({ t: "dim", dir, a, b, at, from });
const line = (a: P2, b: P2): Shape => ({ t: "center", a, b });
const size = (d: Design, id: string) => d.parts.find((p) => p.id === id)?.size;

export function details(d: Design): Detail[] {
  if (d.drawn) return d.drawn;
  const n = (k: string) => Number(d.params[k]), stone = d.params.topMaterial === "stone";
  const all: Record<DetailId, () => Omit<Detail, "id">> = {
    corner: () => ({ title: d.template === "bed" ? "Panel corner joint" : "Cabinet corner joint", box: [0, 0, 120, 96], shapes: [
      rect(0, 0, 18, 96, "ply"), rect(18, 78, 102, 18, "ply"), rect(-2, 85, 50, 4, "metal"), line([-10, 87], [58, 87]), rect(2, 0, 0.01, 96, "none"),
      dim("h", 0, 18, -10, 0), dim("v", 78, 96, 132, 120), lab(40, 87, "Confirmat 7 × 50, glued joint"), lab(70, 80, "18 mm panel between sides"), lab(9, 40, "Side runs full height")] }),
    shelf: () => ({ title: "Adjustable shelf", box: [0, 0, 120, 128], shapes: [
      rect(0, 0, 18, 128, "ply"), rect(19, 66, 101, 18, "ply"), ...[29.5, 61.5, 93.5].map((y): Shape => rect(7, y, 11, 5, "none")), rect(7, 61, 20, 5, "metal"),
      dim("v", 32, 64, -10, 0), dim("v", 66, 84, 132, 120), dim("h", 0, 18, -10, 0), lab(26, 63, "5 mm steel pin"), lab(60, 76, "18 mm shelf, front edge banded"), lab(9, 96, "Holes at 32 mm pitch")] }),
    hinge: () => ({ title: "Door hinge, plan", box: [0, 0, 130, 88], shapes: [
      rect(0, 0, 18, 66, "ply"), rect(0, 68, 130, 18, "ply"), rect(22, 68, 35, 12.5, "metal"), rect(18, 26, 8, 40, "metal"), rect(26, 56, 18, 10, "metal"), line([39.5, 60], [39.5, 92]),
      dim("h", 22, 57, 98, 86), dim("v", 68, 86, 142, 130), dim("h", 0, 18, -10, 0), lab(50, 74, "Cup 35 mm, 12.5 mm deep"), lab(22, 34, "Soft-close hinge plate"), lab(9, 12, "Side panel")] }),
    drawer: () => { const s = size(d, "drawer-side"), bh = Math.min(110, s?.[1] ?? 100); return { title: "Drawer and runner, front section", box: [0, 0, 130, bh + 36], shapes: [
      rect(0, 0, 18, bh + 36, "ply"), rect(18, 18, 13, 45, "metal"), rect(31, 16, 12, bh, "ply"), rect(31, 10, 99, 6, "ply"),
      dim("h", 18, 31, -10, 0), dim("h", 31, 43, bh + 46, bh + 16), dim("v", 10, 16, 142, 130), lab(26, 50, "Side runner, 13 mm each side"), lab(37, bh, `Drawer side 12 mm, ${Math.round(s?.[1] ?? 0)} mm high`), lab(100, 13, "6 mm base, screwed and glued")] }; },
    leg: () => { const lh = n("legHeight"); if (d.params.legs === "plinth") return { title: "Plinth fixing", box: [0, 0, 130, lh + 60], shapes: [
      rect(0, 4, 85, lh - 4, "wood"), rect(0, lh, 130, 18, "ply"), rect(85 / 2 - 3, lh - 58, 6, 76, "metal"), rect(10, 0, 40, 4, "foam"), line([85 / 2, lh - 70], [85 / 2, lh + 40]),
      dim("h", 0, 85, -12, 0), dim("v", 0, lh, -14, 0), lab(110, lh + 9, "18 mm platform board"), lab(85 / 2, lh - 20, "6 × 80 screw, plugged and glued"), lab(70, lh * 0.35, "Solid wood blocks, shaped"), lab(40, 2, "Felt floor glide")] }; const s = size(d, "legs")?.[0] ?? 45; return { title: "Leg fixing", box: [-50, 0, 100, 150], shapes: [
      rect(-50, 110, 100, d.template === "sofa" ? 38 : 18, d.template === "sofa" ? "wood" : "ply"), rect(-s / 2, 0, s, 104, "wood"), rect(-s / 2 + 3, 104, s - 6, 6, "metal"), rect(-4, 70, 8, 52, "metal"), line([0, 60], [0, 156]),
      dim("h", -s / 2, s / 2, -10, 0), lab(s / 2 - 5, 107, "Steel plate, four screws"), lab(3, 84, "M8 hanger bolt"), lab(s / 2, 30, `Leg ${s} mm square at top`)] }; },
    seat: () => { const ct = n("cushion"), rh = Math.max(60, d.facts.baseFrame), soft = d.params.shape !== "boxy"; return { title: "Seat build-up", box: [0, 0, 240, rh + 15 + ct], shapes: [
      ...(soft ? [rect(0, 0, 240, 18, "ply"), rect(0, 18, 38, rh - 36, "wood"), rect(0, rh - 18, 90, 18, "ply"), rect(-15, 0, 15, rh + 15, "foam"), rect(-15, rh, 255, 4, "metal")] : [rect(0, 0, 38, rh, "wood"), rect(-15, 0, 15, rh + 15, "foam"), rect(-15, rh, 255, 15, "foam"), rect(38, rh - 14, 202, 4, "metal")]), rect(0, rh + 15, 240, ct - 25, "foam"), rect(0, rh - 10 + ct, 240, 25, "foam"),
      dim("v", 0, rh, -30, -15), dim("v", rh + 15, rh + 15 + ct, 254, 240), dim("h", 0, 38, -14, 0), lab(120, rh + ct + 4, "Soft top layer 25 mm, 28 kg/m³"), lab(120, rh + ct / 2, `Seat foam ${ct - 25} mm, 40 kg/m³`), lab(120, rh + (soft ? 2 : -12), soft ? "Elastic webbing 70 mm" : "Zigzag springs, 110 mm apart"), lab(19, rh / 2, soft ? "Hardwood rail 38 mm between formers" : "Hardwood rail 38 mm"), ...(soft ? [lab(180, 9, "Platform board 18 mm")] : [])] as Shape[] }; },
    arm: () => { const w = n("armWidth"); if (d.params.shape !== "boxy") { const r = Math.min(46, w * 0.36), arc = (cx: number, from: number): P2[] => Array.from({ length: 9 }, (_, i): P2 => { const q = ((from + (i * 90) / 8) * Math.PI) / 180; return [cx + r * Math.cos(q), 170 - r + r * Math.sin(q)]; }); return { title: "Arm profile", box: [0, 0, w, 170], shapes: [
      { t: "poly", pts: [[0, 0], [w, 0], ...arc(w - r, 0), ...arc(r, 90)], fill: "foam" }, rect(20, 0, 6, 144, "ply"), rect(w - 26, 0, 6, 144, "ply"), rect(w / 2 - Math.min(45, w - 54) / 2, 0, Math.min(45, w - 54), 136, "wood"),
      dim("h", 0, w, -14, 0), dim("h", 0, 20, 184, 170), lab(w - 8, 150, "20 mm foam under fabric"), lab(w - 23, 90, "6 mm flexible plywood"), lab(w / 2, 50, "Hardwood upright"), lab(r * 0.3, 170 - r * 0.3, d.params.piping === "yes" ? "Piping on this edge" : "Soft rounded edge")] as Shape[] }; } return { title: "Arm section", box: [0, 0, w, 170], shapes: [
      rect(0, 0, 15, 155, "foam"), rect(w - 15, 0, 15, 155, "foam"), rect(0, 155, w, 15, "foam"), rect(15, 0, 12, 155, "ply"), rect(w - 27, 0, 12, 155, "ply"), rect(27, 105, w - 54, 50, "wood"),
      dim("h", 0, w, -14, 0), dim("h", 0, 15, 184, 170), lab(w - 8, 162, "15 mm foam under fabric"), lab(w - 21, 60, "12 mm plywood both sides"), lab(w / 2, 125, "50 mm hardwood rail")] }; },
    backjoint: () => { const soft = d.params.shape !== "boxy", th = soft ? Math.min(45, n("armWidth") - 54) : 38; return { title: "Back upright to seat frame", box: [0, 0, 170, 190], shapes: [
      rect(0, 0, th, 190, "wood"), rect(th, soft ? 18 : 0, 170 - th, soft ? 64 : 100, "wood"), ...(soft ? [rect(th, 0, 170 - th, 18, "ply"), rect(th, 82, 90, 18, "ply")] : []), rect(-6, 30, th + 64, 5, "metal"), rect(-6, 64, th + 64, 5, "metal"), line([-14, 32.5], [th + 70, 32.5]), line([-14, 66.5], [th + 70, 66.5]),
      dim("h", 0, th, -14, 0), dim("v", 0, 100, 184, 170), lab(th / 2, 150, "Hardwood upright"), lab(th + 90, 50, "Hardwood seat rail"), lab(th + 50, 66, "Two 5 × 70 screws and glue"), ...(soft ? [lab(th + 40, 91, "Top former 18 mm")] : [])] as Shape[] }; },
    seam: () => ({ title: d.params.piping === "yes" ? "Seam and piping" : "Seam", box: [0, 0, 70, 70], shapes: [
      rect(0, 0, 58, 56, "foam"), rect(-2, 0, 2, 56, "ply"), rect(0, 56, 58, 2, "ply"), ...(d.params.piping === "yes" ? [{ t: "circle", c: [-1, 59], r: 4.5 }, { t: "circle", c: [-1, 59], r: 3 }] as Shape[] : []), rect(6, 47, 1, 9, "metal"),
      dim("h", 0, 6.5, -9, 0), lab(-1, 59, d.params.piping === "yes" ? "6 mm cord in 9 mm fabric cover" : "Plain seam, 12 mm turned in"), lab(35, 57, "Fabric"), lab(6.5, 50, "Top stitch 6 mm from edge"), lab(30, 25, "Foam edge with wrap")] }),
    fill: () => { const loose = d.parts.find((q) => q.id === "scatter-0"), t = loose ? cutSize(loose)[2] : 150, h = loose ? cutSize(loose)[1] : 260, arc = (k: number): P2[] => Array.from({ length: 21 }, (_, i): P2 => { const y = Math.cos((i / 20) * Math.PI); return [t / 2 + (t / 2) * k * Math.pow(1 - y * y, 0.42), h / 2 + (h / 2) * k * y]; }), ring = (k: number): P2[] => { const a = arc(k); return [...a, ...a.slice(1, -1).reverse().map(([x, y]): P2 => [t - x, y])]; }; return { title: loose ? "Loose cushion fill" : "Back cushion fill", box: [0, 0, t, h], shapes: [
      { t: "poly", pts: ring(1), fill: "none" }, { t: "poly", pts: ring(0.93), fill: "foam" }, dim("h", 0, t, -14, 0), dim("v", 0, h, -14, 0), lab(t * 0.98, h / 2, "Fabric cover with zip"), lab(t * 0.8, h * 0.72, "Polyfill wrap"), lab(t / 2, h * 0.35, loose ? "Feather and fibre in cotton ticking" : "Back foam 28 kg/m³")] }; },
    tabletop: () => { const t = n("top"), s = n("leg"), sub = stone ? 18 : 0, ap = size(d, "apron-long")?.[1] ?? 90, o = (s - 22) / 2; return { title: "Top, apron and leg", box: [0, 0, 40 + s + 90, ap + sub + t + 30], shapes: [
      rect(0, ap + 30 + sub, 130 + s, t, stone ? "stone" : "wood"), ...(stone ? [rect(20, ap + 30, 110 + s, 18, "ply")] : []), rect(40, 0, s, ap + 30, "none"), rect(40 + o, 30, 22, ap, "wood"), ...(stone ? [] : [rect(62 + o, ap + 6, 28, 4, "metal"), rect(84 + o, ap + 6, 4, 34, "metal")]),
      dim("h", 0, 40, -12, 0), dim("h", 40, 40 + s, -12, 0), dim("v", ap + 30 + sub, ap + 30 + sub + t, 144 + s, 130 + s), dim("v", 30, ap + 30, -14, 40 + o), lab(95 + s, ap + 30 + sub + t / 2, stone ? "Stone, eased edge" : "Edge-glued boards"), lab(stone ? 100 + s : 82 + o, stone ? ap + 39 : ap + 8, stone ? "18 mm plywood under stone" : "Clip lets the top move"), lab(51 + o, 60, "Apron 22 mm, two 10 mm dowels")] }; },
    column: () => { const t = n("top"), r = Math.min(110, n("width") / 2 - 60); return { title: "Top to pedestal", box: [-r - 20, 0, 2 * r + 40, 96 + t], shapes: [
      rect(-r - 20, 96, 2 * r + 40, t, stone || d.params.topMaterial === "stone" ? "stone" : "wood"), rect(-r, 90, 2 * r, 6, "metal"), rect(-40, 0, 80, 90, "wood"), rect(-5, 16, 10, 74, "metal"), line([0, -6], [0, 104 + t]),
      dim("v", 90, 96, -r - 32, -r), dim("v", 96, 96 + t, r + 34, r + 20), dim("h", -r, r, 110 + t, 96), lab(r - 6, 93, "6 mm steel plate"), lab(4, 40, "M10 × 80 centre bolt"), lab(30, 14, "Turned pedestal")] }; },
    glide: () => ({ title: "Floor glide", box: [-45, 0, 90, 70], shapes: d.template === "side"
      ? [rect(-45, 10, 90, 60, "wood"), rect(-14, 0, 28, 10, "metal"), rect(-4, 10, 8, 38, "metal"), line([0, -5], [0, 60]), dim("v", 0, 10, 57, 45), dim("h", -14, 14, -10, 0), lab(3, 36, "M8 threaded insert"), lab(12, 5, "Adjustable glide")]
      : [rect(-22, 4, 44, 66, "wood"), rect(-19, 0, 38, 4, "foam"), rect(-1.5, 2, 3, 24, "metal"), line([0, -5], [0, 40]), dim("v", 0, 4, 57, 22), lab(1, 18, "Screw 3 × 25"), lab(16, 2, "Felt glide 4 mm")] }),
    deck: () => { const rh = n("railHeight"), h = Math.min(rh, 200), dy = h - 50; return { title: "Side panel and mattress deck", box: [0, 0, 190, h + 40], shapes: [
      rect(0, 0, 18, h, "ply"), rect(18, dy - 58, 25, 40, "wood"), rect(18, dy - 18, 172, 18, "ply"), rect(28, dy, 162, 90, "foam"),
      dim("v", dy, h, -14, 0), dim("h", 18, 43, -12, dy - 58), dim("h", 18, 28, h + 54, dy + 90), lab(120, dy + 45, "Mattress"), lab(120, dy - 9, "18 mm deck, hinged in two halves"), lab(32, dy - 38, "Batten 25 × 40, screwed at 200 mm"), lab(9, 20, "Side panel 18 mm")] }; },
    track: () => ({ title: "Sliding doors, section", box: [0, 0, 100, 130], shapes: [
      rect(0, 70, 80, 60, "none"), rect(12, 12, 18, 68, "ply"), rect(44, 12, 18, 68, "ply"), rect(0, -8, 80, 20, "metal"), rect(17, 80, 8, 22, "metal"), rect(49, 80, 8, 22, "metal"),
      dim("h", 12, 30, -20, 12), dim("h", 30, 44, -20, 12), dim("h", 44, 62, -20, 12), dim("h", 0, 80, 142, 130), lab(53, 92, "Top-hung rollers"), lab(58, 44, "18 mm doors, overlap 50 mm"), lab(74, 2, "Bottom guide track")] }),
  };
  return d.details.map((id) => ({ id, ...all[id]() }));
}

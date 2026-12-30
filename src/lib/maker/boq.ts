// Bill of quantities from the parts themselves. Boards are really laid out on sheets, so ten pieces
// are not simply ten times one piece: offcuts from one are used in the next.
import { RATE_CARDS } from "../library";
import { meshArea } from "./mesh";
import { faceArea } from "./free";
import { MATS, SHEET, WOODS, WOOD_RATE, colourName, cutSize, qtyOf, volume, type Design, type MatId, type Part } from "./model";

/** The order a workshop buys and works in, with the letters its item codes start with. */
export const GROUPS = { "Wood and frame": "WF", "Stone, metal and glass": "SM", Suspension: "SU", "Foam and fill": "FM", "Fabric and trim": "FT", "Base, polish and finishes": "BP", "Adhesives and hardware": "AH", "Workshop labour": "WL" } as const;
export type Group = keyof typeof GROUPS;
type Kind = "Boards" | "Timber, stone and metal" | "Upholstery" | "Finishes" | "Hardware" | "Labour";
const groupOf = (k: Kind, id: string): Group =>
  k === "Labour" ? "Workshop labour" : /^web/.test(id) ? "Suspension" : /^(foam|wadding|fill$)/.test(id) ? "Foam and fill" : /^(piping|zip)/.test(id) || k === "Upholstery" ? "Fabric and trim" : /^(legfix|glides|plinthfix)/.test(id) ? "Base, polish and finishes"
    : /^(glue|adhesive)/.test(id) || k === "Hardware" ? "Adhesives and hardware" : k === "Finishes" ? "Base, polish and finishes" : id === "cast" || (k !== "Boards" && !id.startsWith("timber")) ? "Stone, metal and glass" : "Wood and frame";
export type Row = { id: string; code: string; group: Group; item: string; spec: string; unit: string; perPiece: number; buy: number; rate: number; amount: number };
export type Placed = { no: number; x: number; y: number; w: number; h: number };
export type Layout = { mat: MatId; sheets: Placed[][]; used: number };
export type Boq = { pieces: number; city: string; margin: number; rows: Row[]; layouts: Layout[]; cost: number; contingency: number; contingencyAmount: number; marginAmount: number; gst: number; total: number };
/** What each fabric is called, and its price against plain weave. */
export const CLOTH: Record<string, [string, number]> = { weave: ["fabric", 1], boucle: ["bouclé fabric", 1.7], velvet: ["velvet", 1.4], linen: ["linen", 1.3], leather: ["leather", 4.2] };
/** Set aside for waste, breakage and price changes. */
export const CONTINGENCY = 8;
const KERF = 4, TRIM = 5;

/** Cuts by splitting what is left of each board, trying several orders and turns, and keeps the plan with the fewest boards. */
export function nest(parts: Part[], pieces: number): Placed[][] {
  if (pieces > 20) { const ten = nest(parts, 10), rest = pieces % 10 ? nest(parts, pieces % 10) : []; return [...Array.from({ length: Math.floor(pieces / 10) }, () => ten).flat(), ...rest]; } // a repeat order cuts the best batch of ten again
  let best = rows(parts, pieces); const W = SHEET[0] - 2 * TRIM + KERF, H = SHEET[1] - 2 * TRIM + KERF;
  const kinds = parts.map((p) => { const [l, w] = cutSize(p); return { no: p.no, w: l + KERF, h: w + KERF, n: qtyOf(p) * pieces, turn: !p.front }; }), total = kinds.reduce((q, k) => q + k.n, 0), floor = Math.ceil(kinds.reduce((q, k) => q + k.w * k.h * k.n, 0) / (W * H));
  if (total > 3000 || kinds.some((k) => !((k.w <= W && k.h <= H) || (k.turn && k.h <= W && k.w <= H)))) return best;
  let seed = 11; const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647, tries = Math.max(2, Math.min(60, Math.floor(6000 / total)));
  for (let t = 0; t < tries && best.length > floor; t++) {
    const list = kinds.flatMap((k) => Array.from({ length: k.n }, () => k)).sort(t % 3 === 0 ? (x, y) => y.w * y.h - x.w * x.h : t % 3 === 1 ? (x, y) => y.w - x.w || y.h - x.h : (x, y) => y.h - x.h || y.w - x.w);
    const out: Placed[][] = [], free: { s: number; x: number; y: number; w: number; h: number }[] = []; let over = false;
    for (const k of list) {
      let pick = -1, turned = false, score = Infinity;
      const look = (i: number) => { const f = free[i]; for (const u of k.turn ? [false, true] : [false]) { const w = u ? k.h : k.w, h = u ? k.w : k.h; if (w > f.w || h > f.h) continue; const v = f.s * 1e6 + Math.min(f.w - w, f.h - h) * (t < 3 ? 1 : 0.2 + r() * 1.6); if (v < score) { score = v; pick = i; turned = u; } } };
      for (let i = 0; i < free.length; i++) look(i);
      if (pick < 0) { if (out.length + 1 >= best.length) { over = true; break; } free.push({ s: out.length, x: 0, y: 0, w: W, h: H }); out.push([]); look(free.length - 1); }
      const f = free.splice(pick, 1)[0], w = turned ? k.h : k.w, h = turned ? k.w : k.h; out[f.s].push({ no: k.no, x: TRIM + f.x, y: TRIM + f.y, w: w - KERF, h: h - KERF });
      const wide = t < 3 ? f.w - w > f.h - h : r() < 0.5, right = { s: f.s, x: f.x + w, y: f.y, w: f.w - w, h: wide ? f.h : h }, up = { s: f.s, x: f.x, y: f.y + h, w: wide ? w : f.w, h: f.h - h };
      for (const q of [right, up]) if (q.w > 40 && q.h > 40) free.push(q);
    }
    if (!over && out.length < best.length) best = out;
  }
  return best;
}
function rows(parts: Part[], pieces: number): Placed[][] {
  const SW = SHEET[0] - 2 * TRIM, SH = SHEET[1] - 2 * TRIM;
  const items = parts.flatMap((p) => { const [l, w] = cutSize(p); return [{ no: p.no, w: l, h: w, n: qtyOf(p) * pieces }]; }).sort((a, b) => b.h - a.h || b.w - a.w);
  type Shelf = { y: number; h: number; x: number; s: number }; const out: Placed[][] = [], shelves: Shelf[] = [], free: number[] = [];
  for (const it of items) {
    let from = 0;
    for (let i = 0; i < it.n; i++) {
      let w = it.w, h = it.h, k = -1;
      for (let j = from; j < shelves.length; j++) if (h <= shelves[j].h && w <= SW - shelves[j].x) { k = j; break; }
      if (k < 0) { // turn it to fill the end of a row, when it isn't a shown face
        const p = parts.find((q) => q.no === it.no)!; if (!p.front) for (let j = 0; j < shelves.length; j++) if (it.w <= shelves[j].h && it.h <= SW - shelves[j].x) { k = j; w = it.h; h = it.w; break; }
      } else from = k;
      if (k < 0) {
        if (w > SW && h <= SW && w <= SH) [w, h] = [h, w];
        let s = free.findIndex((y) => h <= SH - y); if (s < 0) { s = out.length; out.push([]); free.push(0); }
        shelves.push({ y: free[s], h, x: 0, s }); free[s] += h + KERF; k = shelves.length - 1;
      }
      const q = shelves[k]; out[q.s].push({ no: it.no, x: TRIM + q.x, y: TRIM + q.y, w, h }); q.x += w + KERF;
    }
  }
  return out;
}

const up = (n: number, step: number) => Math.ceil(n / step - 1e-9) * step;
export function boq(d: Design, pieces: number, o: { city?: string; margin?: number; rates?: Record<string, number> } = {}): Boq {
  const card = RATE_CARDS.find((c) => c.city === o.city) ?? RATE_CARDS[0], f = card.materialFactor, margin = o.margin ?? 20, rows: Row[] = [], layouts: Layout[] = [], parts = d.parts.filter((p) => !p.loose), q = Math.max(1, Math.round(pieces));
  const add = (kind: Kind, id: string, item: string, spec: string, unit: string, perPiece: number, buy: number, rate: number) => { if (buy <= 0) return; const r = o.rates?.[id] ?? Math.round(rate); rows.push({ id, code: "", group: groupOf(kind, id), item, spec, unit, perPiece, buy, rate: r, amount: Math.round(buy * r) }); };
  const wood = WOODS.find((w) => w.v === d.params.wood), col = colourName(d.params.color), area = (p: Part) => { const [l, w] = cutSize(p); return (l * w * qtyOf(p)) / 1e6; }, sum = (ps: Part[], g: (p: Part) => number) => ps.reduce((s, p) => s + g(p), 0);

  const board = parts.filter((p) => MATS[p.mat].kind === "sheet");
  for (const m of ["ply18", "ply12", "ply6", "mdf18", "mdf12", "mdf6"] as const) {
    const ps = board.filter((p) => p.mat === m); if (!ps.length) continue;
    const sheets = nest(ps, q), a = sum(ps, area) * q; layouts.push({ mat: m, sheets, used: a / ((sheets.length * SHEET[0] * SHEET[1]) / 1e6) });
    add("Boards", m, MATS[m].name, `${SHEET[0]} × ${SHEET[1]} mm sheet, ${Math.round((100 * a) / ((sheets.length * SHEET[0] * SHEET[1]) / 1e6))}% used`, "sheet", nest(ps, 1).length, sheets.length, MATS[m].rate * f);
  }
  if (d.template === "custom") described(); else templated();
  function templated() {
  const T = parts.filter((p) => p.mat === "timber"), CFT = 28316846.6;
  // sawn size: 5 mm to plane each way and 25 mm at the ends; turned work starts from a square block
  const sawn = (p: Part) => qtyOf(p) * (p.shape === "round" ? (p.wall ? volume(p) * 1.5 : (p.size[0] + 5) * (p.size[2] + 5) * (p.size[1] + 25)) : cutSize(p).reduce((s, v, i) => s * (v + (i ? 5 : 25)), 1));
  const cft = (sum(T, sawn) / CFT) * 1.1, hidden = (sum(T.filter((p) => p.role === "frame"), sawn) / CFT) * 1.1, seen = cft - hidden;
  // wood nobody sees is ordinary hardwood, whatever the legs are made of
  add("Timber, stone and metal", "timber", `${wood?.label ?? "Hardwood"}, seasoned`, "Shown wood, sawn size, 10% waste", "cft", seen, up(seen * q, 0.1), MATS.timber.rate * (WOOD_RATE[String(d.params.wood)] ?? 1) * f);
  add("Timber, stone and metal", "timber-frame", "Seasoned hardwood for the frame", "Hidden wood, sawn size, 10% waste", "cft", hidden, up(hidden * q, 0.1), MATS.timber.rate * f);
  const st = sum(parts.filter((p) => p.mat === "stone"), (p) => (p.shape === "round" ? p.size[0] ** 2 / 1e6 : area(p))) * 1.1; add("Timber, stone and metal", "stone", "Polished stone slab", "Edge polished, 10% waste included", "m²", st, up(st * q, 0.01), MATS.stone.rate * f);
  const kg = sum(parts.filter((p) => p.mat === "metal"), (p) => (volume(p) * qtyOf(p) * 7850) / 1e9) * 1.05; add("Timber, stone and metal", "metal", "Mild steel plate", "Cut, drilled and powder coated", "kg", kg, up(kg * q, 0.1), MATS.metal.rate * f);

  const cover = parts.filter((p) => p.mat === "cover"), cush = parts.filter((p) => p.mat === "cushion");
  if (cover.length + cush.length) {
    const skin = (p: Part, base: boolean) => p.mesh ? meshArea(p.mesh) / 1e6 : ((2 * (p.size[0] * p.size[1] + p.size[1] * p.size[2]) + (base ? 2 : 1) * p.size[0] * p.size[2]) * qtyOf(p)) / 1e6;
    const fab = ((sum(cover, (p) => skin(p, false)) + sum(cush, (p) => skin(p, true))) * 1.2) / 1.37, hard = sum(cush.filter((p) => p.id.startsWith("seat-cushion")), (p) => (volume(p) * qtyOf(p)) / 1e9), fill = sum(cush.filter((p) => p.id.startsWith("scatter")), (p) => (volume(p) * qtyOf(p) * 18) / 1e9), soft = sum(cush.filter((p) => !/^(seat-cushion|scatter)/.test(p.id)), (p) => (volume(p) * qtyOf(p)) / 1e9), pad = sum(cover, (p) => skin(p, false)) * (d.template === "bed" ? 0.05 : 0.02);
    add("Upholstery", "fabric", `${col} ${CLOTH[String(d.params.cloth)]?.[0] ?? "fabric"}`, "1370 mm wide, 20% for seams and matching", "m", fab, up(fab * q, 0.5), 650 * (CLOTH[String(d.params.cloth)]?.[1] ?? 1) * f); add("Upholstery", "foam40", "Seat foam 40 kg/m³", "Cut to size", "m³", hard * 1.05, up(hard * 1.05 * q, 0.01), 13500 * f); add("Upholstery", "foam28", "Soft foam 28 kg/m³", "Back cushions and padding", "m³", (soft + pad) * 1.05, up((soft + pad) * 1.05 * q, 0.01), 8200 * f);
    add("Upholstery", "fill", "Feather and fibre filling", "Loose cushions, in cotton inner cases", "kg", fill, up(fill * q, 0.1), 650 * f);
    const wadding = sum(cush.filter((p) => !p.id.startsWith("scatter")), (p) => skin(p, true)) * 1.1; add("Upholstery", "wadding", "Polyester wadding", "Cushion wrap", "m²", wadding, up(wadding * q, 0.5), 95 * f);
  }

  const SHEETM = (SHEET[0] * SHEET[1]) / 1e6;
  if (d.laminate) {
    const face = sum(board.filter((p) => p.role === "color"), (p) => area(p)), veneer = sum(board.filter((p) => p.role === "wood"), (p) => area(p)), liner = sum(board.filter((p) => p.id !== "slat"), (p) => 2 * area(p)) - face - veneer, fs = (face * 1.15) / SHEETM, ls = (liner * 1.12) / SHEETM;
    add("Finishes", "laminate", `${col} laminate, 1 mm`, "Shown faces", "sheet", up(fs, 1), up(fs * q, 1), 1750 * f); add("Finishes", "veneer", `${wood?.label ?? "Wood"} veneer`, "Shown wood panels", "sheet", up((veneer * 1.15) / SHEETM, 1), up((veneer * 1.15 * q) / SHEETM, 1), 2900 * f); add("Finishes", "liner", "Liner laminate, 0.8 mm", "Inside and back faces", "sheet", up(ls, 1), up(ls * q, 1), 950 * f);
    const band = (sum(board, (p) => { const [l, w] = cutSize(p); return qtyOf(p) * (p.front || p.role === "color" ? 2 * (l + w) : l); }) / 1000) * 1.1; add("Finishes", "band", "PVC edge band, 22 mm", "2 mm on fronts, 0.8 mm inside", "m", band, up(band * q, 1), 24 * f);
    const glue = (face + liner + veneer) * 0.18; add("Finishes", "glue", "Laminate adhesive", "0.18 kg for each m²", "kg", glue, up(glue * q, 0.5), 210 * f);
  } else { const glue = 0.4 + cft * 0.15; add("Finishes", "glue", "Wood glue D3", "Frame joints", "kg", glue, up(glue * q, 0.5), 260 * f); }
  const shown = sum(parts.filter((p) => ((p.mat === "timber" || (p.role === "wood" && p.mat === "ply18")) && !(d.template === "sofa" && !["legs", "centre-foot"].includes(p.id)) && p.id !== "batten") || (d.template === "side" && p.id === "base")), (p) => (p.pieces ? (p.pieces.n * 2 * p.pieces.cut[0] * (p.pieces.cut[1] + p.pieces.cut[2])) / 1e6 : p.shape === "round" ? (Math.PI * p.size[0] * p.size[1] * qtyOf(p)) / 1e6 : ((2 * (p.size[0] * p.size[1] + p.size[1] * p.size[2] + p.size[0] * p.size[2])) * qtyOf(p)) / 1e6));
  add("Finishes", "polish", d.template === "side" ? `${col} lacquer` : "Clear matt polish", "Three coats with sealer", "m²", shown, up(shown * q, 0.1), 420 * f);

  }
  /** Each material and finish is priced as the photo showed it, so a brass leg is brass by weight and a leather skin is leather by area. */
  function described() {
    const by = (ps: Part[]) => { const m = new Map<string, Part[]>(); for (const p of ps) m.set(p.look?.name ?? "", [...(m.get(p.look?.name ?? "") ?? []), p]); return [...m]; }, slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-"), of = (m: MatId) => parts.filter((p) => p.mat === m), m3 = (p: Part) => (volume(p) * qtyOf(p)) / 1e9, side = (p: Part) => (p.mesh && !p.pieces ? meshArea(p.mesh) / 1e6 : p.mesh ? meshArea(p.mesh) / 1e6 : faceArea(p)), flat = (p: Part) => { const [l, w] = p.shape === "round" ? [p.size[0], p.size[2]] : cutSize(p); return (l * w * qtyOf(p)) / 1e6; };
    for (const [look, ps] of by(of("timber"))) { const w2 = WOODS.find((q) => q.hex.toUpperCase() === ps[0].look?.colour), c = (sum(ps, (p) => (p.shape === "round" ? (p.size[0] + 5) * (p.size[2] + 5) * (p.size[1] + 25) * qtyOf(p) : qtyOf(p) * cutSize(p).reduce((a, v, i) => a * (v + (i ? 5 : 25)), 1))) / 28316846.6) * 1.1; add("Timber, stone and metal", `timber-${slug(look)}`, `${w2?.label ?? "Hardwood"}, seasoned`, `For ${ps.map((p) => p.name.toLowerCase()).slice(0, 3).join(", ")}. 10% waste`, "cft", c, up(c * q, 0.1), MATS.timber.rate * (w2 ? WOOD_RATE[w2.v] ?? 1 : 1) * f); }
    for (const [look, ps] of by(of("stone"))) { const a = sum(ps, (p) => flat(p) * Math.max(1, (p.shape === "round" ? p.size[1] : cutSize(p)[2]) / 20)) * 1.1; add("Timber, stone and metal", `stone-${slug(look)}`, `${look || "Polished stone"} slab`, "20 mm basis, thicker pro rata, 10% waste", "m²", a, up(a * q, 0.01), MATS.stone.rate * f); }
    for (const m of ["metal", "brass", "stainless", "aluminium"] as const) { const g = sum(of(m), m3) * ("dense" in MATS[m] ? (MATS[m] as { dense: number }).dense : 7850) * 1.08; add("Timber, stone and metal", m, MATS[m].name, "Finished weight and 8% waste", "kg", g, up(g * q, 0.1), MATS[m].rate * f); }
    for (const m of ["core", "cast"] as const) { const v = sum(of(m), m3) * 1.15; add("Boards", m, MATS[m].name, m === "core" ? `For ${of(m).map((p) => p.name.toLowerCase()).slice(0, 3).join(", ")}. 15% waste` : "15% waste", "m³", v, up(v * q, 0.001), MATS[m].rate * f); }
    for (const m of ["glass", "acrylic", "cane"] as const) { const a = sum(of(m), flat) * 1.05; add("Timber, stone and metal", m, MATS[m].name, "Cut to size, edges polished", "m²", a, up(a * q, 0.01), MATS[m].rate * f * (m === "glass" ? Math.max(1, Math.max(0, ...of(m).map((p) => cutSize(p)[2])) / 10) : 1)); }
    // a hollow skin has two faces and only the outer one is covered
    for (const [look, ps] of by(of("cladding"))) { const a = sum(ps, (p) => side(p) * 0.52) * 1.2; add("Upholstery", `skin-${slug(look)}`, look || "Leather", "Outer face, 20% for seams and matching", "m²", a, up(a * q, 0.05), (/leather|croc/.test(ps[0].look?.look ?? "") ? 5200 : 1500) * f); }
    const PRICE: Record<string, number> = { boucle: 1.7, velvet: 1.4, linen: 1.3, leather: 4.2, crocodile: 5, shagreen: 4.5 };
    for (const [look, ps] of by([...of("cover"), ...of("cushion")])) { const a = sum(ps, side), m = (a * 1.2) / 1.37, foam = sum(ps, (p) => (p.mat === "cushion" ? m3(p) : side(p) * 0.03)), seat = sum(ps.filter((p) => /seat/i.test(p.name) && p.mat === "cushion"), m3); add("Upholstery", `cloth-${slug(look)}`, look || "Fabric", "1370 mm wide, 20% for seams and matching", "m", m, up(m * q, 0.5), 650 * (PRICE[ps[0].look?.look ?? ""] ?? 1) * f); add("Upholstery", `foam40-${slug(look)}`, "Seat foam 40 kg/m³", "Cut to size", "m³", seat * 1.05, up(seat * 1.05 * q, 0.01), 13500 * f); add("Upholstery", `foam28-${slug(look)}`, "Soft foam 28 kg/m³", "Padding and cushions", "m³", (foam - seat) * 1.05, up((foam - seat) * 1.05 * q, 0.01), 8200 * f); }
    const frame = sum(of("cover"), m3) * 0.12; add("Boards", "carcass", "Hardwood and ply frame inside padding", "About 12% of the padded volume", "m³", frame, up(frame * q, 0.001), 98000 * f);
    for (const [look, ps] of by(parts.filter((p) => ["timber", "sheet", "core", "metal"].includes(MATS[p.mat].kind) && !p.inner))) { const metal = MATS[ps[0].mat].kind === "metal", a = sum(ps, side), gloss = ["gloss", "mirror"].includes(ps[0].look?.shine ?? ""); add("Finishes", `finish-${slug(look)}`, `${look || "Finish"}${/lacquer|polish|coat|paint|brush/i.test(look) ? "" : metal ? ", brushed and sealed" : " finish"}`, metal ? "Brush, clean and clear lacquer" : gloss ? "High gloss, six coats with rubbing down" : "Three coats with sealer", "m²", a, up(a * q, 0.1), (metal ? 650 : gloss ? 980 : 420) * f); }
    const g2 = 0.2 + 0.05 * sum(parts, qtyOf); add("Finishes", "glue", "Wood glue and sundries", "", "kg", g2, up(g2 * q, 0.5), 260 * f);
  }

  for (const h of d.hardware) add("Hardware", h.id, h.name, "", h.unit, h.qty, h.qty * q, h.rate * f);
  // a fifth of the time is setting out and jigs, done once for the batch
  const L = (id: "carpentry" | "upholstery" | "polish", name: string) => { const h = d.hours[id]; if (h) add("Labour", `l-${id}`, name, q > 1 ? "Setting out counted once for the batch" : "", "hour", h, up(h * (0.2 + 0.8 * q), 0.5), card.labourPerHour[id]); };
  L("carpentry", "Carpenter"); L("upholstery", "Upholsterer"); L("polish", "Polisher");

  const order = Object.keys(GROUPS) as Group[], count = new Map<Group, number>(); rows.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  for (const r of rows) { const k = (count.get(r.group) ?? 0) + 1; count.set(r.group, k); r.code = `${GROUPS[r.group]}-${String(k).padStart(2, "0")}`; }
  const cost = rows.reduce((s, r) => s + r.amount, 0), contingencyAmount = Math.round((cost * CONTINGENCY) / 100), marginAmount = Math.round((cost * margin) / 100), gst = Math.round((cost + contingencyAmount + marginAmount) * 0.18);
  return { pieces: q, city: card.city, margin, rows, layouts, cost, contingency: CONTINGENCY, contingencyAmount, marginAmount, gst, total: cost + contingencyAmount + marginAmount + gst };
}

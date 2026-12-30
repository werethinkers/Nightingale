// CAD file: the design sheets as editable AutoCAD objects. The views are drawn at true size (1 unit = 1 mm),
// dimensions are real dimension objects that measure the lines, and every kind of mark has its own layer.
import { DXF_BASE } from "./dxf-base";
import { fmt } from "./model";
import type { P2 } from "./lines";
import type { Layer, Sheet } from "./sheets";

const LAYERS: Record<Layer, { name: string; color: number; lw: number; lt?: string }> = {
  OUTLINE: { name: "A-OUTLINE", color: 7, lw: 35 }, CUSHION: { name: "A-CUSHION", color: 3, lw: 30 }, PIPING: { name: "A-PIPING", color: 5, lw: 25 }, PLINTH: { name: "A-PLINTH", color: 30, lw: 35 }, CUT: { name: "A-SECTION", color: 7, lw: 50 }, HATCH: { name: "A-SECTION-HATCH", color: 8, lw: 9 }, DIMENSIONS: { name: "A-DIMS", color: 1, lw: 13 }, TEXT: { name: "A-TEXT", color: 7, lw: 18 },
  CENTER: { name: "A-CENTER", color: 5, lw: 13, lt: "CENTER" }, FRAME: { name: "A-TITLEBLOCK", color: 8, lw: 25 }, BALLOONS: { name: "A-CALLOUTS", color: 5, lw: 18 }, SWATCH: { name: "A-SWATCH", color: 8, lw: 0 },
};
const esc = (s: string) => [...s].map((c) => { const n = c.codePointAt(0)!; return n > 126 ? `\\U+${n.toString(16).toUpperCase().padStart(4, "0")}` : c; }).join("");
const rgb = (hex: string) => parseInt(hex.slice(1), 16);

export function dxf(all: Sheet[]): string {
  const sheets = all.filter((q) => !q.doc);
  const S = sheets[0].scale, ents: (string | number)[] = [], blocks: (string | number)[] = [], recs: (string | number)[] = [], styles: (string | number)[] = [], layers: (string | number)[] = [], ltypes: (string | number)[] = [];
  let h = 0x1000, dims = 0; const id = () => (h++).toString(16).toUpperCase(), n = (v: number) => (Math.round(v * 1e4) / 1e4).toString(), MS = "17";
  for (const l of Object.values(LAYERS)) layers.push(0, "LAYER", 5, id(), 330, 1, 100, "AcDbSymbolTableRecord", 100, "AcDbLayerTableRecord", 2, l.name, 70, 0, 62, l.color, 6, l.lt ?? "Continuous", 370, l.lw, 390, 13);
  ltypes.push(0, "LTYPE", 5, id(), 330, 2, 100, "AcDbSymbolTableRecord", 100, "AcDbLinetypeTableRecord", 2, "CENTER", 70, 0, 3, "Center ____ _ ____", 72, 65, 73, 4, 40, 12, 49, 7.5, 74, 0, 49, -1.5, 74, 0, 49, 1.5, 74, 0, 49, -1.5, 74, 0);
  const styleOf = new Map<number, string>(), dimstyle = (scale: number) => {
    const have = styleOf.get(scale); if (have) return have; const name = styleOf.size ? `ARQZEN-DETAIL-${styleOf.size}` : "ARQZEN"; styleOf.set(scale, name);
    styles.push(0, "DIMSTYLE", 105, id(), 330, 4, 100, "AcDbSymbolTableRecord", 100, "AcDbDimStyleTableRecord", 2, name, 70, 0, 40, n(S), 41, 1.6, 42, 0.8, 44, 1.2, 73, 0, 74, 0, 77, 1, 78, 8, 140, 2.5, 141, 2.5, 143, 0.0393700787, 144, n(scale / S), 147, 0.6, 172, 1, 174, 1, 178, 0, 179, 2, 271, 1, 272, 1, 277, 2, 278, 46, 279, 2, 340, 29, 371, -2, 372, -2);
    return name;
  };
  dimstyle(S);
  const ent = (o: (string | number)[], owner: string, type: string, layer: Layer, sub: string, rest: (string | number)[], extra: (string | number)[] = []) => { const k = id(); o.push(0, type, 5, k, 330, owner, 100, "AcDbEntity", 8, LAYERS[layer].name, ...extra, 100, sub, ...rest); };
  sheets.forEach((sh, si) => {
    const ox = si * (sh.w + 20) * S, X = (p: P2): P2 => [ox + p[0] * S, p[1] * S];
    for (const m of sh.marks.flatMap((q) => (q.k === "image" ? q.line : [q]))) {
      if (m.k === "image") continue;
      if (m.k === "poly") {
        const pts = m.pts.map(X), col = m.fill ? [420, rgb(m.fill)] : [];
        if (m.fill && m.closed) ent(ents, MS, "HATCH", m.layer === "FRAME" ? "SWATCH" : m.layer, "AcDbHatch", [10, 0, 20, 0, 30, 0, 210, 0, 220, 0, 230, 1, 2, "SOLID", 70, 1, 71, 0, 91, 1, 92, 3, 72, 0, 73, 1, 93, pts.length, ...pts.flatMap(([x, y]) => [10, n(x), 20, n(y)]), 97, 0, 75, 0, 76, 1, 98, 0], col);
        if (m.fill && m.layer === "SWATCH" && pts.length > 4) continue;
        if (pts.length === 2) ent(ents, MS, "LINE", m.layer, "AcDbLine", [10, n(pts[0][0]), 20, n(pts[0][1]), 30, 0, 11, n(pts[1][0]), 21, n(pts[1][1]), 31, 0]);
        else ent(ents, MS, "LWPOLYLINE", m.layer, "AcDbPolyline", [90, pts.length, 70, m.closed ? 1 : 0, ...pts.flatMap(([x, y]) => [10, n(x), 20, n(y)])]);
      } else if (m.k === "circle") { const [x, y] = X(m.c); ent(ents, MS, "CIRCLE", m.layer, "AcDbCircle", [10, n(x), 20, n(y), 30, 0, 40, n(m.r * S)]); }
      else if (m.k === "text") { const [x, y] = X(m.at), a = m.align === "c" ? 1 : m.align === "r" ? 2 : 0; ent(ents, MS, "TEXT", "TEXT", "AcDbText", [10, n(x), 20, n(y), 30, 0, 40, n(m.h * S), 1, esc(m.s), 7, "Standard", ...(a ? [72, a, 11, n(x), 21, n(y), 31, 0] : []), 100, "AcDbText"]); }
      else if (m.k === "hatch") {
        const ang = (m.angle * Math.PI) / 180, g = m.gap * S;
        ent(ents, MS, "HATCH", "HATCH", "AcDbHatch", [10, 0, 20, 0, 30, 0, 210, 0, 220, 0, 230, 1, 2, "ANSI31", 70, 0, 71, 0, 91, m.rings.length,
          ...m.rings.flatMap((r, i) => [92, i ? 18 : 3, 72, 0, 73, 1, 93, r.length, ...r.map(X).flatMap(([x, y]) => [10, n(x), 20, n(y)]), 97, 0]), 75, 0, 76, 1, 52, m.angle - 45, 41, n(g / 3.175), 77, 0, 78, 1, 53, m.angle, 43, 0, 44, 0, 45, n(-Math.sin(ang) * g), 46, n(Math.cos(ang) * g), 79, 0, 98, 0]);
      } else {
        const name = `*D${++dims}`, rec = id(), a = X(m.a), b = X(m.b), v = m.dir === "v", L = (v ? ox : 0) + m.line * S, t = X(m.text), sgn = (q: number) => (L >= q ? 1 : -1);
        const p1: P2 = v ? [L, a[1]] : [a[0], L], p2: P2 = v ? [L, b[1]] : [b[0], L], e = 0.8 * S, x = 1.2 * S;
        recs.push(0, "BLOCK_RECORD", 5, rec, 330, 9, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, name, 340, 0);
        blocks.push(0, "BLOCK", 5, id(), 330, rec, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin", 2, name, 70, 1, 10, 0, 20, 0, 30, 0, 3, name, 1, "");
        const ln = (q: P2, r: P2) => ent(blocks, rec, "LINE", "DIMENSIONS", "AcDbLine", [10, n(q[0]), 20, n(q[1]), 30, 0, 11, n(r[0]), 21, n(r[1]), 31, 0]);
        for (const [q, r] of [[a, p1], [b, p2]] as const) v ? ln([q[0] + sgn(q[0]) * e, q[1]], [L + sgn(q[0]) * x, q[1]]) : ln([q[0], q[1] + sgn(q[1]) * e], [q[0], L + sgn(q[1]) * x]);
        ln(p1, p2); for (const q of [p1, p2]) ln([q[0] - 0.7 * S, q[1] - 0.7 * S], [q[0] + 0.7 * S, q[1] + 0.7 * S]);
        ent(blocks, rec, "TEXT", "DIMENSIONS", "AcDbText", [10, n(t[0]), 20, n(t[1]), 30, 0, 40, n(2.5 * S), 1, fmt(m.value), ...(v ? [50, 90] : []), 7, "Standard", 72, 1, 11, n(t[0]), 21, n(t[1]), 31, 0, 100, "AcDbText"]);
        blocks.push(0, "ENDBLK", 5, id(), 330, rec, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd");
        ent(ents, MS, "DIMENSION", "DIMENSIONS", "AcDbDimension", [2, name, 10, n(p2[0]), 20, n(p2[1]), 30, 0, 11, n(t[0] - (v ? 0.9 * S : 0)), 21, n(t[1] + (v ? 0 : 0.9 * S)), 31, 0, 70, 160, 71, 5, 42, n(m.value), 3, dimstyle(m.scale), 100, "AcDbAlignedDimension", 13, n(a[0]), 23, n(a[1]), 33, 0, 14, n(b[0]), 24, n(b[1]), 34, 0, 50, v ? 90 : 0, 100, "AcDbRotatedDimension"]);
      }
    }
  });
  const W = sheets.reduce((s, q) => s + q.w + 20, 0) * S, H = sheets[0].h * S, j = (o: (string | number)[]) => o.join("\n");
  const header = [9, "$INSUNITS", 70, 4, 9, "$LWDISPLAY", 290, 1, 9, "$LTSCALE", 40, n(S / 2), 9, "$DIMSTYLE", 2, "ARQZEN", 9, "$EXTMIN", 10, 0, 20, 0, 30, 0, 9, "$EXTMAX", 10, n(W), 20, n(H), 30, 0, 9, "$LIMMIN", 10, 0, 20, 0, 9, "$LIMMAX", 10, n(W), 20, n(H), 9, "$HANDSEED", 5, (h + 16).toString(16).toUpperCase()];
  const fill: Record<string, string> = { HEADER: j(header), LAYERS: j(layers), LTYPES: j(ltypes), DIMSTYLES: j(styles), RECORDS: j(recs), BLOCKS: j(blocks), ENTITIES: j(ents) };
  // open on the first sheet
  return DXF_BASE.replace("40\n1000.0\n41\n1.34", `40\n${n(H * 1.05)}\n41\n1.6`).replace("12\n0.0\n22\n0.0", `12\n${n((sheets[0].w * S) / 2)}\n22\n${n(H / 2)}`).replace(/@([A-Z]+)\n/g, (_, k: string) => (fill[k] ? `${fill[k]}\n` : ""));
}

/** Read the finished file back and measure it again: every dimension must match the lines it is attached to. */
export function readBack(text: string): { count: number; wrong: number; values: number[] } {
  const L = text.split("\n"), fac = new Map<string, number>(), values: number[] = []; let wrong = 0, e: Record<string, string> = {}, type = "";
  const end = () => {
    if (type === "DIMSTYLE") fac.set(e["2"], Number(e["144"] ?? 1));
    if (type === "DIMENSION") { const got = Math.abs(Number(e["50"]) === 90 ? Number(e["24"]) - Number(e["23"]) : Number(e["14"]) - Number(e["13"])) * (fac.get(e["3"]) ?? NaN), said = Number(e["42"]); values.push(said); if (!(Math.abs(got - said) <= 0.05)) wrong++; }
  };
  for (let i = 0; i + 1 < L.length; i += 2) { const c = L[i].trim(); if (c === "0") { end(); type = L[i + 1]; e = {}; } else e[c] = L[i + 1]; }
  end(); return { count: values.length, wrong, values };
}

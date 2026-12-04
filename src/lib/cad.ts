// DWG/DXF import, fully in the browser (LibreDWG compiled to WebAssembly). No server, no cost.
import type { CadData } from "./plan";

type Pt = { x: number; y: number };
type Mat = [number, number, number, number, number, number]; // a b c d e f  (x' = a x + c y + e)
const I: Mat = [1, 0, 0, 1, 0, 0];
const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const ap = (m: Mat, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });

const WALL_LAYER = /\b(wall|walls|a-wall|mur|tuong)\b/i;
const SKIP_LAYER = /^(defpoints)$/i;

/* eslint-disable @typescript-eslint/no-explicit-any */
export function dbToCad(db: any, source: string): CadData {
  const layerNames: string[] = [];
  const layerIdx = (n: string) => { let i = layerNames.indexOf(n); if (i < 0) { i = layerNames.length; layerNames.push(n); } return i; };
  const blocks = new Map<string, any>();
  for (const b of db.tables?.BLOCK_RECORD?.entries ?? []) blocks.set(b.name, b);
  const segs: number[] = [];
  const texts: CadData["texts"] = [];

  const pushSeg = (m: Mat, a: Pt, b: Pt, layer: string) => {
    const p = ap(m, a), q = ap(m, b);
    if (![p.x, p.y, q.x, q.y].every(Number.isFinite)) return;
    segs.push(p.x, p.y, q.x, q.y, layerIdx(layer));
  };
  const arcPts = (c: Pt, r: number, a0: number, a1: number) => {
    let sweep = a1 - a0; if (sweep <= 0) sweep += Math.PI * 2;
    const n = Math.max(6, Math.ceil((sweep / (Math.PI * 2)) * 48));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos(a0 + (sweep * i) / n), y: c.y + r * Math.sin(a0 + (sweep * i) / n) }));
  };
  const bulgePts = (p: Pt, q: Pt, bulge: number): Pt[] => {
    if (!bulge) return [p, q];
    const theta = 4 * Math.atan(bulge);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    const r = d / (2 * Math.sin(theta / 2));
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    const h = Math.sqrt(Math.max(r * r - (d / 2) ** 2, 0)) * Math.sign(bulge) * (Math.abs(theta) > Math.PI ? -1 : 1);
    const c = { x: mx - (h * (q.y - p.y)) / d, y: my + (h * (q.x - p.x)) / d };
    const a0 = Math.atan2(p.y - c.y, p.x - c.x);
    const pts: Pt[] = [];
    const n = 12;
    for (let i = 0; i <= n; i++) { const a = a0 + (theta * i) / n; pts.push({ x: c.x + Math.abs(r) * Math.cos(a), y: c.y + Math.abs(r) * Math.sin(a) }); }
    return pts;
  };

  const walk = (ents: any[], m: Mat, parentLayer: string | null, depth: number) => {
    for (const e of ents ?? []) {
      if (e.isVisible === false) continue;
      const layer = e.layer === "0" && parentLayer ? parentLayer : e.layer ?? "0";
      if (SKIP_LAYER.test(layer)) continue;
      switch (e.type) {
        case "LINE": pushSeg(m, e.startPoint, e.endPoint, layer); break;
        case "LWPOLYLINE": case "POLYLINE2D": case "POLYLINE": {
          const v: any[] = e.vertices ?? [];
          const closed = (e.flag & 1) === 1;
          const n = closed ? v.length : v.length - 1;
          for (let i = 0; i < n; i++) {
            const pts = bulgePts(v[i], v[(i + 1) % v.length], v[i].bulge ?? 0);
            for (let k = 0; k < pts.length - 1; k++) pushSeg(m, pts[k], pts[k + 1], layer);
          }
          break;
        }
        case "ARC": { const p = arcPts(e.center, e.radius, e.startAngle, e.endAngle); for (let k = 0; k < p.length - 1; k++) pushSeg(m, p[k], p[k + 1], layer); break; }
        case "CIRCLE": { const p = arcPts(e.center, e.radius, 0, Math.PI * 2); for (let k = 0; k < p.length - 1; k++) pushSeg(m, p[k], p[k + 1], layer); break; }
        case "TEXT": case "MTEXT": {
          const raw = typeof e.text === "string" ? e.text : e.text?.text ?? "";
          const text = raw.replace(/\\P/g, " ").replace(/\\[a-zA-Z][^;]*;/g, "").replace(/[{}]/g, "").trim();
          const at = e.insertionPoint ?? e.startPoint; if (!text || !at) break;
          const p = ap(m, at); const s = Math.hypot(m[0], m[1]);
          texts.push({ x: p.x, y: p.y, h: (e.textHeight ?? 200) * s, text, layer: layerIdx(layer) });
          break;
        }
        case "INSERT": {
          if (depth > 6) break;
          const b = blocks.get(e.name); if (!b) break;
          const sxv = e.xScale ?? 1, syv = e.yScale ?? 1, r = e.rotation ?? 0;
          const cos = Math.cos(r), sin = Math.sin(r);
          const bp = b.basePoint ?? { x: 0, y: 0 };
          const local: Mat = [cos * sxv, sin * sxv, -sin * syv, cos * syv, e.insertionPoint.x, e.insertionPoint.y];
          const toBase: Mat = [1, 0, 0, 1, -bp.x, -bp.y];
          walk(b.entities, mul(m, mul(local, toBase)), layer, depth + 1);
          break;
        }
      }
    }
  };
  walk(db.entities, I, null, 0);

  // Robust extents: header EXTMIN/EXTMAX when sane, else 1st–99th percentile of points.
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < segs.length; i += 5) { xs.push(segs[i], segs[i + 2]); ys.push(segs[i + 1], segs[i + 3]); }
  const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)] ?? 0; };
  let minX = pct(xs, 0.01), maxX = pct(xs, 0.99), minY = pct(ys, 0.01), maxY = pct(ys, 0.99);
  const h = db.header ?? {};
  if (h.EXTMIN && h.EXTMAX && Number.isFinite(h.EXTMIN.x) && h.EXTMAX.x > h.EXTMIN.x && h.EXTMAX.x - h.EXTMIN.x < 1e7) {
    minX = h.EXTMIN.x; minY = h.EXTMIN.y; maxX = h.EXTMAX.x; maxY = h.EXTMAX.y;
  }
  const padX = (maxX - minX) * 0.02, padY = (maxY - minY) * 0.02;
  minX -= padX; maxX += padX; minY -= padY; maxY += padY;

  // Drop geometry far outside the drawing (stray blocks), flip Y so north is up on screen, shift to origin.
  const out: number[] = [];
  const inside = (x: number, y: number) => x >= minX && x <= maxX && y >= minY && y <= maxY;
  for (let i = 0; i < segs.length; i += 5) {
    if (!inside(segs[i], segs[i + 1]) && !inside(segs[i + 2], segs[i + 3])) continue;
    out.push(segs[i] - minX, maxY - segs[i + 1], segs[i + 2] - minX, maxY - segs[i + 3], segs[i + 4]);
  }
  const outTexts = texts.filter((t) => inside(t.x, t.y)).map((t) => ({ ...t, x: t.x - minX, y: maxY - t.y }));
  const unitsMap: Record<number, string> = { 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" };
  return {
    layers: layerNames.map((n) => ({ name: n, visible: true, isWall: WALL_LAYER.test(n) })),
    segs: out.map((v, i) => (i % 5 === 4 ? v : Math.round(v * 10) / 10)),
    texts: outTexts,
    bounds: { minX: 0, minY: 0, maxX: maxX - minX, maxY: maxY - minY },
    units: unitsMap[h.INSUNITS as number] ?? "mm",
    source,
  };
}

let libPromise: Promise<any> | null = null;
export async function readCadFile(file: File): Promise<CadData> {
  const { LibreDwg, Dwg_File_Type } = await import("@mlightcad/libredwg-web");
  libPromise ??= LibreDwg.create("/wasm/");
  const lib = await libPromise;
  const buf = new Uint8Array(await file.arrayBuffer());
  const isDxf = /\.dxf$/i.test(file.name);
  const data = lib.dwg_read_data(isDxf ? new TextDecoder().decode(buf) : buf, isDxf ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
  if (!data) throw new Error("This file could not be read. Is it a valid DWG or DXF?");
  try {
    return dbToCad(lib.convert(data), file.name);
  } finally {
    lib.dwg_free(data);
  }
}

/** Split a sheet into separate drawings (e.g. ground floor, first floor, roof) by empty vertical gaps. */
export function splitViews(cad: CadData): { name: string; minX: number; maxX: number; minY: number; maxY: number }[] {
  const W = cad.bounds.maxX;
  const bins = 400;
  const filled = new Array(bins).fill(0);
  for (let i = 0; i < cad.segs.length; i += 5) {
    const a = Math.floor((Math.min(cad.segs[i], cad.segs[i + 2]) / W) * (bins - 1));
    const b = Math.floor((Math.max(cad.segs[i], cad.segs[i + 2]) / W) * (bins - 1));
    for (let k = Math.max(0, a); k <= Math.min(bins - 1, b); k++) filled[k]++;
  }
  const ranges: [number, number][] = [];
  let start = -1;
  for (let k = 0; k < bins; k++) {
    if (filled[k] && start < 0) start = k;
    if ((!filled[k] || k === bins - 1) && start >= 0) { ranges.push([start, filled[k] ? k : k - 1]); start = -1; }
  }
  // merge ranges separated by tiny gaps (< 1% of width)
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] - last[1] < bins * 0.01) last[1] = r[1]; else merged.push([...r]);
  }
  const views = merged
    .map(([a, b]) => ({ minX: (a / (bins - 1)) * W, maxX: ((b + 1) / (bins - 1)) * W }))
    .filter((v) => v.maxX - v.minX > W * 0.05)
    .map((v, i) => {
      let minY = Infinity, maxY = -Infinity;
      for (let k = 0; k < cad.segs.length; k += 5) {
        const x = (cad.segs[k] + cad.segs[k + 2]) / 2;
        if (x < v.minX || x > v.maxX) continue;
        minY = Math.min(minY, cad.segs[k + 1], cad.segs[k + 3]); maxY = Math.max(maxY, cad.segs[k + 1], cad.segs[k + 3]);
      }
      const label = cad.texts
        .filter((t) => t.x >= v.minX && t.x <= v.maxX && /plan|floor|elevation|section/i.test(t.text))
        .sort((a, b) => b.h - a.h)[0]?.text;
      return { name: label ?? `Drawing ${i + 1}`, ...v, minY, maxY };
    });
  return views.length ? views : [{ name: "Drawing", minX: 0, maxX: W, minY: 0, maxY: cad.bounds.maxY }];
}

// Flat faces and edges of every part, shared by the line drawings and the 3D file.
import type { Part, V3 } from "./model";

export type Face = { pts: V3[]; n: V3 };
export type Edge = { a: V3; b: V3; f: number[]; sharp: boolean; ring?: number; wire?: boolean };
export type Solid = { faces: Face[]; edges: Edge[] };
export const RING = 32;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (p: V3[]): V3 => { // Newell: holds for thin and tapering faces
  const n: V3 = [0, 0, 0];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l];
};
/** `cut` keeps only the part of the solid with x below it, for sections. */
export function solid(p: Part, at: V3): Solid {
  const [w, h, d] = p.size, mv = (q: V3): V3 => [q[0] + at[0], q[1] + at[1], q[2] + at[2]];
  if (p.mesh) return fromMesh(p, at);
  const faces: Face[] = [], edges: Edge[] = [];
  const face = (pts: V3[], out: V3) => { let q = pts, n = norm(q); if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { q = [...pts].reverse(); n = [-n[0], -n[1], -n[2]]; } faces.push({ pts: q, n }); return faces.length - 1; };
  if (p.shape !== "round" || !p.profile) {
    const t = p.shape === "taper" ? p.tip ?? 1 : 1, X = w / 2, Y = h / 2, Z = d / 2;
    const lo = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => mv([a * X * t, -Y, b * Z * t])), hi = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => mv([a * X, Y, b * Z]));
    const fb = face(lo, [0, -1, 0]), ft = face(hi, [0, 1, 0]);
    const fs = [0, 1, 2, 3].map((i) => { const j = (i + 1) % 4, m = sub([(lo[i][0] + lo[j][0]) / 2, at[1], (lo[i][2] + lo[j][2]) / 2], at); return face([lo[i], lo[j], hi[j], hi[i]], m); });
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; edges.push({ a: lo[i], b: lo[j], f: [fb, fs[i]], sharp: true }, { a: hi[i], b: hi[j], f: [ft, fs[i]], sharp: true }, { a: lo[i], b: hi[i], f: [fs[i], fs[(i + 3) % 4]], sharp: true }); }
    return { faces, edges };
  }
  const prof = p.profile, len = prof[prof.length - 1][1];
  const pt = (r: number, y: number, k: number): V3 => { const a = (k / RING) * Math.PI * 2, u = r * Math.cos(a), v = r * Math.sin(a); return p.axis === "x" ? mv([y - len / 2, u, v]) : mv([u, y - len / 2, v]); };
  const ax = (s: number): V3 => (p.axis === "x" ? [s, 0, 0] : [0, s, 0]);
  const bands: number[][] = [];
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1], [r1, y1] = prof[i], row: number[] = [];
    for (let k = 0; k < RING; k++) {
      const m = pt(1, len / 2, k + 0.5), out = sub(m, at), slope = (r0 - r1) / Math.max(0.01, y1 - y0), o: V3 = p.axis === "x" ? [slope, out[1], out[2]] : [out[0], slope, out[2]];
      row.push(face([pt(r0, y0, k), pt(r0, y0, k + 1), pt(r1, y1, k + 1), pt(r1, y1, k)], o));
    }
    bands.push(row);
  }
  const disc = (r: number, y: number, s: number) => (r > 0.5 ? face(Array.from({ length: RING }, (_, k) => pt(r, y, k)), ax(s)) : -1);
  const f0 = disc(prof[0][0], prof[0][1], -1), f1 = disc(prof[prof.length - 1][0], len, 1);
  const ang = (i: number) => Math.atan2(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
  prof.forEach(([r, y], i) => {
    if (r < 0.5) return;
    const end = i === 0 || i === prof.length - 1, sharp = end || Math.abs(ang(i + 1) - ang(i)) > 0.7;
    for (let k = 0; k < RING; k++) edges.push({ a: pt(r, y, k), b: pt(r, y, k + 1), f: [i === 0 ? f0 : bands[i - 1][k], i === prof.length - 1 ? f1 : bands[i][k]].filter((q) => q >= 0), sharp, ring: i });
  });
  for (let i = 1; i < prof.length; i++) for (let k = 0; k < RING; k++) edges.push({ a: pt(prof[i - 1][0], prof[i - 1][1], k), b: pt(prof[i][0], prof[i][1], k), f: [bands[i - 1][k], bands[i - 1][(k + RING - 1) % RING]], sharp: false });
  return { faces, edges };
}

const seen = new WeakMap<object, Solid>();
/** A curved part. Faces that a bend has twisted out of flat are split in two; edges are kept only where the shape really turns. */
function fromMesh(p: Part, at: V3): Solid {
  const m = p.mesh!; let base = seen.get(m);
  if (!base) {
    const faces: Face[] = [], by = new Map<string, Edge>(), add = (idx: number[]) => {
      const pts = idx.map((i) => m.v[i]), n = norm(pts), k = faces.push({ pts, n }) - 1;
      idx.forEach((a, i) => { const b = idx[(i + 1) % idx.length]; if (a === b) return; const key = a < b ? `${a},${b}` : `${b},${a}`, e = by.get(key); if (e) e.f.push(k); else by.set(key, { a: m.v[a], b: m.v[b], f: [k], sharp: true }); });
    };
    for (const f of m.f) { const pts = f.map((i) => m.v[i]), n = norm(pts), off = pts.some((q) => Math.abs((q[0] - pts[0][0]) * n[0] + (q[1] - pts[0][1]) * n[1] + (q[2] - pts[0][2]) * n[2]) > 0.05); if (off && f.length === 4) { add([f[0], f[1], f[2]]); add([f[0], f[2], f[3]]); } else add(f); }
    const edges = [...by.values()]; for (const e of edges) if (e.f.length === 2) { const [a, b] = e.f.map((i) => faces[i].n); e.sharp = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0.55; }
    base = p.wires ? { faces, edges: p.wires.flatMap((w) => w.slice(1).map((b, i): Edge => ({ a: w[i], b, f: [], sharp: true, wire: true }))) } : { faces, edges }; seen.set(m, base);
  }
  const mv = (q: V3): V3 => [q[0] + at[0], q[1] + at[1], q[2] + at[2]];
  return { faces: base.faces.map((f) => ({ pts: f.pts.map(mv), n: f.n })), edges: base.edges.map((e) => ({ ...e, a: mv(e.a), b: mv(e.b) })) };
}
/** Keep only what lies left of x = cx. */
export function trim(s: Solid, cx: number): Solid {
  const faces = s.faces.map((f): Face => { const pts: V3[] = []; f.pts.forEach((a, i) => { const b = f.pts[(i + 1) % f.pts.length]; if (a[0] <= cx) pts.push(a); if (a[0] <= cx !== b[0] <= cx) { const t = (cx - a[0]) / (b[0] - a[0]); pts.push([cx, a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]); } }); return { pts, n: f.n }; });
  const edges = s.edges.flatMap((e): Edge[] => { if (e.a[0] > cx && e.b[0] > cx) return []; if (e.a[0] <= cx && e.b[0] <= cx) return [e]; const t = (cx - e.a[0]) / (e.b[0] - e.a[0]), q: V3 = [cx, e.a[1] + t * (e.b[1] - e.a[1]), e.a[2] + t * (e.b[2] - e.a[2])]; return [e.a[0] <= cx ? { ...e, b: q } : { ...e, a: q }]; });
  return { faces, edges };
}

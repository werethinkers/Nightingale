// Curved solids. A mesh is a closed skin of flat, convex faces wound outwards, so the 3D view, the hidden-line
// drawings, the section cut, the checks and the quantities can all read the same shape.
import type { V3 } from "./model";

export type Mesh = { v: V3[]; f: number[][] };
type P2 = [number, number];
const tris = (m: Mesh) => m.f.flatMap((f) => f.slice(2).map((_, i) => [m.v[f[0]], m.v[f[i + 1]], m.v[f[i + 2]]] as [V3, V3, V3]));

export const meshVolume = (m: Mesh) => tris(m).reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
export const meshArea = (m: Mesh) => tris(m).reduce((s, [a, b, c]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return s + Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }, 0);
export const outward = (m: Mesh): Mesh => (meshVolume(m) < 0 ? { v: m.v, f: m.f.map((f) => [...f].reverse()) } : m);
export function join(list: Mesh[]): Mesh { const v: V3[] = [], f: number[][] = []; for (const m of list) { const o = v.length; v.push(...m.v); for (const q of m.f) f.push(q.map((i) => i + o)); } return { v, f }; }
export function meshBox(v: V3[]) { const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]; for (const p of v) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } return { lo, hi }; }

/** Is a point inside? Counts how many faces lie straight above it. */
export function within(m: Mesh, p: V3): boolean {
  const x = p[0] + 0.0137, z = p[2] + 0.0071; let n = 0;
  for (const f of m.f) for (let i = 2; i < f.length; i++) {
    const a = m.v[f[0]], b = m.v[f[i - 1]], c = m.v[f[i]], d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); if (Math.abs(d) < 1e-9) continue;
    const s = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, t = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
    if (s >= 0 && t >= 0 && s + t < 1 && a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1]) > p[1]) n++;
  }
  return n % 2 === 1;
}

/** Outlines where the plane x = cx cuts the shape, on the section page (u = -z, v = y). */
export function sliceX(m: Mesh, at: V3, cx: number): P2[][] {
  const k = cx - at[0] + 0.0113, segs: [P2, P2][] = [];
  for (const f of m.f) {
    const hit: P2[] = [];
    f.forEach((i, j) => { const a = m.v[i], b = m.v[f[(j + 1) % f.length]]; if (a[0] > k !== b[0] > k) { const t = (k - a[0]) / (b[0] - a[0]); hit.push([-(a[2] + t * (b[2] - a[2]) + at[2]), a[1] + t * (b[1] - a[1]) + at[1]]); } });
    for (let i = 0; i + 1 < hit.length; i += 2) segs.push([hit[i], hit[i + 1]]);
  }
  const rings: P2[][] = [], same = (a: P2, b: P2) => Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02;
  while (segs.length) {
    const [a, b] = segs.pop()!, ring = [a, b];
    for (;;) { const e = ring[ring.length - 1], j = segs.findIndex((s) => same(s[0], e) || same(s[1], e)); if (j < 0) break; const [s] = segs.splice(j, 1), q = same(s[0], e) ? s[1] : s[0]; if (same(q, ring[0])) break; ring.push(q); }
    const clean = ring.filter((p, i) => !same(p, ring[(i + 1) % ring.length])); if (clean.length > 2) rings.push(clean);
  }
  return rings;
}
/** Any outline as flat strips, so it can hide what lies behind it. */
export function strips(rings: P2[][]): P2[][] {
  const ys = [...new Set(rings.flat().map((p) => Math.round(p[1] * 10) / 10))].sort((a, b) => a - b), out: P2[][] = [];
  for (let i = 1; i < ys.length; i++) {
    const lo = ys[i - 1] + 0.01, hi = ys[i] - 0.01, m = (lo + hi) / 2, xs: { m: number; a: number; b: number }[] = []; if (hi - lo < 0.05) continue;
    for (const r of rings) r.forEach((a, j) => { const b = r[(j + 1) % r.length]; if (a[1] > m === b[1] > m) return; const g = (y: number) => a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]); xs.push({ m: g(m), a: g(lo), b: g(hi) }); });
    xs.sort((p, q) => p.m - q.m);
    for (let j = 0; j + 1 < xs.length; j += 2) out.push([[xs[j].a, lo], [xs[j + 1].a, lo], [xs[j + 1].b, hi], [xs[j].b, hi]]);
  }
  return out;
}

/** A skin through rows of points: each row is a closed loop with the same count, both ends capped. */
export function loft(rows: V3[][]): Mesh {
  const n = rows[0].length, v = rows.flat(), f: number[][] = [];
  for (let i = 1; i < rows.length; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; f.push([(i - 1) * n + j, (i - 1) * n + k, i * n + k, i * n + j]); }
  f.push(Array.from({ length: n }, (_, j) => n - 1 - j), Array.from({ length: n }, (_, j) => (rows.length - 1) * n + j));
  return outward({ v, f });
}
/** A round cord along a line. */
export function cord(path: V3[], r: number, sides = 6): Mesh {
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let u: V3 | null = null;
  return loft(path.map((p, i) => {
    const t = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)])), ref: V3 = u ?? (Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]), w = unit(cross(t, ref)); u = unit(cross(w, t));
    return Array.from({ length: sides }, (_, k): V3 => { const a = (k / sides) * 2 * Math.PI, c = Math.cos(a) * r, s = Math.sin(a) * r; return [p[0] + u![0] * c + w[0] * s, p[1] + u![1] * c + w[1] * s, p[2] + u![2] * c + w[2] * s]; });
  }));
}
/** A stuffed cushion, thick in the middle and pinched at the seams. Stands in the x-y plane, centred. */
export function pillow(w: number, h: number, t: number, n = 8): Mesh {
  const v: V3[] = [], f: number[][] = [], front: number[][] = [], back: number[][] = [];
  for (let j = 0; j <= n; j++) { front.push([]); back.push([]); for (let i = 0; i <= n; i++) {
    const u = -Math.cos((i / n) * Math.PI), q = -Math.cos((j / n) * Math.PI), z = (t / 2) * Math.pow(Math.max(0, (1 - u * u) * (1 - q * q)), 0.42), x = (w / 2) * u * (1 - 0.05 * (1 - q * q)), y = (h / 2) * q * (1 - 0.05 * (1 - u * u));
    front[j].push(v.push([x, y, z]) - 1); back[j].push(i % n && j % n ? v.push([x, y, -z]) - 1 : front[j][i]);
  } }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f.push([front[j][i], front[j][i + 1], front[j + 1][i + 1]], [front[j][i], front[j + 1][i + 1], front[j + 1][i]], [back[j][i], back[j + 1][i + 1], back[j][i + 1]], [back[j][i], back[j + 1][i], back[j + 1][i + 1]]);
  return outward({ v, f });
}

// Line drawings straight from the parts, with exact hidden-line removal: each edge is clipped against
// every face in front of it. No picture is traced, so a line can't be in the wrong place.
import { type Design, type Part, type V3, boxOf } from "./model";
import { type Edge, type Face, solid, trim } from "./solids";
import { sliceX, strips } from "./mesh";

export type P2 = [number, number];
export type Tag = "CUSHION" | "PIPING" | "PLINTH";
export type Line = { pts: P2[]; circle?: { c: P2; r: number }; tag?: Tag };
const tagOf = (p: Part): Tag | undefined => (p.wires ? "PIPING" : p.mat === "cushion" ? "CUSHION" : /\b(legs?|foot|feet|plinth|glide)\b/i.test(`${p.id} ${p.name}`) ? "PLINTH" : undefined);
export type Cut = { part: Part; rings: P2[][] };
export type Drawing = { lines: Line[]; cuts: Cut[]; box: { x0: number; x1: number; y0: number; y1: number } };
export type ViewName = "front" | "side" | "top" | "iso" | "section" | "rear";
type Basis = { u: V3; v: V3; w: V3 };
const s2 = Math.SQRT1_2, s6 = 1 / Math.sqrt(6), s3 = 1 / Math.sqrt(3);
/** u is right, v is up, w points at the viewer. Third-angle: the side view is from the right. */
export const VIEW: Record<ViewName, Basis> = {
  rear: { u: [-1, 0, 0], v: [0, 1, 0], w: [0, 0, -1] },
  front: { u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] }, side: { u: [0, 0, -1], v: [0, 1, 0], w: [1, 0, 0] }, section: { u: [0, 0, -1], v: [0, 1, 0], w: [1, 0, 0] },
  top: { u: [1, 0, 0], v: [0, 0, -1], w: [0, 1, 0] }, iso: { u: [s2, 0, -s2], v: [-s6, 2 * s6, -s6], w: [s3, s3, s3] },
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const EPS = 0.4;

type Occ = { poly: P2[]; a: number; b: number; c: number; x0: number; x1: number; y0: number; y1: number };
function occluder(pts: V3[], n: V3, B: Basis): Occ | null {
  const nw = dot(n, B.w); if (nw < 1e-4 || pts.length < 3) return null;
  const poly = pts.map((p): P2 => [dot(p, B.u), dot(p, B.v)]), d = dot(pts[0], n), xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  // depth over the page: w = (d - x·(n·u) - y·(n·v)) / (n·w)
  let area = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; });
  return { poly: area < 0 ? [...poly].reverse() : poly, a: -dot(n, B.u) / nw, b: -dot(n, B.v) / nw, c: d / nw, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
/** Part of segment p→q strictly inside a convex polygon, as [t0, t1]. */
function inside(p: P2, q: P2, poly: P2[]): [number, number] | null {
  let t0 = 0, t1 = 1; const dx = q[0] - p[0], dy = q[1] - p[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey); if (l < 1e-6) continue;
    const s = (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / l - 0.05, m = (ex * dy - ey * dx) / l;
    if (Math.abs(m) < 1e-9) { if (s < 0) return null; } else if (m > 0) t0 = Math.max(t0, -s / m); else t1 = Math.min(t1, -s / m);
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

/** Join overlapping horizontal and vertical lines so the CAD file has one clean line, not a stack. */
type Seg = [P2, P2, Tag?];
function tidy(all: Seg[]): Line[] {
  const taken = new Map<string, [number, number][]>(), seen = new Set<string>();
  // where two parts share a line it is drawn once, for the more particular of the two
  return (["PIPING", "CUSHION", "PLINTH", undefined] as const).flatMap((t) => { const mine = all.filter((q) => q[2] === t); return mine.length ? merge(mine, taken, seen).map((l) => (t ? { ...l, tag: t } : l)) : []; });
}
function merge(segs: Seg[], taken: Map<string, [number, number][]>, seen: Set<string>): Line[] {
  const rows = new Map<string, [number, number][]>(), rest = new Map<string, [P2, P2]>(), out: Line[] = [], r = (v: number) => Math.round(v * 20) / 20;
  for (const [a, b] of segs) {
    if (Math.abs(a[1] - b[1]) < 0.05) { const k = `h${r(a[1])}`; (rows.get(k) ?? rows.set(k, []).get(k)!).push([Math.min(a[0], b[0]), Math.max(a[0], b[0])]); }
    else if (Math.abs(a[0] - b[0]) < 0.05) { const k = `v${r(a[0])}`; (rows.get(k) ?? rows.set(k, []).get(k)!).push([Math.min(a[1], b[1]), Math.max(a[1], b[1])]); }
    else { const k = [a, b].map((p) => p.map(r).join()).sort().join("|"); if (!seen.has(k)) { seen.add(k); rest.set(k, [a, b]); } }
  }
  for (const [k, list] of rows) {
    list.sort((a, b) => a[0] - b[0]); const at = Number(k.slice(1)), m: [number, number][] = [];
    for (const s of list) { const l = m[m.length - 1]; if (l && s[0] <= l[1] + 0.1) l[1] = Math.max(l[1], s[1]); else m.push([...s]); }
    let open = m; for (const [x, y] of taken.get(k) ?? []) open = open.flatMap(([a, b]): [number, number][] => (y <= a || x >= b ? [[a, b]] : [[a, x], [y, b]].filter((q): q is [number, number] => q[1] - q[0] > 0.3))); taken.set(k, [...(taken.get(k) ?? []), ...m]);
    for (const [a, b] of open) if (b - a > 0.3) out.push({ pts: k[0] === "h" ? [[a, at], [b, at]] : [[at, a], [at, b]] });
  }
  // chain the short pieces of a curve into one polyline
  const left = [...rest.values()], key = (p: P2) => `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`, by = new Map<string, number[]>(), used = new Set<number>();
  left.forEach((s, i) => s.forEach((p) => { const k = key(p); (by.get(k) ?? by.set(k, []).get(k)!).push(i); }));
  const turn = (a: P2, b: P2, c: P2) => { const d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); return Math.min(d, 2 * Math.PI - d); };
  left.forEach((s, i) => {
    if (used.has(i)) return; used.add(i); const pts: P2[] = [s[0], s[1]];
    for (let dir = 0; dir < 2; dir++) { for (;;) { const end = pts[pts.length - 1], prev = pts[pts.length - 2]; const j = (by.get(key(end)) ?? []).find((q) => { if (used.has(q)) return false; const o = key(left[q][0]) === key(end) ? left[q][1] : left[q][0]; return turn(prev, end, o) < 0.6; }); if (j === undefined) break; used.add(j); pts.push(key(left[j][0]) === key(end) ? left[j][1] : left[j][0]); } pts.reverse(); }
    out.push({ pts });
  });
  return out;
}

export function draw(d: Design, view: ViewName, o: { parts?: Part[]; explode?: number } = {}): Drawing {
  const B = VIEW[view], parts = (o.parts ?? d.parts.filter((p) => !p.loose)), cx = d.sectionX, sect = view === "section";
  const occ: Occ[] = [], work: { e: Edge; faces: Face[]; t?: Tag }[] = [], cuts: Cut[] = [], done: Seg[] = [], circles: Line[] = [];
  for (const p of parts) for (const at0 of p.at) {
    const at: V3 = o.explode ? [at0[0] + p.explode[0] * o.explode * (at0[0] < -1 && p.explode[0] ? -1 : 1), at0[1] + p.explode[1] * o.explode, at0[2] + p.explode[2] * o.explode] : at0;
    let q = p, a = at; const b = boxOf(p, at);
    if (p.mesh) {
      if (sect && b.x0 >= cx - 0.01) continue;
      let s = solid(p, at);
      if (sect && b.x1 > cx + 0.01) { if (!p.wires) { const rings = sliceX(p.mesh, at, cx); if (rings.length) cuts.push({ part: p, rings }); for (const t of strips(rings)) { const f = occluder(t.map(([u, v]): V3 => [cx, v, -u]), [1, 0, 0], B); if (f) occ.push(f); } } s = trim(s, cx); }
      if (!p.wires) for (const f of s.faces) { const x = occluder(f.pts, f.n, B); if (x) occ.push(x); }
      for (const e of s.edges) work.push({ e, faces: s.faces, t: tagOf(p) }); continue;
    }
    if (sect) {
      if (b.x0 >= cx - 0.01) continue;
      if (b.x1 > cx + 0.01) {
        const rings = cutRings(p, at, cx); if (rings.length) cuts.push({ part: p, rings });
        if (p.shape === "box" || p.shape === "soft") { q = { ...p, size: [cx - b.x0, p.size[1], p.size[2]] }; a = [(cx + b.x0) / 2, at[1], at[2]]; }
        else { for (const s of slabs(p, at, cx)) { const f = occluder(s, [1, 0, 0], B); if (f) occ.push(f); } continue; }
      }
    }
    const s = solid(q, a);
    for (const f of s.faces) { const x = occluder(f.pts, f.n, B); if (x) occ.push(x); }
    for (const e of s.edges) work.push({ e, faces: s.faces, t: tagOf(p) });
    if (view === "top" && p.shape === "round" && p.axis !== "x") { /* whole circles are recovered below */ }
  }
  const ringSeen = new Map<string, { n: number; pts: P2[]; c?: P2; t?: Tag }>();
  for (const { e, faces, t: tag } of work) {
    const fr = e.f.map((i) => dot(faces[i].n, B.w) > 1e-4), any = fr.some(Boolean);
    if (!e.wire && (!any || (!e.sharp && fr.every(Boolean) && e.f.length > 1))) continue;
    const p: P2 = [dot(e.a, B.u), dot(e.a, B.v)], q: P2 = [dot(e.b, B.u), dot(e.b, B.v)], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.2) continue;
    const wa = dot(e.a, B.w), wb = dot(e.b, B.w), hid: [number, number][] = [], x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
    for (const c of occ) {
      if (c.x1 <= x0 || c.x0 >= x1 + 0.001 && c.x0 > x1 || c.y1 <= y0 || c.y0 > y1) continue;
      const t = inside(p, q, c.poly); if (!t) continue;
      const g = (k: number) => c.a * (p[0] + (q[0] - p[0]) * k) + c.b * (p[1] + (q[1] - p[1]) * k) + c.c - (wa + (wb - wa) * k) - (e.wire ? 9 : EPS);
      const g0 = g(t[0]), g1 = g(t[1]); if (g0 <= 0 && g1 <= 0) continue;
      const m = g0 === g1 ? t[0] : t[0] + ((t[1] - t[0]) * g0) / (g0 - g1);
      hid.push(g0 > 0 && g1 > 0 ? t : g0 > 0 ? [t[0], m] : [m, t[1]]);
    }
    hid.sort((a, b) => a[0] - b[0]); let at = 0; const at2 = (k: number): P2 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], vis: [number, number][] = [];
    for (const [a, b] of hid) { if (a > at) vis.push([at, a]); at = Math.max(at, b); } if (at < 1) vis.push([at, 1]);
    const least = faces.length > 60 ? 4 : 0.3, keep = vis.filter(([a, b]) => (b - a) * L > least || (a === 0 && b === 1));
    if (view === "top" && e.ring !== undefined && keep.length === 1 && keep[0][0] === 0 && keep[0][1] === 1) {
      // collect this ring; a full one becomes a true circle
      const r = ringKey(faces, e); const g = ringSeen.get(r) ?? ringSeen.set(r, { n: 0, pts: [], t: tag }).get(r)!; g.n++; g.pts.push(p, q); continue;
    }
    for (const [a, b] of keep) done.push([at2(a), at2(b), tag]);
  }
  for (const g of ringSeen.values()) {
    if (g.n === 32) { const c: P2 = [g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length, g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length], r = Math.hypot(g.pts[0][0] - c[0], g.pts[0][1] - c[1]); if (!circles.some((k) => Math.abs(k.circle!.r - r) < 0.2 && Math.hypot(k.circle!.c[0] - c[0], k.circle!.c[1] - c[1]) < 0.2)) circles.push({ pts: g.pts, circle: { c, r } }); }
    else for (let i = 0; i < g.pts.length; i += 2) done.push([g.pts[i], g.pts[i + 1], g.t]);
  }
  const lines = [...tidy(done), ...circles], pts = [...lines.flatMap((l) => l.pts), ...cuts.flatMap((c) => c.rings.flat())], box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const [x, y] of pts) { box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y); }
  return { lines, cuts, box };
}
/** A point on each part that can really be seen in the exploded view, for its number balloon. */
export function anchors(d: Design, explode: number): Map<number, P2> {
  const B = VIEW.iso, occ: (Occ & { no: number })[] = [], cand: { no: number; p: P2; w: number }[] = [], out = new Map<number, P2>();
  for (const p of d.parts.filter((q) => !q.loose)) for (const a of p.at) {
    const at: V3 = [a[0] + p.explode[0] * explode * (a[0] < -1 && p.explode[0] ? -1 : 1), a[1] + p.explode[1] * explode, a[2] + p.explode[2] * explode];
    const all = solid(p, at).faces, every = p.mesh ? Math.max(1, Math.floor(all.length / 60)) : 1;
    for (const [fi, f] of all.entries()) {
      const o = occluder(f.pts, f.n, B); if (!o) continue; if (!p.wires) occ.push({ ...o, no: p.no }); if (fi % every) continue;
      const c = f.pts.reduce((s, q): V3 => [s[0] + q[0] / f.pts.length, s[1] + q[1] / f.pts.length, s[2] + q[2] / f.pts.length], [0, 0, 0] as V3);
      for (const k of [0, 0.5, 0.85]) for (const q of k ? f.pts.slice(0, 4) : [c]) { const m: V3 = [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k, c[2] + (q[2] - c[2]) * k]; cand.push({ no: p.no, p: [dot(m, B.u), dot(m, B.v)], w: dot(m, B.w) }); }
    }
  }
  const within = (p: P2, poly: P2[]) => poly.every((a, i) => { const b = poly[(i + 1) % poly.length]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -0.01; });
  for (const c of cand) {
    if (out.has(c.no)) continue;
    if (!occ.some((o) => c.p[0] > o.x0 && c.p[0] < o.x1 && c.p[1] > o.y0 && c.p[1] < o.y1 && o.a * c.p[0] + o.b * c.p[1] + o.c > c.w + 1 && within(c.p, o.poly))) out.set(c.no, c.p);
  }
  for (const c of cand) if (!out.has(c.no)) out.set(c.no, c.p);
  return out;
}
const ids = new WeakMap<Face[], number>(); let next = 0;
const ringKey = (f: Face[], e: Edge) => { if (!ids.has(f)) ids.set(f, next++); return `${ids.get(f)}:${e.ring}`; };

/** Outline of a part where the section plane x = cx cuts it, on the section page (u = -z, v = y). */
function cutRings(p: Part, at: V3, cx: number): P2[][] {
  const [, h, d] = p.size, dx = cx - at[0], y = at[1] - h / 2, U = -at[2];
  if (p.shape === "box" || p.shape === "soft") return [[[U - d / 2, y], [U + d / 2, y], [U + d / 2, y + h], [U - d / 2, y + h]]];
  if (p.shape === "taper") { const t = p.tip ?? 1, X = p.size[0] / 2; if (Math.abs(dx) >= X * t) return []; return [[[U - (d / 2) * t, y], [U + (d / 2) * t, y], [U + d / 2, y + h], [U - d / 2, y + h]]]; }
  if (p.axis === "x") { const r = d / 2; return [Array.from({ length: 24 }, (_, i): P2 => [U + r * Math.cos((i / 24) * 2 * Math.PI), at[1] + r * Math.sin((i / 24) * 2 * Math.PI)])]; }
  const half = (inset: number) => p.profile!.map(([r, q]): P2 => { const k = r - inset; return [k > Math.abs(dx) ? Math.sqrt(k * k - dx * dx) : 0, y + q]; });
  const ring = (a: P2[]) => [...a.map(([r, q]): P2 => [U + r, q]), ...[...a].reverse().map(([r, q]): P2 => [U - r, q])];
  const o = half(0); if (o.every(([r]) => r === 0)) return [];
  return p.wall ? [ring(o), ring(half(p.wall))] : [ring(o)];
}
/** The same cut as flat strips, to hide what lies behind it. */
function slabs(p: Part, at: V3, cx: number): V3[][] {
  const r = cutRings({ ...p, wall: undefined }, at, cx)[0]; if (!r) return [];
  const n = r.length / 2, out: V3[][] = [];
  for (let i = 1; i < n; i++) { const a = r[i - 1], b = r[i], c = r[r.length - 1 - i], d = r[r.length - i]; if (Math.abs(b[1] - a[1]) > 0.01) out.push([a, b, c, d].map(([u, v]): V3 => [cx, v, -u])); }
  return p.shape === "taper" ? [r.map(([u, v]): V3 => [cx, v, -u])] : out;
}
export const project = (view: ViewName, p: V3): P2 => [dot(p, VIEW[view].u), dot(p, VIEW[view].v)];

/** Hatch lines inside one or more rings (even-odd), at an angle and spacing in the rings' own units. */
export function hatch(rings: P2[][], angle: number, gap: number): [P2, P2][] {
  const c = Math.cos(angle), s = Math.sin(angle), rot = rings.map((r) => r.map(([x, y]): P2 => [x * c + y * s, -x * s + y * c])), ys = rot.flat().map((p) => p[1]), out: [P2, P2][] = [];
  for (let y = Math.ceil(Math.min(...ys) / gap) * gap + gap * 0.01; y < Math.max(...ys); y += gap) {
    const xs: number[] = [];
    for (const r of rot) r.forEach((a, i) => { const b = r[(i + 1) % r.length]; if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])); });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > gap * 0.15) out.push([[xs[i] * c - y * s, xs[i] * s + y * c], [xs[i + 1] * c - y * s, xs[i + 1] * s + y * c]]);
  }
  return out;
}

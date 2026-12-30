// Any piece of furniture, described as a list of parts. The AI writes this description from a photo; nothing in it is
// trusted until it has been cleaned here and turned into exact solids. There is no template behind it.
// Millimetres. x = left to right, y = up from the floor, z = back to front.
import { ShapeUtils, Vector2 } from "three";
import { join, loft, meshBox, outward, pillow, type Mesh } from "./mesh";
import type { MatId, V3 } from "./model";

export const KINDS = ["side-table", "coffee-table", "dining-table", "desk", "console", "bedside", "chair", "armchair", "sofa", "stool", "bench", "ottoman", "bed", "tv-unit", "cabinet", "wardrobe", "shelf", "mandir", "lamp", "mirror", "other"] as const;
export const SHAPES = ["box", "slab", "soft", "cylinder", "turned", "cut-top", "cut-front", "cut-side", "leg", "tube", "pillow"] as const;
export const STUFF = ["plywood", "mdf", "hardwood", "stone", "glass", "brass", "steel", "stainless", "aluminium", "upholstery", "cushion", "cladding", "cane", "acrylic", "cast", "hardware"] as const;
export const LOOKS = ["plain", "wood", "weave", "boucle", "velvet", "linen", "leather", "crocodile", "shagreen", "stripes", "veins", "speckle", "cane", "brushed", "print", "glass"] as const;
export const SHINES = ["matt", "satin", "gloss", "mirror"] as const;
export const HOWS = ["screw", "bolt", "dowel", "mortise", "glue", "weld", "plate", "staple", "hinge", "runner", "peg", "loose"] as const;

export type Finish = { id: string; name: string; look: (typeof LOOKS)[number]; colour: string; colour2: string; shine: (typeof SHINES)[number] };
export type Piece = {
  id: string; name: string; shape: (typeof SHAPES)[number]; material: (typeof STUFF)[number]; finish: string;
  w: number; h: number; d: number;
  /** Corner radius, or the section radius of a round tube. */
  r: number;
  /** Wall thickness of a hollow cylinder or turned part. */
  wall: number;
  points: number[][]; holes: number[][][]; smooth: boolean;
  /** One entry for each copy: x, y of its underside, z, turn in degrees. */
  at: number[][];
  mirror: "none" | "x" | "z" | "xz"; around: number; lean: number; roll: number;
  hidden: boolean;
};
export type Joint = { a: string; b: string; how: (typeof HOWS)[number]; note: string };
export type Spec = { kind: (typeof KINDS)[number]; name: string; seen: string; finishes: Finish[]; parts: Piece[]; joints: Joint[]; notes: string[] };

// ------------------------------------------------------------------ cleaning
const one = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const num = (v: unknown, lo: number, hi: number, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n)) * 10) / 10 : d; };
const txt = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
/** Some AIs leave out the # or add a space, so both are accepted. */
const hex = (v: unknown, d: string) => { const m = /^\s*#?([0-9a-f]{6})\s*$/i.exec(String(v)); return m ? `#${m[1].toUpperCase()}` : d; };
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const key = (v: unknown, i: number, p: string) => txt(v, 30).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `${p}${i + 1}`;
const NEED: Partial<Record<Piece["shape"], [number, number]>> = { turned: [2, 2], "cut-top": [3, 2], "cut-front": [3, 2], "cut-side": [3, 2], leg: [2, 5], tube: [2, 3] };
const BOARD = [18, 12, 6];

/** Whatever was sent, return a description that can be built, or null when there is nothing to build. */
export function tidy(raw: unknown): Spec | null {
  const q = (raw ?? {}) as Record<string, unknown>, ids = new Set<string>(), fins: Finish[] = [];
  for (const [i, v] of arr(q.finishes).slice(0, 10).entries()) { const f = (v ?? {}) as Record<string, unknown>, id = key(f.id, i, "finish"); if (fins.some((x) => x.id === id)) continue; const colour = hex(f.colour, "#B9A88F"); fins.push({ id, name: txt(f.name, 40) || "Finish", look: one(f.look, LOOKS, "plain"), colour, colour2: hex(f.colour2, colour), shine: one(f.shine, SHINES, "satin") }); }
  if (!fins.length) fins.push({ id: "finish", name: "Finish", look: "plain", colour: "#B9A88F", colour2: "#B9A88F", shine: "satin" });
  const parts: Piece[] = [];
  for (const [i, v] of arr(q.parts).slice(0, 48).entries()) {
    const p = (v ?? {}) as Record<string, unknown>, shape = one(p.shape, SHAPES, "box"), need = NEED[shape], want = shape === "leg" ? 6 : 0;
    const row = (r: unknown, n: number) => { const a = arr(r).slice(0, Math.max(n, want)).map((c) => num(c, -4000, 4000)); while (want && a.length >= n && a.length < want) a.push(0); return a; };
    const points = need ? arr(p.points).slice(0, 80).map((r) => row(r, need[1])).filter((r) => r.length >= need[1]) : []; if (need && points.length < need[0]) continue;
    let id = key(p.id, i, "part"); while (ids.has(id)) id += "-2"; ids.add(id);
    const s: Piece = { id, name: txt(p.name, 40) || "Part", shape, material: one(p.material, STUFF, "hardwood"), finish: fins.some((f) => f.id === p.finish) ? String(p.finish) : fins.find((f) => f.id === key(p.finish, 0, ""))?.id ?? fins[0].id,
      w: num(p.w, 0, 4000), h: num(p.h, 0, 3500), d: num(p.d, 0, 4000), r: num(p.r, 0, 1000), wall: num(p.wall, 0, 300), points, holes: arr(p.holes).slice(0, 12).map((o) => arr(o).slice(0, 60).map((r) => row(r, 2)).filter((r) => r.length >= 2)).filter((o) => o.length > 2), smooth: p.smooth === true,
      at: arr(p.at).slice(0, 60).map((r) => { const a = arr(r).map((c) => num(c, -4000, 4000)); return [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0]; }), mirror: one(p.mirror, ["none", "x", "z", "xz"] as const, "none"), around: Math.round(num(p.around, 1, 48, 1)), lean: num(p.lean, -80, 80), roll: num(p.roll, -80, 80), hidden: p.hidden === true };
    if (!s.at.length) s.at = [[0, 0, 0, 0]];
    const sides: ("w" | "h" | "d")[] = shape === "turned" || shape === "leg" ? [] : shape === "tube" ? (s.r ? [] : ["w", "d"]) : shape === "cut-top" ? ["h"] : shape === "cut-front" ? ["d"] : shape === "cut-side" ? ["w"] : shape === "cylinder" ? ["w", "h"] : ["w", "h", "d"];
    if (sides.some((k) => s[k] < 0.5)) continue; if (shape === "cylinder" && s.d < 0.5) s.d = s.w;
    // boards come in fixed thicknesses, so a near miss means the real one
    if (s.material === "plywood" || s.material === "mdf") { const thin = [...sides].sort((a, b) => s[a] - s[b])[0], t = thin && BOARD.find((b) => Math.abs(s[thin] - b) <= 1.6); if (t) s[thin] = t; }
    parts.push(s);
  }
  if (!parts.length) return null;
  const joints = arr(q.joints).slice(0, 12).flatMap((v): Joint[] => { const j = (v ?? {}) as Record<string, unknown>, a = key(j.a, 0, ""), b = key(j.b, 0, ""); return a !== b && ids.has(a) && ids.has(b) ? [{ a, b, how: one(j.how, HOWS, "screw"), note: txt(j.note, 70) }] : []; });
  return { kind: one(q.kind, KINDS, "other"), name: txt(q.name, 50) || "Custom piece", seen: txt(q.seen, 240), finishes: fins.filter((f) => parts.some((p) => p.finish === f.id)), parts, joints, notes: arr(q.notes).slice(0, 6).map((n) => txt(n, 140)).filter(Boolean) };
}

// ------------------------------------------------------------------ solids, standing on y = 0
type P2 = [number, number];
const SEG = 40, rad = (a: number) => (a * Math.PI) / 180;
/** A smooth line through the given points. */
function curve(p: number[][], closed: boolean, n = 5): number[][] {
  if (p.length < 3) return p; const g = (i: number) => (closed ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))]), out: number[][] = [], last = closed ? p.length : p.length - 1;
  for (let i = 0; i < last; i++) { const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; for (let k = 0; k < n; k++) { const t = k / n; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } }
  if (!closed) out.push(p[p.length - 1]); return out;
}
const oval = (w: number, d: number, n = SEG): P2[] => Array.from({ length: n }, (_, i): P2 => [(w / 2) * Math.cos((i / n) * 2 * Math.PI), (d / 2) * Math.sin((i / n) * 2 * Math.PI)]);
const roundRect = (w: number, d: number, r: number, n = 5): P2[] => { const q = Math.max(0.2, Math.min(r, w / 2 - 0.1, d / 2 - 0.1)); return ([[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]] as const).flatMap(([sx, sz, a]) => Array.from({ length: n + 1 }, (_, i): P2 => [sx * (w / 2 - q) + q * Math.cos(rad(a + (i / n) * 90)), sz * (d / 2 - q) + q * Math.sin(rad(a + (i / n) * 90))])); };
/** Pull an outline up through a thickness. `put` says which way the outline faces. */
function extrude(ring: P2[], holes: P2[][], t: number, put: (u: number, v: number, k: number) => V3): Mesh {
  const vec = (r: P2[]) => r.map(([a, b]) => new Vector2(a, b)), all = [ring, ...holes].map((r, i) => (ShapeUtils.isClockWise(vec(r)) === (i === 0) ? [...r].reverse() : r)), flat = all.flat(), n = flat.length, tri = ShapeUtils.triangulateShape(vec(all[0]), all.slice(1).map(vec));
  const v = [...flat.map(([a, b]) => put(a, b, 0)), ...flat.map(([a, b]) => put(a, b, t))], f: number[][] = tri.flatMap(([a, b, c]) => [[c, b, a], [a + n, b + n, c + n]]);
  let o = 0; for (const r of all) { for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; f.push([o + i, o + j, o + j + n, o + i + n]); } o += r.length; }
  return outward({ v, f });
}
const clean = (r: number[][]): P2[] => { const o = r.map((p): P2 => [p[0], p[1]]); return o.filter((p, i) => { const q = o[(i + 1) % o.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.3; }); };
/** A padded block with every edge rounded. */
function soft(w: number, h: number, d: number, r: number): Mesh {
  const q = Math.min(r || 25, w / 2 - 1, d / 2 - 1, h / 2 - 0.5), a = [0, 22.5, 45, 67.5, 90], row = (i: number, y: number): V3[] => roundRect(w - 2 * i, d - 2 * i, Math.max(1, q * 1.2 - i), 4).map(([x, z]): V3 => [x, y, z]);
  return loft([...a.map((k) => row(q * (1 - Math.sin(rad(k))), q * (1 - Math.cos(rad(k))))), ...[...a].reverse().map((k) => row(q * (1 - Math.sin(rad(k))), h - q * (1 - Math.cos(rad(k)))))]);
}
/** A bar bent along a line, with true mitres at the corners. A line that ends where it began becomes a closed ring. */
function sweep(path: V3[], section: P2[]): Mesh {
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ps = path.filter((p, i) => !i || Math.hypot(...sub(p, path[i - 1])) > 0.5), ring = ps.length > 3 && Math.hypot(...sub(ps[0], ps[ps.length - 1])) < 1; if (ring) ps.pop(); const n = ps.length, m = section.length, dir = (i: number) => unit(sub(ps[(i + 1) % n], ps[(i + n) % n]));
  let u: V3 | null = null; const v: V3[] = [];
  ps.forEach((p, i) => {
    const t0 = ring || i ? dir(i - 1 < 0 ? n - 1 : i - 1) : dir(0), t1 = ring || i < n - 1 ? dir(i) : t0, t = unit([t0[0] + t1[0], t0[1] + t1[1], t0[2] + t1[2]]);
    const ref: V3 = u ?? (Math.abs(t0[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]), w = unit(cross(t0, ref)), up = unit(cross(w, t0)); u = up; const k = Math.max(0.35, dot(t0, t));
    for (const [a, b] of section) { const q: V3 = [w[0] * a + up[0] * b, w[1] * a + up[1] * b, w[2] * a + up[2] * b], s = dot(q, t) / k; v.push([p[0] + q[0] - t0[0] * s, p[1] + q[1] - t0[1] * s, p[2] + q[2] - t0[2] * s]); }
    const s = dot(up, t) / k; u = unit(sub(up, [t0[0] * s, t0[1] * s, t0[2] * s]));
  });
  const f: number[][] = []; for (let i = 0; i < (ring ? n : n - 1); i++) for (let j = 0; j < m; j++) { const a = i * m, b = ((i + 1) % n) * m, k = (j + 1) % m; f.push([a + j, a + k, b + k, b + j]); }
  if (!ring) f.push(Array.from({ length: m }, (_, j) => m - 1 - j), Array.from({ length: m }, (_, j) => (n - 1) * m + j));
  return outward({ v, f });
}
type Local = { k: "box"; s: V3 } | { k: "round"; prof: P2[]; wall: number } | { k: "mesh"; m: Mesh };
/** The part before it is placed, and the blank it is made from. */
function local(p: Piece): { g: Local; cut: V3 } {
  const mesh = (m: Mesh, cut?: V3) => { const { lo, hi } = meshBox(m.v); return { g: { k: "mesh" as const, m }, cut: cut ?? ([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] as V3) }; }, line = (r: number[][], closed: boolean) => (p.smooth ? curve(r, closed) : r);
  switch (p.shape) {
    case "box": return { g: { k: "box", s: [p.w, p.h, p.d] }, cut: [p.w, p.h, p.d] };
    case "slab": return mesh(extrude(clean(roundRect(p.w, p.d, p.r)), [], p.h, (u, v, k) => [u, k, v]));
    case "soft": return mesh(soft(p.w, p.h, p.d, p.r));
    case "cylinder": if (p.wall > 0 && p.wall < Math.min(p.w, p.d) / 2 - 0.5) return mesh(extrude(oval(p.w, p.d), [oval(p.w - 2 * p.wall, p.d - 2 * p.wall)], p.h, (u, v, k) => [u, k, v])); return Math.abs(p.w - p.d) > 0.5 ? mesh(extrude(oval(p.w, p.d), [], p.h, (u, v, k) => [u, k, v])) : { g: { k: "round", prof: [[p.w / 2, 0], [p.w / 2, p.h]], wall: 0 }, cut: [p.w, p.h, p.w] };
    case "turned": { const rows = line(p.points.map((q) => [Math.max(0.5, q[0]), q[1]]), false).map((q): P2 => [Math.max(0.5, q[0]), q[1]]), up = rows[0][1] > rows[rows.length - 1][1] ? rows.reverse() : rows, y0 = up[0][1], prof: P2[] = []; for (const [r, y] of up) { const t = y - y0, l = prof[prof.length - 1]; prof.push([Math.round(r * 10) / 10, Math.round((l ? Math.max(l[1] + 0.1, t) : 0) * 10) / 10]); } const R = Math.max(...prof.map((q) => q[0])); return { g: { k: "round", prof, wall: p.wall > 0 && p.wall < R - 1 ? p.wall : 0 }, cut: [2 * R, prof[prof.length - 1][1], 2 * R] }; }
    case "cut-top": case "cut-front": case "cut-side": { const ring = clean(line(p.points, true)), t = p.shape === "cut-top" ? p.h : p.shape === "cut-front" ? p.d : p.w, holes = p.holes.map((h) => clean(line(h, true))), put = p.shape === "cut-top" ? (u: number, v: number, k: number): V3 => [u, k, v] : p.shape === "cut-front" ? (u: number, v: number, k: number): V3 => [u, v, k - t / 2] : (u: number, v: number, k: number): V3 => [k - t / 2, v, u]; return mesh(extrude(ring, holes, t, put)); }
    // each row is height, centre x, centre z, width, depth, turn
    case "leg": { const rows = line([...p.points].sort((a, b) => a[0] - b[0]), false), m = loft(rows.map(([y, cx, cz, w, d, a]) => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)), W = Math.max(1, w), D = Math.max(1, d); return (p.r > 0 ? oval(W, D, 16) : ([[W / 2, D / 2], [-W / 2, D / 2], [-W / 2, -D / 2], [W / 2, -D / 2]] as P2[])).map(([u, v]): V3 => [cx + u * c + v * s, y, cz + v * c - u * s]); })), ys = rows.map((r) => r[0]); return mesh(m, [Math.max(...rows.map((r) => r[3])), ys[ys.length - 1] - ys[0], Math.max(...rows.map((r) => r[4]))]); }
    case "tube": { const path = line(p.points, false).map((q): V3 => [q[0], q[1], q[2]]), len = path.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - path[i][0], b[1] - path[i][1], b[2] - path[i][2]), 0), m = sweep(path, p.r > 0 ? oval(2 * p.r, 2 * p.r, 12) : [[p.w / 2, p.d / 2], [-p.w / 2, p.d / 2], [-p.w / 2, -p.d / 2], [p.w / 2, -p.d / 2]]); return mesh(m, p.r > 0 ? [2 * p.r, len, 2 * p.r] : [p.w, len, p.d]); }
    case "pillow": { const m = pillow(p.w, p.h, p.d); return mesh({ v: m.v.map(([x, y, z]): V3 => [x, y + p.h / 2, z]), f: m.f }); }
  }
}

export type Solid1 = { k: "box"; lo: V3; hi: V3 } | { k: "round"; c: V3; prof: P2[]; wall: number } | { k: "mesh"; m: Mesh };
export type Made = { p: Piece; copies: Solid1[]; cut: V3 };
const span = (s: Solid1): { lo: V3; hi: V3 } => { if (s.k === "box") return s; if (s.k === "mesh") return meshBox(s.m.v); const R = Math.max(...s.prof.map((q) => q[0])); return { lo: [s.c[0] - R, s.c[1], s.c[2] - R], hi: [s.c[0] + R, s.c[1] + s.prof[s.prof.length - 1][1], s.c[2] + R] }; };
const spanAll = (l: Solid1[]) => { const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]; for (const s of l) { const b = span(s); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.lo[i]); hi[i] = Math.max(hi[i], b.hi[i]); } } return { lo, hi }; };

function place(p: Piece): Made {
  const { g, cut } = local(p), out: Solid1[] = [], flips: [number, number][] = [[1, 1], ...(p.mirror === "x" || p.mirror === "xz" ? [[-1, 1] as [number, number]] : []), ...(p.mirror === "z" || p.mirror === "xz" ? [[1, -1] as [number, number]] : []), ...(p.mirror === "xz" ? [[-1, -1] as [number, number]] : [])];
  const rot = (a: number, b: number, d: number): P2 => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [a * c + b * s, b * c - a * s]; };
  for (const [x, y, z, turn] of p.at) for (const [fx, fz] of flips) for (let k = 0; k < p.around; k++) {
    const spin = (360 / p.around) * k, move = (q: V3): V3 => { let [a, b, c] = q; if (p.lean) [b, c] = rot(b, c, p.lean); if (p.roll) [a, b] = rot(a, b, p.roll); if (turn) [a, c] = rot(a, c, turn); a = (a + x) * fx; c = (c + z) * fz; b += y; if (spin) [a, c] = rot(a, c, spin); return [a, b, c]; };
    const square = !p.lean && !p.roll && (turn + spin) % 90 === 0 && turn % 90 === 0;
    if (g.k === "round" && !p.lean && !p.roll) out.push({ k: "round", c: move([0, 0, 0]), prof: g.prof, wall: g.wall });
    else if (g.k === "box" && square) { const a = move([-g.s[0] / 2, 0, -g.s[2] / 2]), b = move([g.s[0] / 2, g.s[1], g.s[2] / 2]); out.push({ k: "box", lo: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], hi: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] }); }
    else { const m = g.k === "mesh" ? g.m : g.k === "box" ? extrude([[-g.s[0] / 2, -g.s[2] / 2], [g.s[0] / 2, -g.s[2] / 2], [g.s[0] / 2, g.s[2] / 2], [-g.s[0] / 2, g.s[2] / 2]], [], g.s[1], (u, v, t) => [u, t, v]) : loft(g.prof.map(([r, t]) => oval(2 * r, 2 * r, 24).map(([u, v]): V3 => [u, t, v]))); out.push({ k: "mesh", m: outward({ v: m.v.map(move), f: m.f }) }); }
  }
  // two copies in the same place are one part
  const seen = new Set<string>(); return { p, cut, copies: out.filter((s) => { const b = span(s), id = [...b.lo, ...b.hi].map((v) => Math.round(v)).join() + (s.k === "mesh" ? s.m.v.reduce((q, v) => q + Math.round(v[0] * v[2]), 0) : ""); if (seen.has(id)) return false; seen.add(id); return true; }) };
}

export type Whole = { made: Made[]; W: number; D: number; H: number; round: boolean };
const kept = new Map<string, Whole>();
/** Every part in its place, stood on the floor and centred, at the size the description gives. */
export function assemble(json: string, spec: Spec): Whole {
  const have = kept.get(json); if (have) return have;
  const made = spec.parts.map(place).filter((m) => m.copies.length), { lo, hi } = spanAll(made.flatMap((m) => m.copies)), off: V3 = [-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2], mv = (q: V3): V3 => [q[0] + off[0], q[1] + off[1], q[2] + off[2]];
  const moved = made.map((m) => ({ ...m, copies: m.copies.map((s): Solid1 => (s.k === "box" ? { k: "box", lo: mv(s.lo), hi: mv(s.hi) } : s.k === "round" ? { ...s, c: mv(s.c) } : { k: "mesh", m: { v: s.m.v.map(mv), f: s.m.f } })) }));
  const W = hi[0] - lo[0], D = hi[2] - lo[2], H = hi[1] - lo[1], round = Math.abs(W - D) < 2 && moved.some((m) => ["cylinder", "turned"].includes(m.p.shape) && m.copies.some((s) => { const b = span(s); return b.hi[0] - b.lo[0] > W * 0.97 && Math.abs(b.hi[0] + b.lo[0]) < 2; }));
  const w = { made: moved, W, D, H, round }; kept.set(json, w); if (kept.size > 20) kept.delete(kept.keys().next().value!); return w;
}

const THIN = 60;
/** Move an axis from one overall size to another. Boards, legs and rails keep their thickness, and only the open space between them stretches, so whatever touched still touches. */
function mapper(from: number, to: number, start: number, thin: P2[]): (v: number) => number {
  if (Math.abs(from - to) < 0.05) return (v) => v; const fixed: P2[] = [];
  for (const [a, b] of [...thin].sort((p, q) => p[0] - q[0])) { const l = fixed[fixed.length - 1]; if (l && a <= l[1] + 0.01) l[1] = Math.max(l[1], b); else fixed.push([a, b]); }
  const kept = fixed.reduce((q, [a, b]) => q + b - a, 0), begin = start ? (start * to) / from : 0; if (kept > Math.min(from, to) * 0.7) return (v) => (v * to) / from;
  const k = (to - kept) / (from - kept); return (v) => { let held = 0; for (const [a, b] of fixed) { if (v <= a) break; held += Math.min(v, b) - a; } return begin + held + (v - start - held) * k; };
}
export function resize(w: Whole, W: number, D: number, H: number): Made[] {
  if (Math.abs(W - w.W) + Math.abs(D - w.D) + Math.abs(H - w.H) < 0.1) return w.made;
  const spans = w.made.flatMap((m) => m.copies.map(span)), f = ([[w.W, W, -w.W / 2], [w.H, H, 0], [w.D, D, -w.D / 2]] as const).map(([a, b, s], i) => mapper(a, b, s, spans.flatMap((q): P2[] => (q.hi[i] - q.lo[i] <= THIN ? [[q.lo[i], q.hi[i]]] : []))));
  return w.made.map((m) => { let cut = m.cut; const copies = m.copies.map((s, n): Solid1 => {
    const b = span(s), q = [0, 1, 2].map((i): P2 => [f[i](b.lo[i]), f[i](b.hi[i])]); if (!n && m.p.shape !== "tube") cut = m.cut.map((v, i) => (v <= THIN ? v : (v * (q[i][1] - q[i][0])) / Math.max(1, b.hi[i] - b.lo[i]))) as V3;
    if (s.k === "box") return { k: "box", lo: [q[0][0], q[1][0], q[2][0]], hi: [q[0][1], q[1][1], q[2][1]] };
    if (s.k === "round") { const R = Math.max(...s.prof.map((p) => p[0])), mid = Math.hypot(s.c[0], s.c[2]) < 1, grow = Math.min(q[0][1] - q[0][0], q[2][1] - q[2][0]) / (2 * R); return { ...s, c: [(q[0][0] + q[0][1]) / 2, q[1][0], (q[2][0] + q[2][1]) / 2], prof: s.prof.map(([r, y]): P2 => [mid && w.round ? Math.max(0.3, f[0](r)) : r * grow, f[1](s.c[1] + y) - q[1][0]]) }; }
    return { k: "mesh", m: { v: s.m.v.map((v): V3 => [f[0](v[0]), f[1](v[1]), f[2](v[2])]), f: s.m.f } };
  }); return { p: m.p, copies, cut }; });
}
export { join, span };

/** Which stock a part is cut from. Boards only count as boards at a thickness that is sold. */
export function stock(p: Piece, cut: V3): MatId {
  const s = [...cut].sort((a, b) => a - b), t = BOARD.find((b) => Math.abs(b - s[0]) < 0.06), fits = s[2] <= 2430 && s[1] <= 1210;
  switch (p.material) {
    case "plywood": return t && fits ? (`ply${t}` as MatId) : "core"; case "mdf": return t && fits ? (`mdf${t}` as MatId) : "core";
    case "hardwood": return "timber"; case "steel": return "metal"; case "upholstery": return "cover"; case "hardware": return "bought"; default: return p.material;
  }
}

/** A leg or column described a little too long would poke up through the top it carries. Trim it to the underside of that top. */
export function trimUnderTops(s: Spec): Spec {
  const flat = s.parts.filter((p) => ["box", "cylinder"].includes(p.shape) && p.h > 0 && p.h <= 60 && !p.wall && !p.holes.length && p.at.length === 1 && Math.min(p.w, p.d) > p.h * 3);
  return { ...s, parts: s.parts.map((p) => {
    if (!["box", "cylinder"].includes(p.shape) || p.h <= 80 || p.holes.length) return p;
    const tops = flat.filter((t) => t.id !== p.id && p.at.every(([x, y, z, r]) => {
      const [tx, ty, tz, tr] = t.at[0], end = y + p.h, dx = Math.abs(x - tx), dz = Math.abs(z - tz); if (r || tr) return false;
      const covered = t.shape === "cylinder" ? Math.hypot(dx, dz) + Math.max(p.w, p.d) / 2 <= t.w / 2 : dx + p.w / 2 <= t.w / 2 && dz + p.d / 2 <= t.d / 2;
      return covered && y < ty - 40 && end > ty + 0.5 && end <= ty + t.h + 60;
    }));
    if (!tops.length) return p; const under = Math.min(...tops.map((t) => t.at[0][1])); return { ...p, h: Math.min(...p.at.map(([, y]) => under - y)) };
  }) };
}

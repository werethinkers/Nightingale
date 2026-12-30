// A design made from a description instead of a template: the same exact parts, dimensions, joints, checks and
// quantities as every other product, for whatever the photo showed.
import { meshBox, join } from "./mesh";
import { MATS, PALETTE, WOODS, fmt, qtyOf, boxOf, validate, type Design, type DimChain, type EnumDef, type Hardware, type NumDef, type Params, type Part, type Role, type Template, type V3 } from "./model";
import type { Detail, Shape } from "./details";
import { assemble, resize, stock, tidy, type Finish, type Joint, type Made, type Solid1, type Spec } from "./spec";

export const CUSTOM = "custom";
const specs = new Map<string, Spec | null>();
export function specOf(p: Params): Spec | null { const j = String(p.spec ?? ""); if (!specs.has(j)) { let v: Spec | null = null; try { v = tidy(JSON.parse(j)); } catch { /* not a description */ } specs.set(j, v); if (specs.size > 30) specs.delete(specs.keys().next().value!); } return specs.get(j) ?? null; }
/** The starting settings for a described piece. */
export function paramsOf(raw: unknown): Params | null { const s = tidy(raw); if (!s) return null; const spec = JSON.stringify(s), t = freeTemplate({ spec }); return t ? { ...t.base, ...Object.fromEntries(t.params.map((d) => [d.key, d.def])) } : null; }

const ROLE: Record<Finish["look"], Role> = { plain: "color", wood: "wood", weave: "color", boucle: "color", velvet: "color", linen: "color", leather: "color", crocodile: "color", shagreen: "color", stripes: "stone", veins: "stone", speckle: "stone", cane: "inside", brushed: "metal", print: "print", glass: "stone" };
const up = (h: string) => h.toUpperCase(), extra = (label: string, hex: string, ...w: string[]) => ({ v: hex, label, hex, words: [label.toLowerCase(), ...w] });
const COLOURS = [extra("Black", "#1D1C1B"), extra("White", "#F7F5F0"), extra("Orange", "#D9772B"), extra("Purple", "#6B4A86", "violet"), extra("Turquoise", "#2F9A98", "teal"), ...PALETTE.map((o) => ({ ...o, v: up(o.hex) }))], TIMBERS = WOODS.map((o) => ({ ...o, v: up(o.hex) }));
const words = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
export const finishKey = (id: string) => `f-${id}`;

const made = new Map<string, Template>();
export function freeTemplate(p: Params): Template | null {
  const json = String(p.spec ?? ""), have = made.get(json); if (have) return have; const s = specOf(p); if (!s) return null;
  const w = assemble(json, s), r = (v: number) => Math.round(v), size = (key: string, label: string, v: number, ws: string[]): NumDef => ({ key, label, kind: "num", unit: "mm", min: Math.max(10, r(v * 0.55)), max: r(v * 2), step: 1, def: r(v), words: ws, size: true });
  const colour = (f: Finish): EnumDef => { const own = s.parts.filter((q) => q.finish === f.id), list = f.look === "wood" ? TIMBERS : COLOURS; return { key: finishKey(f.id), label: f.name, kind: "enum", def: f.colour, words: [...new Set([...words(f.name), ...own.flatMap((q) => words(q.name))])], free: true, options: list }; };
  const t: Template = { id: CUSTOM, name: s.name, code: codeOf(s), blurb: s.seen, words: [], base: { spec: json },
    params: [size("width", w.round ? "Diameter" : "Width", w.W, ["width", "wide", "length", "long", "diameter"]), ...(w.round ? [] : [size("depth", "Depth", w.D, ["depth", "deep"])]), size("height", "Height", w.H, ["height", "high", "tall"]), ...s.finishes.filter((f) => s.parts.some((q) => q.finish === f.id && !q.hidden)).map(colour)], build: (q) => build(json, s, q) };
  made.set(json, t); if (made.size > 20) made.delete(made.keys().next().value!); return t;
}
const codeOf = (s: Spec) => (s.kind === "other" ? "CP" : s.kind.split("-").map((w) => w[0]).join("").toUpperCase().padEnd(2, s.kind[1].toUpperCase()));

// ------------------------------------------------------------------ parts
const same = (a: Solid1, b: Solid1): V3 | null => { // how far b is from a, when it is the same shape facing the same way
  if (a.k === "box" && b.k === "box") return [0, 1, 2].every((i) => Math.abs(a.hi[i] - a.lo[i] - (b.hi[i] - b.lo[i])) < 0.1) ? [b.lo[0] - a.lo[0], b.lo[1] - a.lo[1], b.lo[2] - a.lo[2]] : null;
  if (a.k === "round" && b.k === "round") return a.prof.every((q, i) => Math.abs(q[0] - (b.prof[i]?.[0] ?? 1e9)) < 0.1 && Math.abs(q[1] - b.prof[i][1]) < 0.1) ? [b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]] : null;
  if (a.k === "mesh" && b.k === "mesh" && a.m.v.length === b.m.v.length) { const d: V3 = [b.m.v[0][0] - a.m.v[0][0], b.m.v[0][1] - a.m.v[0][1], b.m.v[0][2] - a.m.v[0][2]]; return a.m.v.every((q, i) => [0, 1, 2].every((k) => Math.abs(b.m.v[i][k] - q[k] - d[k]) < 0.1)) ? d : null; }
  return null;
};
const mid = (lo: V3, hi: V3): V3 => [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], r2 = (v: number) => Math.round(v * 100) / 100;
function toParts(m: Made, f: Finish): Part[] {
  const groups: { s: Solid1; d: V3[] }[] = []; for (const c of m.copies) { const g = groups.map((q) => ({ q, d: same(q.s, c) })).find((e) => e.d); if (g) g.q.d.push(g.d!); else groups.push({ s: c, d: [[0, 0, 0]] }); }
  const mat = stock(m.p, m.cut), base = { no: 0, id: m.p.id, name: m.p.name, mat, role: ROLE[f.look], explode: [0, 0, 0] as V3, look: f, inner: m.p.hidden };
  const thin = (n: number): Part["pieces"] => ({ n, cut: m.cut.map(r2) as V3 });
  const oneOf = ({ s, d }: { s: Solid1; d: V3[] }): Part => {
    const at = (c: V3) => d.map((q): V3 => [r2(c[0] + q[0]), r2(c[1] + q[1]), r2(c[2] + q[2])]);
    if (s.k === "box") return { ...base, shape: "box", size: [0, 1, 2].map((i) => r2(s.hi[i] - s.lo[i])) as V3, at: at(mid(s.lo, s.hi)) };
    if (s.k === "round") { const R = Math.max(...s.prof.map((q) => q[0])), h = s.prof[s.prof.length - 1][1]; return { ...base, shape: "round", size: [r2(2 * R), r2(h), r2(2 * R)], profile: s.prof.map(([r, y]) => [r2(r), r2(y)]), wall: s.wall || undefined, at: at([s.c[0], s.c[1] + h / 2, s.c[2]]), pieces: MATS[mat].kind === "sheet" ? { n: d.length, cut: [r2(2 * R), r2(h), r2(2 * R)] } : undefined }; }
    const { lo, hi } = meshBox(s.m.v), c = mid(lo, hi); return { ...base, shape: "mesh", size: [0, 1, 2].map((i) => r2(hi[i] - lo[i])) as V3, mesh: { v: s.m.v.map((q): V3 => [q[0] - c[0], q[1] - c[1], q[2] - c[2]]), f: s.m.f }, at: at(c), pieces: thin(d.length) };
  };
  if (groups.length === 1 || groups.every((g) => g.s.k !== "mesh")) return groups.map(oneOf).map((q, i) => (i ? { ...q, id: `${q.id}-${i + 1}`, name: `${q.name} ${i + 1}` } : groups.length > 1 ? { ...q, name: `${q.name} 1` } : q));
  // the same part facing several ways stays one line in the parts list
  const all = m.copies.flatMap((s) => (s.k === "mesh" ? [s.m] : [])), whole = join(all), { lo, hi } = meshBox(whole.v), c = mid(lo, hi);
  return [{ ...base, shape: "mesh", size: [0, 1, 2].map((i) => r2(hi[i] - lo[i])) as V3, mesh: { v: whole.v.map((q): V3 => [q[0] - c[0], q[1] - c[1], q[2] - c[2]]), f: whole.f }, at: [c], pieces: thin(all.length), copies: all.map((q) => { const b = meshBox(q.v), k = mid(b.lo, b.hi); return { at: k, mesh: { v: q.v.map((v): V3 => [v[0] - k[0], v[1] - k[1], v[2] - k[2]]), f: q.f } }; }) }];
}
/** Pull parts apart along the way they go together: whatever sits higher or outside moves further. */
function spread(parts: Part[], W: number, D: number, H: number) {
  const cy = (p: Part) => Math.max(...p.at.map((a) => a[1])), box = (p: Part) => boxOf(p, p.at[0]), order = [...parts].sort((a, b) => cy(a) - cy(b) || Number(!!b.inner) - Number(!!a.inner)); let level = 0, last: Part[] = []; const rank = new Map<Part, number>();
  for (const p of order) { const b = box(p), out = Math.abs(p.at[0][0]) > W * 0.3 && p.at.every((a) => Math.abs(a[0]) > W * 0.3); if (out) { rank.set(p, level); continue; } const hit = last.some((q) => { const c = box(q); return Math.min(b.x1, c.x1) - Math.max(b.x0, c.x0) > 2 && Math.min(b.z1, c.z1) - Math.max(b.z0, c.z0) > 2; }); if (last.length && (hit || cy(p) - cy(last[0]) > H * 0.04)) { level++; last = []; } last.push(p); rank.set(p, level); }
  const step = Math.min(0.75, 3.2 / Math.max(1, level));
  for (const p of parts) { const wide = p.at.every((a) => Math.abs(a[0]) > W * 0.3), front = p.at.every((a) => a[2] > D * 0.3), back = p.at.every((a) => a[2] < -D * 0.3); p.explode = [wide ? (p.at.length === 1 && p.at[0][0] < 0 ? 0.55 : 0.55) : 0, rank.get(p)! * step, front ? 0.8 : back ? -0.55 : 0]; }
}

// ------------------------------------------------------------------ dimensions
/** Up to a readable number of running dimensions, always on real edges, largest parts first. */
function stops(list: { v: number; w: number }[], lo: number, hi: number, gap: number, most: number): number[] {
  const out = [lo, hi]; for (const { v } of [...list].sort((a, b) => b.w - a.w)) { if (out.length > most) break; if (v > lo + 1 && v < hi - 1 && out.every((q) => Math.abs(q - v) >= gap)) out.push(v); }
  return out.sort((a, b) => a - b);
}
function chains(parts: Part[], W: number, D: number, H: number): DimChain[] {
  const seen = parts.filter((p) => !p.inner), ys: { v: number; w: number }[] = [], xs: typeof ys = [], zs: typeof ys = [];
  for (const p of seen) for (const a of p.at) {
    const b = boxOf(p, a), area = p.size[0] * p.size[1]; ys.push({ v: b.y0, w: p.size[0] * p.size[2] }, { v: b.y1, w: p.size[0] * p.size[2] }); xs.push({ v: b.x0, w: area }, { v: b.x1, w: area }); zs.push({ v: b.z0, w: p.size[2] * p.size[1] }, { v: b.z1, w: p.size[2] * p.size[1] });
    if (p.profile && p.axis !== "x") p.profile.forEach(([r, y], i) => { const q = p.profile![i - 1]?.[0], n = p.profile![i + 1]?.[0]; if (q !== undefined && n !== undefined && (r - q) * (n - r) <= 0) ys.push({ v: b.y0 + y, w: r * 40 }); });
  }
  // left and right edges are only shown as a matching pair, and rows of legs or slats only by their outer ones
  const pairs = (l: typeof ys, half: number, gap: number) => { const out = [half]; for (const { v } of [...l].filter((q) => q.v > gap / 2 && l.some((o) => Math.abs(o.v + q.v) < 0.3)).sort((a, b) => b.w - a.w || b.v - a.v)) if (out.length < 3 && out.every((o) => Math.abs(o - v) >= gap)) out.push(v); return out.sort((a, b) => a - b).flatMap((v) => [-v, v]).sort((a, b) => a - b); };
  const v = stops(ys, 0, H, Math.max(14, H * 0.085), 5), h = pairs(xs, W / 2, Math.max(14, W * 0.09)), z = pairs(zs, D / 2, Math.max(14, D * 0.09)), snap = (s: number[], lo: number, hi: number) => s.map((q, i) => (!i ? lo : i === s.length - 1 ? hi : Math.round(q * 10) / 10));
  return [...(v.length > 2 ? [{ view: "front" as const, dir: "v" as const, stops: snap(v, 0, H) }] : []), ...(h.length > 2 ? [{ view: "front" as const, dir: "h" as const, stops: snap(h, -W / 2, W / 2) }] : []), ...(z.length > 2 ? [{ view: "side" as const, dir: "h" as const, stops: snap(z, -D / 2, D / 2) }] : [])];
}

// ------------------------------------------------------------------ joints
const HOW: Record<Joint["how"], { title: string; text: string; hw?: [string, string, number, string, number] }> = {
  screw: { title: "Screwed joint", text: "Wood screws 4 × 40, pre-drilled", hw: ["screws", "Wood screws 4 × 40", 4, "pcs", 1.5] }, bolt: { title: "Bolted joint", text: "M8 bolt into threaded insert", hw: ["bolts", "M8 bolt with threaded insert", 1, "sets", 28] },
  dowel: { title: "Dowel joint", text: "Dowels Ø10 × 40, glued", hw: ["dowels", "Beech dowel Ø10 × 40", 2, "pcs", 2] }, mortise: { title: "Mortise and tenon", text: "Tenon a third of the thickness, glued" }, glue: { title: "Glued joint", text: "Full-contact adhesive, pressed", hw: ["adhesive", "Contact adhesive", 0.15, "kg", 380] },
  weld: { title: "Welded joint", text: "Welded all round, ground flush", hw: ["weld", "Welding rods and gas", 1, "joints", 35] }, plate: { title: "Fixing plate", text: "Steel plate, four countersunk screws", hw: ["plates", "Steel fixing plate with screws", 1, "sets", 95] }, staple: { title: "Stapled edge", text: "Pulled tight, stapled at 25 mm", hw: ["staples", "Upholstery staples 10 mm", 60, "pcs", 0.15] },
  hinge: { title: "Hinge", text: "Concealed soft-close hinge", hw: ["hinges", "Soft-close concealed hinge", 2, "pcs", 95] }, runner: { title: "Drawer runner", text: "Ball-bearing runner, 13 mm each side", hw: ["runners", "Ball-bearing runner", 1, "pairs", 320] }, peg: { title: "Peg fixing", text: "Turned peg, push fit with thread lock", hw: ["pegs", "Turned metal peg", 1, "pcs", 65] }, loose: { title: "Rests in place", text: "Laid in place, no fixing" },
};
type Fill = "ply" | "wood" | "stone" | "foam" | "metal" | "none";
const fillOf = (p: Part): Fill => { const k = MATS[p.mat].kind; return k === "sheet" || k === "core" ? "ply" : k === "timber" ? "wood" : k === "stone" ? "stone" : k === "metal" || k === "bought" ? "metal" : k === "area" ? (p.mat === "cladding" || p.mat === "cane" ? "foam" : "stone") : "foam"; };
const box2 = (x: number, y: number, w: number, h: number, fill: Fill): Shape => ({ t: "poly", pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill });
/** Two parts drawn where they really meet, cropped around the joint, at their true thicknesses. */
function jointDetail(a: Part, b: Part, j: Joint): Omit<Detail, "id"> | null {
  let best: { A: ReturnType<typeof boxOf>; B: ReturnType<typeof boxOf>; gap: number[] } | null = null, score = Infinity;
  const places = (p: Part) => (p.copies ? p.copies.map((c) => { const { lo, hi } = meshBox(c.mesh.v); return { x0: c.at[0] + lo[0], x1: c.at[0] + hi[0], y0: c.at[1] + lo[1], y1: c.at[1] + hi[1], z0: c.at[2] + lo[2], z1: c.at[2] + hi[2] }; }) : p.at.map((q) => boxOf(p, q)));
  for (const A of places(a)) for (const B of places(b)) { const gap = [Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1), Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1), Math.max(A.z0, B.z0) - Math.min(A.z1, B.z1)], s = gap.reduce((q, v) => q + Math.max(0, v), 0); if (s < score - 0.5) { score = s; best = { A, B, gap }; } }
  if (!best || score > 6) return null; const { A, B, gap } = best, how = HOW[j.how], ax = gap.indexOf(Math.max(...gap)), flat = ax !== 1, rng = (q: typeof A, i: number): [number, number] => (i === 0 ? [q.x0, q.x1] : i === 1 ? [q.y0, q.y1] : [q.z0, q.z1]);
  const cross = ax === 1 ? 0 : 1, wide = (p: Part, q: typeof A, end: "lo" | "hi"): [number, number] => { if (ax === 1 && p.profile) { const r = p.profile[end === "lo" ? 0 : p.profile.length - 1][0], c = (q.x0 + q.x1) / 2; return [c - r, c + r]; } return rng(q, cross); };
  const first = rng(A, ax)[0] + rng(A, ax)[1] <= rng(B, ax)[0] + rng(B, ax)[1], [p, q, P, Q] = first ? [a, b, A, B] : [b, a, B, A], [p0, p1] = rng(P, ax), [q0, q1] = rng(Q, ax), s = Math.max(p0, Math.min(p1, q0)); if (p1 - q0 > 40 && Math.min(p1 - p0, q1 - q0) > 40) return null;
  const u = wide(p, P, "hi"), v = wide(q, Q, "lo"), lo = Math.max(u[0], v[0]), hi = Math.min(u[1], v[1]), c = hi - lo > 110 ? hi - 25 : (lo + hi) / 2, half = 62, crop = ([m, n]: [number, number]): [number, number] => [Math.max(-half, m - c), Math.min(half, n - c)], pu = crop(u), pv = crop(v), tp = Math.min(48, p1 - p0), tq = Math.min(48, q1 - Math.max(s, q0)); if (pu[1] - pu[0] < 1 || pv[1] - pv[0] < 1 || tp < 0.4 || tq < 0.4) return null;
  const R = (m: number, n: number, y: number, h: number, f: Fill) => (flat ? box2(y, m, h, n - m, f) : box2(m, y, n - m, h, f)), L = (m: number, y: number, text: string): Shape => ({ t: "label", at: flat ? [y, m] : [m, y], text, side: "r" }), M = (m: number, y0: number, y1: number): Shape => (flat ? { t: "center", a: [y0, m], b: [y1, m] } : { t: "center", a: [m, y0], b: [m, y1] });
  const shapes: Shape[] = [R(pu[0], pu[1], -tp, tp, fillOf(p)), R(pv[0], pv[1], 0, tq, fillOf(q))], at = Math.max(pu[0], pv[0]) / 2 + Math.min(pu[1], pv[1]) / 2, e0 = -Math.min(tp, 30), e1 = Math.min(tq, 30), wd = Math.min(pu[1], pv[1]) - Math.max(pu[0], pv[0]);
  if (["screw", "bolt", "dowel", "peg", "plate"].includes(j.how)) { const k = Math.min(j.how === "dowel" ? 5 : j.how === "bolt" || j.how === "peg" ? 4 : 2, wd / 3); shapes.push(R(at - k, at + k, e0, e1 - e0, "metal"), M(at, e0 - 8, e1 + 8)); }
  if (j.how === "mortise") { const k = Math.max(3, wd / 6); shapes.push(R(at - k, at + k, 0, e1, "wood"), M(at, -8, e1 + 8)); }
  if (j.how === "weld") for (const m of [Math.max(pu[0], pv[0]), Math.min(pu[1], pv[1])]) shapes.push(flat ? { t: "circle", c: [0, m], r: 2.5 } : { t: "circle", c: [m, 0], r: 2.5 });
  shapes.push(L(q === b ? pv[1] - 4 : pv[1] - 4, tq * 0.6, `${q.name}, ${fmt(Math.round((q1 - q0) * 10) / 10)} mm`), L(at, 0, j.note ? `${how.text}. ${j.note}` : how.text), L(pu[1] - 4, -tp * 0.6, `${p.name}, ${MATS[p.mat].name}`));
  const xs: [number, number] = [Math.min(pu[0], pv[0]), Math.max(pu[1], pv[1])]; if (q1 - q0 <= 48 && !flat) shapes.push({ t: "dim", dir: "v", a: 0, b: tq, at: xs[0] - 12, from: pv[0] }); else if (p1 - p0 <= 48 && !flat) shapes.push({ t: "dim", dir: "v", a: -tp, b: 0, at: xs[0] - 12, from: pu[0] });
  if (flat && q1 - q0 <= 48) shapes.push({ t: "dim", dir: "h", a: 0, b: tq, at: xs[0] - 12, from: pv[0] }); if (flat && p1 - p0 <= 48) shapes.push({ t: "dim", dir: "h", a: -tp, b: 0, at: xs[0] - 12, from: pu[0] });
  return { title: `${how.title}: ${(j.how === "loose" ? q : a).name.toLowerCase()}`, shapes, box: flat ? [-tp, xs[0], tp + tq, xs[1] - xs[0]] : [xs[0], -tp, xs[1] - xs[0], tp + tq] };
}
function turnDetail(p: Part): Omit<Detail, "id"> | null {
  const f = p.profile; if (!["timber", "metal", "stone", "core"].includes(MATS[p.mat].kind) || !f || f.length < 4 || p.axis === "x") return null; const R = Math.max(...f.map((q) => q[0])), H = f[f.length - 1][1], bumps = f.filter(([r], i) => i === 0 || i === f.length - 1 || (r - f[i - 1][0]) * (f[i + 1][0] - r) <= 0), pick: [number, number][] = []; for (const q of [...bumps].sort((a, b) => b[0] - a[0])) if (pick.length < 6 && pick.every((o) => Math.abs(o[1] - q[1]) > H * 0.09)) pick.push(q);
  return { title: `Turning profile: ${p.name.toLowerCase()}`, box: [0, 0, R, H], shapes: [{ t: "poly", fill: fillOf(p), pts: [[0, 0], ...f.map(([r, y]): [number, number] => [r, y]), [0, H]] }, { t: "center", a: [0, -H * 0.04], b: [0, H * 1.04] }, { t: "dim", dir: "v", a: 0, b: H, at: -R * 0.3, from: 0 }, ...pick.map(([r, y]): Shape => ({ t: "label", at: [r, y], side: "r", text: `Ø${fmt(2 * r)} at ${fmt(y)}` }))] };
}
function edgeDetail(p: Part): Omit<Detail, "id"> {
  const t = Math.min(p.size[1], 80), x1 = Math.min(90, p.size[0] / 2), prof = p.profile, edge: [number, number][] = prof ? prof.filter(([, y]) => y <= t).map(([r, y]) => [x1 - (p.size[0] / 2 - r), y]) : [[x1, 0], [x1, t]];
  return { title: `Edge: ${p.name.toLowerCase()}`, box: [0, 0, x1, t], shapes: [{ t: "poly", fill: fillOf(p), pts: [[0, 0], ...edge, [0, t]] }, { t: "dim", dir: "v", a: 0, b: t, at: x1 + 14, from: x1 }, { t: "label", at: [x1 * 0.6, t * 0.7], text: MATS[p.mat].name, side: "r" }, { t: "label", at: [x1, t * 0.3], text: p.look ? `${p.look.name}, ${p.look.shine}` : "Edge", side: "r" }] };
}

// ------------------------------------------------------------------ the design
/** What each kind of piece is checked against. */
function facts(s: Spec, parts: Part[], W: number, D: number, H: number): Record<string, number> {
  const f: Record<string, number> = {}, seat = parts.filter((p) => /seat/i.test(p.name) && !p.inner), top = seat.length ? Math.max(...seat.flatMap((p) => p.at.map((a) => a[1] + p.size[1] / 2))) : 0, foot = parts.filter((p) => p.mat !== "bought" && !p.inner && p.at.some((a) => a[1] - p.size[1] / 2 < 32)).flatMap((p) => p.at.map((a) => boxOf(p, a))), base = foot.length ? Math.min(Math.max(...foot.map((b) => b.x1)) - Math.min(...foot.map((b) => b.x0)), Math.max(...foot.map((b) => b.z1)) - Math.min(...foot.map((b) => b.z0))) : 0;
  if (["chair", "armchair", "sofa", "bench", "stool"].includes(s.kind) && top && !(s.kind === "stool" && top > 560)) f.seatHeight = Math.round(top);
  if (["dining-table", "desk"].includes(s.kind)) f.tableHeight = H; if (s.kind === "coffee-table") f.coffeeHeight = H; if (["side-table", "bedside"].includes(s.kind)) f.sideHeight = H;
  if (base && ["side-table", "coffee-table", "dining-table", "stool", "console", "lamp"].includes(s.kind)) { f.baseShare = base / Math.min(W, D); f.tallRound = H / base; } if (["cabinet", "wardrobe", "shelf"].includes(s.kind)) f.tall = H / D;
  return f;
}
export const faceArea = (p: Part) => { const [w, h, d] = p.size; return ((p.shape === "round" && p.profile ? p.profile.reduce((q, [r, y], i, a) => (i ? q + Math.PI * (r + a[i - 1][0]) * Math.hypot(y - a[i - 1][1], r - a[i - 1][0]) : q), Math.PI * p.profile[0][0] ** 2 + Math.PI * p.profile[p.profile.length - 1][0] ** 2) : 2 * (w * h + h * d + w * d)) * p.at.length) / 1e6; };

function build(json: string, s: Spec, p: Params): Omit<Design, "template" | "name" | "code" | "params"> {
  const w = assemble(json, s), pick = (k: string, d: number) => (Math.round(d) === Number(p[k] ?? Math.round(d)) ? d : Number(p[k])), W = pick("width", w.W), H = pick("height", w.H), D = w.round ? (W === w.W ? w.D : W) : pick("depth", w.D);
  const fin = new Map(s.finishes.map((f) => { const c = String(p[finishKey(f.id)] ?? f.colour); return [f.id, recolour(f, c)] as const; })), placed = resize(w, W, D, H), parts = placed.flatMap((m) => toParts(m, fin.get(m.p.finish)!));
  parts.forEach((q, i) => { q.no = i + 1; }); spread(parts, W, D, H);
  const byId = (id: string) => parts.find((q) => q.id === id), hw = new Map<string, Hardware>(), drawn: Omit<Detail, "id">[] = [];
  for (const j of s.joints) { const a = byId(j.a), b = byId(j.b); if (!a || !b) continue; const n = Math.max(qtyOf(a), qtyOf(b)), h = HOW[j.how].hw; if (h) { const have = hw.get(h[0]), qty = Math.round(h[2] * n * 100) / 100; if (have) have.qty = Math.round((have.qty + qty) * 100) / 100; else hw.set(h[0], { id: h[0], name: h[1], qty, unit: h[3], rate: h[4] }); } const q = jointDetail(a, b, j); if (q) drawn.push(q); }
  for (const q of parts) if (q.mat === "bought") hw.set(q.id, { id: q.id, name: q.name, qty: qtyOf(q), unit: "pcs", rate: 60 });
  const shown = parts.filter((q) => !q.inner), turned = shown.filter((q) => turnDetail(q)).sort((a, b) => b.profile!.length - a.profile!.length || b.size[1] - a.size[1])[0], top = [...shown].sort((a, b) => b.at[0][1] + b.size[1] / 2 - a.at[0][1] - a.size[1] / 2 || b.size[0] - a.size[0])[0], td = turned && turnDetail(turned);
  const details = [...(td ? [td] : []), ...(top.shape !== "soft" && top.size[1] < 120 ? [edgeDetail(top)] : []), ...drawn].slice(0, 6), kinds = (k: string[]) => parts.filter((q) => k.includes(MATS[q.mat].kind)).reduce((n, q) => n + qtyOf(q), 0), soft = kinds(["cover", "cushion"]) + parts.filter((q) => q.mat === "cladding").length, area = (l: string[]) => parts.filter((q) => l.includes(MATS[q.mat].kind) && !q.inner).reduce((n, q) => n + faceArea(q), 0);
  const turns = parts.filter((q) => (q.profile?.length ?? 0) > 2 && q.mat !== "bought").reduce((n, q) => n + qtyOf(q), 0), r5 = (v: number) => Math.round(v * 2) / 2;
  return { title: s.name, W, D, H, parts, hardware: [...hw.values()], dims: chains(parts, W, D, H), details: [], drawn: details.map((q, i) => ({ ...q, id: (["corner", "shelf", "hinge", "drawer", "leg", "seat"] as const)[i] })), sectionX: 0, laminate: false,
    hours: { carpentry: r5(1 + kinds(["sheet"]) * 0.5 + kinds(["timber", "core"]) * 0.9 + kinds(["metal"]) * 1.1 + kinds(["stone", "area"]) * 0.7 + turns * 2.5), upholstery: r5(soft * 1.8), polish: r5(area(["timber", "sheet", "core"]) * 1.6 + area(["metal"]) * 1) },
    facts: facts(s, parts, W, D, H), notes: s.notes };
}

// ------------------------------------------------------------------ changing it
export type Change = { size: { width: number; depth: number; height: number }; finishes: unknown[]; put: unknown[]; remove: string[]; joints: unknown[] };
/** Add, replace or take away parts and finishes, keeping everything else as it was. */
/** The same finish in another colour, with a name that says so: red lacquer turned blue is "Blue lacquer". */
function recolour(f: Finish, colour: string): Finish {
  if (colour === f.colour) return f; const pick = (f.look === "wood" ? TIMBERS : COLOURS).find((o) => o.v === colour); if (f.look === "wood") return { ...f, colour, name: pick?.label ?? f.name };
  const known = new Set(["red", "blue", "green", "yellow", "pink", "grey", "gray", "beige", "gold", "silver", "burgundy", "cream", "ivory", "brown", ...COLOURS.flatMap((o) => o.label.toLowerCase().split(" "))]), rest = f.name.split(" ").filter((w) => !known.has(w.toLowerCase())).join(" ").toLowerCase();
  return { ...f, colour, name: `${pick?.label ?? "Custom colour"} ${rest}`.trim() };
}
export function alter(p: Params, c: Partial<Change>): { params: Params; changed: boolean; why?: string } {
  const s = specOf(p), t = freeTemplate(p); if (!s || !t) return { params: p, changed: false, why: "There is nothing to change yet." };
  const now = { ...s, finishes: s.finishes.map((f) => recolour(f, String(p[finishKey(f.id)] ?? f.colour))) }, id = (v: unknown) => String((v as { id?: unknown })?.id ?? ""), over = <T extends { id: string }>(list: T[], add: unknown[]) => { const out: unknown[] = [...list]; for (const a of add) { const i = list.findIndex((q) => q.id === id(a)); if (i < 0) out.push(a); else out[i] = { ...list[i], ...(a as object) }; } return out; };
  const gone = new Set(c.remove ?? []), next = tidy({ ...now, finishes: over(now.finishes, c.finishes ?? []), parts: over(s.parts, c.put ?? []).filter((q) => !gone.has(id(q))), joints: [...s.joints.filter((j) => !(c.joints ?? []).some((k) => (k as Joint)?.a === j.a && (k as Joint)?.b === j.b)), ...(c.joints ?? [])] });
  if (!next) return { params: p, changed: false, why: "That would leave nothing to build." };
  const spec = JSON.stringify(next), q = paramsOf(next)!, a = assemble(String(p.spec), s), b = assemble(spec, next), t2 = freeTemplate(q)!;
  // sizes the person has already set are kept, unless the change itself moves the outside of the piece
  for (const [key, from, to] of [["width", a.W, b.W], ["depth", a.D, b.D], ["height", a.H, b.H]] as const) { const d = t2.params.find((x) => x.key === key) as NumDef | undefined; if (!d) continue; const want = c.size?.[key] || Math.round((Number(p[key] ?? from) / from) * to), v = validate(t2, key, want); if (v.ok) q[key] = v.value; else if (v.nearest !== undefined) q[key] = v.nearest; }
  return { params: q, changed: JSON.stringify(q) !== JSON.stringify(p) };
}

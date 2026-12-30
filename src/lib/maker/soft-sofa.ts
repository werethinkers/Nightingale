// Sofas with a wrap-around back: rounded, angled and curved. Everything is set out on a straight strip
// (s along the back, t from back to front) and then bent, so each part follows the same curve and still fits its neighbours.
import type { Design, DimChain, Hardware, MatId, Params, Part, Role, V3 } from "./model";
import { cord, join, loft, meshBox, outward, pillow, type Mesh } from "./mesh";

type P2 = [number, number];
const n = (p: Params, k: string) => Number(p[k]), smooth = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
type Extra = Partial<Part> & { cut?: [number, number, number]; count?: number };

/** A solid part from a mesh in room coordinates. */
export function meshPart(id: string, name: string, mat: MatId, role: Role, m: Mesh, explode: V3, { cut, count, ...o }: Extra = {}): Part {
  const { lo, hi } = meshBox(m.v), c: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], size: V3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  return { no: 0, id, name, mat, role, shape: "mesh", size, at: [c], mesh: { v: m.v.map((q): V3 => [q[0] - c[0], q[1] - c[1], q[2] - c[2]]), f: m.f }, explode, pieces: cut ? { n: count ?? 1, cut: cut.map((v) => Math.round(v * 10) / 10) as V3 } : undefined, ...o };
}
export function pipingPart(paths: V3[][], explode: V3): { part: Part; metres: number } {
  const len = paths.reduce((s, p) => s + p.slice(1).reduce((q, b, i) => q + Math.hypot(b[0] - p[i][0], b[1] - p[i][1], b[2] - p[i][2]), 0), 0), m = join(paths.map((p) => cord(p, 4.5)));
  const part = meshPart("piping", "Piping cord, all shown seams", "bought", "accent", m, explode, { cut: [len, 9, 9], count: 1, outside: true }), c = part.at[0];
  return { part: { ...part, wires: paths.map((p) => p.map((q): V3 => [q[0] - c[0], q[1] - c[1], q[2] - c[2]])) }, metres: len / 1000 };
}
/** A loose cushion leaning back: its lowest point sits on `y` and its rearmost point touches z = 0 before it is placed. */
export function leaning(w: number, h: number, t: number, place: (q: V3) => V3): Mesh {
  const a = 0.24, m = pillow(w, h, t), v = m.v.map(([x, y, z]): V3 => [x, y * Math.cos(a) - z * Math.sin(a) * -1, -y * Math.sin(a) + z * Math.cos(a)]), { lo } = meshBox(v);
  return outward({ v: v.map(([x, y, z]) => place([x, y - lo[1], z - lo[2]])), f: m.f });
}

type Built = Omit<Design, "template" | "name" | "code" | "params">;
export function softSofa(p: Params): Built {
  const W = n(p, "width"), D = n(p, "depth"), H = n(p, "height"), seats = n(p, "seats"), sh = n(p, "seatHeight"), aw = n(p, "armWidth"), ah = n(p, "armHeight"), ct = n(p, "cushion"), lh = n(p, "legHeight"), kind = String(p.shape), flip = p.side === "right", piping = p.piping === "yes", loose = n(p, "scatter");
  const turn = kind === "rounded" ? 0 : (n(p, "bend") * Math.PI) / 180, r = Math.round(Math.max(aw + 150, Math.min(D * 0.52, W * 0.32))), Dw = D - 65, share = seats === 1 ? 0.5 : n(p, "split") / 100;
  const hb = sh - ct - lh, rh = hb - 5, least = Math.ceil((2 * r + 260 + turn * 500) / 10) * 10;
  const bad = ah > H ? `the arms (${ah} mm) would be higher than the back (${H} mm)` : hb < 80 ? `the legs and cushion leave only ${hb} mm for the seat frame, which needs 80 mm` : W < least ? `${kind === "angled" ? "an" : "a"} ${kind} sofa this deep needs to be at least ${least} mm wide` : ah < sh + 25 ? `the arms (${ah} mm) must stand above the seat (${sh} mm)` : undefined;
  // sizes that cannot work are refused with the reason; a normal sofa of the same shape stands in so nothing is drawn from broken numbers
  if (bad) return { ...softSofa({ ...p, width: 2700, depth: 900, height: 760, seats: Math.max(1, Math.min(3, seats)), seatHeight: 430, armWidth: 120, armHeight: 580, cushion: 160, legHeight: 100, bend: 28, split: 40, scatter: 0 }), problem: bad };
  const parts: Part[] = [], hardware: Hardware[] = [], dims: DimChain[] = [];

  // ---- the bend. Angled turns on a radius just larger than the seat is deep, so the front never pinches
  const plan = (L: number) => {
    const R = kind === "curved" ? L / Math.max(turn, 0.01) : D + 190, span = turn * R, a = kind === "curved" ? 0 : Math.max(r, Math.min(L - r - span, share * L - span / 2)), b = a + span, base = kind === "curved" ? -turn / 2 : -turn;
    const go = (s: number): { x: number; z: number; h: number } => { // walk the back line from s = a
      const h = turn ? base + Math.max(0, Math.min(1, (s - a) / span)) * turn : 0; if (!turn) return { x: s, z: 0, h: 0 };
      if (s <= a) return { x: (s - a) * Math.cos(base), z: (s - a) * Math.sin(base), h };
      const u = Math.min(s, b), x = R * (Math.sin(base + (u - a) / R) - Math.sin(base)), z = -R * (Math.cos(base + (u - a) / R) - Math.cos(base));
      return s <= b ? { x, z, h } : { x: x + (s - b) * Math.cos(h), z: z + (s - b) * Math.sin(h), h };
    };
    const at = (s: number, t: number): P2 => { const g = go(s), x = g.x - t * Math.sin(g.h), z = g.z + t * Math.cos(g.h); return [flip ? -x : x, z]; };
    return { a, b, R, at, head: (s: number) => (flip ? -go(s).h : go(s).h) };
  };
  const ARC = 9, corner = (o: number) => Array.from({ length: ARC + 1 }, (_, k) => r - (r - o) * Math.cos((k / ARC) * (Math.PI / 2)));
  const bays = (L: number) => { const i = L - 2 * aw; if (kind !== "angled" || seats === 1) return Array.from({ length: seats + 1 }, (_, k) => aw + (i * k) / seats); const first = share * L; return [aw, ...Array.from({ length: seats }, (_, k) => first + ((L - aw - first) * k) / (seats - 1))]; };
  const backList = (L: number, a: number, b: number) => { const stops = [...new Set([r, ...(turn ? [a, b] : []), ...bays(L).slice(1, -1), L - r].filter((s) => s >= r - 0.01 && s <= L - r + 0.01))].sort((x, y) => x - y), out: number[] = [stops[0]]; for (let i = 1; i < stops.length; i++) { const u = stops[i - 1], w = stops[i], step = turn && w > a && u < b ? 62 : 240, k = Math.max(1, Math.ceil((w - u) / step)); for (let j = 1; j <= k; j++) out.push(u + ((w - u) * j) / k); } return out; };
  type Stop = { at: (o: number) => P2; t: number };
  /** Stops along the wrap from the left arm front, round the back, to the right arm front. */
  const wrap = (L: number, a: number, b: number, front: number): Stop[] => {
    const side = [0, 6, 22, 48, 80, 112, 140].map((d) => front - d).filter((t) => t > r + 5), last = side[side.length - 1] ?? front, k = Math.max(1, Math.ceil((last - r) / 70)); for (let i = 1; i < k; i++) side.push(last - ((last - r) * i) / k);
    const left: Stop[] = [...side.map((t): Stop => ({ at: (o) => [o, t], t })), ...Array.from({ length: ARC }, (_, i): Stop => { const q = (i / ARC) * (Math.PI / 2); return { at: (o) => [r - (r - o) * Math.cos(q), r - (r - o) * Math.sin(q)], t: r - (r - aw / 2) * Math.sin(q) }; })];
    return [...left, ...backList(L, a, b).map((s): Stop => ({ at: (o) => [s, o], t: aw / 2 })), ...[...left].reverse().map((q): Stop => ({ at: (o) => { const [s, t] = q.at(o); return [L - s, t]; }, t: q.t }))];
  };
  const inBack = (L: number, s: number) => { const q = Math.min(s, L - s); return q >= r ? aw : r - Math.sqrt(Math.max(0, (r - aw) ** 2 - (r - Math.max(aw, q)) ** 2)); };
  const nose = (s: number, s0: number, s1: number, F: number, r0: number, r1: number) => F - (s - s0 < r0 ? r0 - Math.sqrt(Math.max(0, r0 * r0 - (r0 - (s - s0)) ** 2)) : 0) - (s1 - s < r1 ? r1 - Math.sqrt(Math.max(0, r1 * r1 - (r1 - (s1 - s)) ** 2)) : 0);
  const noses = (B: number[], i: number) => [i ? 34 : 85, i < B.length - 2 ? 34 : 85] as const;
  // overall width is what the customer asked for: find the strip length that bends to exactly that
  const extent = (L: number) => { const g = plan(L), B = bays(L), pts = [...wrap(L, g.a, g.b, Dw).map((q) => g.at(...q.at(0))), ...B.slice(1).flatMap((s1, i) => { const [r0, r1] = noses(B, i); return cols(L, B[i], s1, g, [r0, r1]).map((s) => g.at(s, nose(s, B[i], s1, D, r0, r1))); })], xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; };
  function cols(L: number, s0: number, s1: number, g: { a: number; b: number }, rs: readonly [number, number] = [0, 0]) { const near = [0, 0.04, 0.15, 0.35, 0.65, 1], all = [...corner(aw), ...corner(aw).map((s) => L - s), ...backList(L, g.a, g.b), ...near.flatMap((k) => [s0 + rs[0] * k, s1 - rs[1] * k]), s0, s1]; const o = all.filter((s) => s >= s0 - 0.001 && s <= s1 + 0.001).sort((x, y) => x - y); return o.filter((s, i) => !i || s - o[i - 1] > 0.5 || s === s1).filter((s, i, l) => i === l.length - 1 || l[i + 1] - s > 0.4 || i === 0); }
  let L = W; if (turn) { let lo = W, hi = W * 1.9; for (let i = 0; i < 26; i++) { L = (lo + hi) / 2; const e = extent(L); if (e.x1 - e.x0 < W) lo = L; else hi = L; } }
  const g = plan(L), e = extent(L), mx = (e.x0 + e.x1) / 2, mz = (e.z0 + e.z1) / 2, depth = Math.round((e.z1 - e.z0) * 10) / 10, B = bays(L);
  const M = (s: number, t: number): P2 => { const [x, z] = g.at(s, t); return [x - mx, z - mz]; }, v3 = (q: P2, y: number): V3 => { const [x, z] = M(...q); return [x, y, z]; };
  const crest = Math.min(D * 0.72, Dw - 150), top = (t: number) => { const f = Dw - t, q = Math.min(110, ah - lh - 60); return ah + (H - ah) * (1 - smooth((t - D * 0.26) / (crest - D * 0.26))) - (f < q ? q * (1 - Math.sqrt(Math.max(0, 1 - (1 - f / q) ** 2))) : 0); };

  // ---- builders on the strip
  /** Wall between two offsets from the outside line. `round` softens its top edge. */
  const band = (stops: Stop[], o0: number, o1: number, y0: number, hi: (t: number) => number, round = 0) => loft(stops.map((q) => { const h = hi(q.t), a = [0, 0.35, 0.7, 1].map((k) => k * (Math.PI / 2)); return [v3(q.at(o0), y0), ...(round ? [...a.map((k) => v3(q.at(o0 + round * (1 - Math.cos(k))), h - round * (1 - Math.sin(k)))), ...a.reverse().map((k) => v3(q.at(o1 - round * (1 - Math.cos(k))), h - round * (1 - Math.sin(k))))] : [v3(q.at(o0), h), v3(q.at(o1), h)]), v3(q.at(o1), y0)]; }));
  /** Flat-bottomed shape between a back line and a front line, with softened edges given as levels. */
  const slab = (list: number[], back: (s: number) => number, front: (s: number) => number, levels: [number, number][]): Mesh => {
    const k = list.length, s0 = list[0], s1 = list[k - 1], v: V3[] = [], f: number[][] = [];
    for (const [y, i] of levels) { const sq = (s: number) => s0 + i + ((s - s0) * (s1 - s0 - 2 * i)) / (s1 - s0); list.forEach((s) => v.push(v3([sq(s), back(s) + i], y))); list.forEach((s) => v.push(v3([sq(s), front(s) - i], y))); }
    const ring = [...list.map((_, i) => i), ...list.map((_, i) => 2 * k - 1 - i)], hi = (levels.length - 1) * 2 * k;
    for (let l = 1; l < levels.length; l++) ring.forEach((q, i) => { const w = ring[(i + 1) % ring.length], o = (l - 1) * 2 * k; f.push([o + q, o + w, o + w + 2 * k, o + q + 2 * k]); });
    for (let i = 0; i + 1 < k; i++) { f.push([i, i + k, i + 1 + k, i + 1].reverse()); f.push([hi + i, hi + i + k, hi + i + 1 + k, hi + i + 1]); }
    // both caps must face away from the solid, whichever way the strip runs
    return outward(fixCaps({ v, f }, k, levels.length));
  };
  const lineLen = (stops: Stop[], o: number) => { let q = 0; for (let i = 1; i < stops.length; i++) { const a = M(...stops[i - 1].at(o)), b = M(...stops[i].at(o)); q += Math.hypot(b[0] - a[0], b[1] - a[1]); } return q; };
  const span = (list: number[], back: (s: number) => number, front: (s: number) => number): [number, number] => { const a = Math.min(...list.map(back)), z = Math.max(...list.map(front)); let q = 0; for (let i = 1; i < list.length; i++) { const u = M(list[i - 1], a), w = M(list[i], a); q += Math.hypot(w[0] - u[0], w[1] - u[1]); } return [q, z - a]; };
  const hard = (id: string, name: string, qty: number, unit: string, rate: number) => { if (qty > 0) hardware.push({ id, name, qty, unit, rate }); };
  const UP: V3 = [0, 1.85, 0], NIL: V3 = [0, 0, 0];

  // ---- frame
  const FB = D - 40, skinAt = 20, bk = (s: number) => inBack(L, s) + 4;
  // boards join under the seat joints, and again wherever one would be longer than a plywood sheet
  const J = B.flatMap((s, i) => { if (!i) return [s]; const q = Math.ceil((s - B[i - 1]) / 2000); return Array.from({ length: q }, (_, j) => B[i - 1] + ((s - B[i - 1]) * (j + 1)) / q); });
  J.slice(1).forEach((s1, i) => {
    const s0 = J[i] + (i ? 0 : 4), se = s1 - (i === J.length - 2 ? 4 : 0), c = cols(L, s0, se, g), size = span(c, bk, () => FB), tag = J.length > 2 ? ` ${i + 1}` : "";
    parts.push(meshPart(`base-board-${i}`, `Seat platform board${tag}`, "ply18", "inside", slab(c, bk, () => FB, [[lh, 0], [lh + 18, 0]]), NIL, { cut: [...size, 18] }));
    const bf = (s: number) => bk(s) + 90; parts.push(meshPart(`former-front-${i}`, `Front top former${tag}`, "ply18", "inside", slab(c, () => FB - 90, () => FB, [[lh + rh - 18, 0], [lh + rh, 0]]), NIL, { cut: [span(c, () => FB - 90, () => FB)[0], 90, 18] }), meshPart(`former-back-${i}`, `Back top former${tag}`, "ply18", "inside", slab(c, bk, bf, [[lh + rh - 18, 0], [lh + rh, 0]]), NIL, { cut: [...span(c, bk, bf), 18] }));
  });
  const rail = (s0: number) => slab([s0, s0 + 38], () => Math.max(bk(s0), bk(s0 + 38)) + 2, () => FB, [[lh + 18, 0], [lh + rh - 18, 0]]), railCut = (s0: number): V3 => [FB - Math.max(bk(s0), bk(s0 + 38)) - 2, rh - 36, 38];
  if (rh > 40) { parts.push(meshPart("cross-rail-end", "End cross rail", "timber", "frame", join([rail(aw + 5), rail(L - aw - 43)]), NIL, { cut: railCut(aw + 5), count: 2 })); if (seats > 1) parts.push(meshPart("cross-rail", "Cross rail", "timber", "frame", join(B.slice(1, -1).map((s) => rail(s - 19))), NIL, { cut: railCut(B[1] - 19), count: seats - 1 })); }
  const stops = wrap(L, g.a, g.b, Dw), shell = wrap(L, g.a, g.b, Dw - skinAt), low = (d: number) => (t: number) => top(Math.min(t, Dw - skinAt)) - d;
  const upright = (s: number, t: number, along: "s" | "t"): Mesh | null => { const th = Math.min(45, aw - 2 * skinAt - 14), o = (aw - th) / 2, y1 = Math.min(top(t - 19), top(t + 19)) - 34, box: P2[] = along === "s" ? [[s - 19, o], [s + 19, o], [s + 19, o + th], [s - 19, o + th]] : [[s < L / 2 ? o : L - o - th, t - 19], [s < L / 2 ? o + th : L - o, t - 19], [s < L / 2 ? o + th : L - o, t + 19], [s < L / 2 ? o : L - o - th, t + 19]]; return y1 > lh + 60 ? outward(loft([box.map((q) => v3(q, lh)), box.map((q) => v3(q, y1))])) : null; };
  const back = L - 2 * r - 60, k = Math.max(1, Math.ceil(back / 420)), ups = [...Array.from({ length: k + 1 }, (_, i) => upright(r + 30 + (back * i) / k, 0, "s")), ...[0, L].flatMap((s) => [upright(s, Dw - 70, "t"), upright(s, r + 25, "t")])].filter((m): m is Mesh => !!m), tall = Math.max(...ups.map((m) => { const b = meshBox(m.v); return b.hi[1] - b.lo[1]; }));
  parts.push(meshPart("upright", "Back and arm upright, trimmed to the curve", "timber", "frame", join(ups), NIL, { cut: [tall, Math.min(45, aw - 2 * skinAt - 14), 38], count: ups.length }));
  for (const [id, name, o] of [["skin-out", "Flexible plywood skin, outside", skinAt], ["skin-in", "Flexible plywood skin, inside", aw - skinAt - 6]] as const) { const len = lineLen(shell, o), q = Math.ceil(len / 2400); parts.push(meshPart(id, name, "ply6", "inside", band(shell, o, o + 6, lh, low(26)), [0, 0.4, 0], { cut: [len / q, H - 26 - lh, 6], count: q })); }
  const step = 125, webs = B.slice(1).flatMap((s1, i) => { const a = B[i] + 60, q = Math.max(1, Math.floor((s1 - 60 - a) / step)); return Array.from({ length: q + 1 }, (_, j) => a + ((s1 - 60 - a) * j) / q); }), webLen = webs.reduce((q, s) => q + FB - bk(s) + 120, 0) / 1000;
  parts.push(meshPart("webbing", "Elastic webbing, 70 mm", "bought", "web", join(webs.map((s) => slab([s - 35, s + 35], () => Math.max(bk(s - 35), bk(s + 35)) + 6, () => FB - 6, [[lh + rh, 0], [lh + rh + 4, 0]]))), [0, 0.3, 0], { cut: [Math.max(...webs.map((s) => FB - bk(s) + 120)), 70, 4], count: webs.length }));

  // ---- legs
  const feet: P2[] = (seats > 1 ? B.slice(1, -1) : L > 1700 ? [L / 2] : []).flatMap((s): P2[] => [[s, FB - 110], [s, aw + 90]]);
  if (p.legs === "plinth") {
    const all = wrap(L, g.a, g.b, Dw - 28), half = all.filter((q) => q.at(0)[0] <= r + 1), run = [half, all.filter((q) => q.at(0)[0] >= L - r - 1)], o1 = Math.max(75, aw - 25);
    parts.push(meshPart("legs", "Curved plinth, shaped from glued blocks", "timber", "wood", join(run.map((q) => band(q, 22, o1, 0, () => lh))), [0, -0.45, 0], { cut: [lineLen(half, 22), lh, o1 - 22], count: 2 }));
    if (feet.length) parts.push(meshPart("centre-foot", "Centre support foot, set back", "timber", "wood", join(feet.map(([s, t]) => outward(loft([0, lh].map((y) => ([[s - 32, t - 32], [s + 32, t - 32], [s + 32, t + 32], [s - 32, t + 32]] as P2[]).map((q) => v3(q, y))))))), [0, -0.45, 0], { cut: [lh, 64, 64], count: feet.length }));
    hard("plinthfix", "Plinth screw 6 × 80 with plug", 8 + feet.length * 2, "pcs", 6); hard("glides", "Felt floor glide", 8 + feet.length, "pcs", 12);
  } else {
    const spots = ([[aw / 2 + 10, Dw - 75], [L - aw / 2 - 10, Dw - 75], [r * 0.55, r * 0.55], [L - r * 0.55, r * 0.55], ...feet] as P2[]).filter((q, i, l) => !l.slice(0, i).some((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 160)), ats = spots.map((q) => v3(q, lh / 2)), name = p.legs === "round" ? "Legs, round" : p.legs === "straight" ? "Legs, straight" : "Legs, tapered";
    parts.push({ no: 0, id: "legs", name, mat: "timber", role: "wood", explode: [0, -0.45, 0], at: ats, size: [52, lh, 52], ...(p.legs === "round" ? { shape: "round" as const, profile: [[24, 0], [26, lh]] as [number, number][] } : p.legs === "straight" ? { shape: "box" as const } : { shape: "taper" as const, tip: 0.6 }) });
    hard("legfix", "Leg plate with M8 hanger bolt", spots.length, "set", 65); hard("glides", "Felt floor glide", spots.length, "pcs", 12);
  }

  // ---- upholstery
  const seam: V3[][] = [], rt = Math.min(46, aw * 0.36);
  parts.push(meshPart("shell-cover", "Back and arms, foam and fabric", "cover", "color", band(stops, 0, aw, lh, top, rt), UP, { feature: { y: [ah] } }));
  { const c = cols(L, aw, L - aw, g); parts.push(meshPart("base-cover", "Seat base cover", "cover", "color", slab(c, (s) => inBack(L, s), () => D - 25, [[lh, 0], [lh + hb - 3, 0], [lh + hb, 3]]), [0, 0.66, 0])); }
  const shoulder = stops.map((q) => v3(q.at(rt * 0.22), top(q.t) - rt * 0.22)); seam.push([v3([4, Dw + 2], lh + 6), ...shoulder, v3([L - 4, Dw + 2], lh + 6)]);
  const low7 = sh - ct;
  B.slice(1).forEach((s1, i) => {
    const s0 = B[i], [r0, r1] = noses(B, i), c = cols(L, s0, s1, g, [r0, r1]), f = (s: number) => nose(s, s0, s1, D, r0, r1), b = (s: number) => inBack(L, s) + 3, size = span(c, b, f);
    parts.push(meshPart(`seat-cushion-${i}`, `Seat cushion${seats > 1 ? ` ${i + 1}` : ""}`, "cushion", "color", slab(c, b, f, [[low7, 14], [low7 + 5, 4], [low7 + 14, 0], [sh - 26, 0], [sh - 10, 6], [sh - 3, 15], [sh, 28]]), [0, 1.15, 0], { cut: [...size, ct] }));
    const y = sh - 11, line = c.map((s) => v3([s0 + 5 + ((s - s0) * (s1 - s0 - 10)) / (s1 - s0), f(s) - 4], y)); seam.push([v3([s0 + 5, Math.max(b(s0), f(s0) - 260)], y), ...line, v3([s1 - 5, Math.max(b(s1), f(s1) - 260)], y)]);
  });
  let cord1 = 0; if (piping) { const q = pipingPart(seam.slice(0, 1), UP), w = pipingPart(seam.slice(1), [0, 1.15, 0]); parts.push(q.part, { ...w.part, id: "piping-seat", name: "Piping cord, seat cushions" }); cord1 = q.metres + w.metres; }
  let crowded: string | undefined;
  if (loose) {
    // on an angled sofa the cushions sit along the two straight runs, never across the bend
    const lead = kind === "angled" && loose === 3 && L - r - g.b > 760, wide = Math.min(950, L - r - g.b), spots = lead ? [{ s: Math.max(r + 40, (aw + g.a) / 2 + 60), w: 470, h: 400, d: 0 }, { s: (g.b + L - r) / 2, w: wide, h: 420, d: 0 }, { s: (g.b + L - r) / 2 - wide * 0.05, w: Math.round(wide * 0.62), h: 300, d: 192 }] : (() => {
      const lo = aw + 50, runs: [number, number][] = kind === "angled" ? [[lo, g.a], [g.b, L - lo]] : [[lo, L - lo]], pinch = kind === "curved" ? Math.max(0.5, (g.R - aw - 280) / g.R) : 1, total = runs.reduce((q, [u, w]) => q + w - u, 0), first = runs.length > 1 ? Math.min(loose, Math.round((loose * (runs[0][1] - runs[0][0])) / total)) : loose;
      return runs.flatMap(([u, e1], j) => { const q = j ? loose - first : first; if (!q) return []; const pitch = Math.min(478, (e1 - u) / q), w = Math.floor(pitch * pinch - 8); if (w < 200) crowded = `there isn't room for ${loose} loose cushions at this size`; return Array.from({ length: q }, (_, i) => ({ s: (u + e1) / 2 + (i - (q - 1) / 2) * pitch, w: Math.max(120, w), h: Math.max(120, Math.min(430, w)), d: 0 })); });
    })();
    spots.forEach(({ s, w, h, d }, i) => {
      const tk = Math.min(150, w * 0.34), h0 = g.head(s), edge = Math.max(...Array.from({ length: 17 }, (_, j) => j / 8 - 1).map((q) => inBack(L, Math.max(aw, Math.min(L - aw, s + (q * w) / 2))))), sag = turn && s + w / 2 > g.a && s - w / 2 < g.b ? (w * w) / (8 * (g.R - aw)) + 4 : 0, [ox, oz] = M(s, edge + sag + 3 + d);
      const m = leaning(w, h, tk, ([x, y, z]) => [ox + x * Math.cos(h0) - z * Math.sin(h0), sh + 1 + y, oz + x * Math.sin(h0) + z * Math.cos(h0)]);
      parts.push(meshPart(`scatter-${i}`, `Loose cushion ${i + 1}`, "cushion", "print", m, [0, 2.35, 0], { cut: [w, h, tk], outside: true }));
    });
  }
  hard("webbing", "Elastic webbing 70 mm", Math.ceil(webLen), "m", 38); hard("webclip", "Webbing clip", webs.length * 2, "pcs", 7); hard("frame-screw", "Frame screw 5 × 70", 12 * (seats + 1) + ups.length * 6, "pcs", 4); hard("zip", "Cushion zip with slider", seats + loose, "pcs", 45);
  if (piping) hard("piping", "Piping cord 6 mm, fabric covered", Math.ceil(cord1 * 1.1), "m", 42);

  // ---- sizes
  dims.push({ view: "front", dir: "v", stops: [0, lh, sh - ct, sh, ah, H] });
  if (!turn) dims.push({ view: "front", dir: "h", stops: [-W / 2, ...B.map((s) => s - W / 2), W / 2] }, { view: "side", dir: "h", stops: [-D / 2, -D / 2 + aw, D / 2] });
  const wide = B.slice(1).map((s, i) => ({ m: (s + B[i]) / 2, w: s - B[i] })).sort((a, b) => b.w - a.w)[0], section = turn && kind === "angled" && seats > 1 ? (B[seats - 1] + L - aw) / 2 : kind === "curved" ? L / 2 : wide.m, deg = Math.round((turn * 180) / Math.PI), clear = B.slice(1).map((s, i) => Math.round(s - B[i]));
  return {
    W, D: depth, H, parts, hardware, dims, sectionX: M(section, D / 2)[0] + 21, laminate: false, details: ["arm", "backjoint", "seat", "leg", "seam", "fill"],
    hours: { carpentry: 16 + 3 * seats + (turn ? 6 : 0), upholstery: 18 + 6 * seats + loose + (piping ? 3 : 0), polish: 2 },
    problem: crowded,
    facts: { seatHeight: sh, seatDepth: D - aw - (loose ? 150 : 0), perSeat: Math.min(...clear.map((w) => w / Math.max(1, Math.floor(w / 530)))), armOverSeat: ah - sh, baseFrame: rh },
    notes: [`Outer back corners are a ${r} mm radius.`, ...(turn ? [kind === "angled" ? `Setting out: the ${p.side} end turns forward ${deg}° on a ${Math.round(g.R)} mm outside back radius. Body depth ${D} mm.` : `Setting out: the back follows one ${Math.round(g.R)} mm radius through ${deg}°. Body depth ${D} mm.`, `Seat lengths along the back line: ${clear.join(", ")} mm.`] : []), "Cut the formers and platform boards by CNC from the DXF, then wrap with flexible plywood.", "Seat foam 40 kg/m³ with a soft top layer and polyfill wrap. Loose cushions in feather and fibre."],
  };
}
/** The bottom and top caps are generated the same way round; turn whichever one faces into the solid. */
function fixCaps(m: Mesh, k: number, levels: number): Mesh {
  const side = (levels - 1) * 2 * k, ny = (f: number[]) => f.reduce((s, i, j) => { const a = m.v[i], b = m.v[f[(j + 1) % f.length]]; return s + (a[2] - b[2]) * (a[0] + b[0]); }, 0);
  const caps = m.f.slice(side).map((f, i) => (ny(f) > 0 === (i % 2 === 1) ? f : [...f].reverse()));
  // sides: compare one long front face with the outward direction, front minus back
  const q = Math.floor(k / 2), front = m.f[2 * k - 1 - q - 1] ?? m.f[k], a = m.v[front[0]], b = m.v[front[1]], d = m.v[front[3]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], nx = u[1] * w[2] - u[2] * w[1], nz = u[0] * w[1] - u[1] * w[0], bq = m.v[q], fq = m.v[q + k], good = nx * (fq[0] - bq[0]) + nz * (fq[2] - bq[2]) > 0;
  return { v: m.v, f: [...m.f.slice(0, side).map((f) => (good ? f : [...f].reverse())), ...caps] };
}

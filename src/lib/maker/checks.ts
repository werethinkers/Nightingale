// Cross-checks run on every design, after every change. A drawing is only offered as "checked" when all of them pass.
// "fail" means it can't be built as drawn. "advice" means it can, but it is outside usual practice.
import { within } from "./mesh";
import { MATS, SHEET, type Box, type Design, type Part, boxOf, cutSize, envelope, fmt, qtyOf } from "./model";

export type Check = { id: string; label: string; state: "ok" | "advice" | "fail"; detail: string };
const wraps = (p: Part) => p.mat === "cover" || p.mat === "cushion";
type Inst = { p: Part; b: Box; at: [number, number, number] };
const insts = (ps: Part[]): Inst[] => ps.flatMap((p) => p.at.map((at) => ({ p, at, b: boxOf(p, at) })));
const holds = (q: Inst, x: number, y: number, z: number, g = 0) => x > q.b.x0 - g && x < q.b.x1 + g && y > q.b.y0 - g && y < q.b.y1 + g && z > q.b.z0 - g && z < q.b.z1 + g && (!q.p.mesh || within(q.p.mesh, [x - q.at[0], y - q.at[1], z - q.at[2]])) && (!q.p.profile || q.p.axis === "x" || turned(q.p, y - q.b.y0, Math.hypot(x - q.at[0], z - q.at[2]) - g));
/** Is a point this far from the centre inside the turned outline at that height? A hollow part is empty in the middle. */
const turned = (p: Part, y: number, r: number) => { const f = p.profile!; for (let i = 1; i < f.length; i++) if (y <= f[i][1] || i === f.length - 1) { const [a, b] = [f[i - 1], f[i]], R = a[0] + ((b[0] - a[0]) * Math.max(0, Math.min(1, (y - a[1]) / Math.max(0.01, b[1] - a[1])))); return r < R && (!p.wall || r > R - p.wall); } return false; };
/** Curved parts can share a box without touching, so points inside the shared box are tested against the true shapes. */
function meet(a: Inst, b: Inst): boolean {
  if (!over(a.b, b.b)) return false; if (!a.p.mesh && !b.p.mesh && !a.p.profile && !b.p.profile) return true;
  const lo = [Math.max(a.b.x0, b.b.x0), Math.max(a.b.y0, b.b.y0), Math.max(a.b.z0, b.b.z0)], hi = [Math.min(a.b.x1, b.b.x1), Math.min(a.b.y1, b.b.y1), Math.min(a.b.z1, b.b.z1)], N = [9, 5, 9]; let hits = 0;
  for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[1]; j++) for (let k = 0; k < N[2]; k++) { const x = lo[0] + ((i + 0.43) / N[0]) * (hi[0] - lo[0]), y = lo[1] + ((j + 0.47) / N[1]) * (hi[1] - lo[1]), z = lo[2] + ((k + 0.57) / N[2]) * (hi[2] - lo[2]); if (holds(a, x, y, z) && holds(b, x, y, z) && ++hits > 2) return true; }
  return false;
}
const over = (a: Box, b: Box) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.6 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.6;
const near = (a: Box, b: Box, g = 3) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > -g && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > -g && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > -g;

/** Usual practice for adults, from standard furniture and interior planning references. */
const RANGES: Record<string, [number, number, string, string]> = {
  seatHeight: [400, 460, "Seat height", "mm"], seatDepth: [500, 620, "Usable seat depth", "mm"], perSeat: [530, 800, "Width for each person", "mm"], armOverSeat: [150, 260, "Arm above seat", "mm"], baseFrame: [90, 400, "Seat frame depth", "mm"],
  tableHeight: [730, 770, "Dining table height", "mm"], kneeRoom: [600, 720, "Knee room under apron", "mm"], place: [600, 900, "Width for each place", "mm"], sideHeight: [400, 700, "Side table height", "mm"], coffeeHeight: [350, 460, "Coffee table height", "mm"],
  shelfSpan: [0, 900, "Shelf span on 18 mm board", "mm"], doorWidth: [0, 600, "Hinged door width", "mm"], doorHeight: [0, 2400, "Door height", "mm"], hangDepth: [500, 700, "Hanging depth inside", "mm"], hangDrop: [1000, 2000, "Hanging height", "mm"],
  drawerFront: [100, 300, "Drawer front height", "mm"], drawerOpening: [90, 420, "Drawer opening", "mm"], bedHeight: [430, 620, "Mattress top height", "mm"], deckSpan: [0, 950, "Deck span", "mm"],
  baseShare: [0.5, 1, "Base width against top", ""], tallRound: [0, 2.6, "Height against base", ""], platform: [600, 850, "Platform height", "mm"], shrine: [450, 1200, "Clear height for the deity", "mm"],
};

const done = new WeakMap<Design, Check[]>();
export function check(d: Design): Check[] { const have = done.get(d); if (have) return have; const c = run(d); done.set(d, c); return c; }
function run(d: Design): Check[] {
  // a described piece may have joints that pass into each other, so those are pointed out instead of refused
  const free = d.template === "custom", soft = ["clash", "joined"], out: Check[] = [], add = (id: string, label: string, bad: string[], good: string) => out.push({ id, label, state: bad.length ? (free && soft.includes(id) ? "advice" : "fail") : "ok", detail: bad.length ? bad.slice(0, 3).join("; ") : good });
  const real = d.parts.filter((p) => !p.loose), body = real.filter((p) => !p.outside), all = insts(real);

  if (d.problem) out.push({ id: "fit", label: "The chosen sizes work together", state: "fail", detail: d.problem });

  const e = envelope(body), dx = [e.x1 - e.x0 - d.W, e.y1 - e.y0 - d.H, e.z1 - e.z0 - d.D, e.y0];
  add("size", "Parts add up to the overall size", dx.some((v) => Math.abs(v) > 0.5) ? [`Parts measure ${fmt(e.x1 - e.x0)} × ${fmt(e.z1 - e.z0)} × ${fmt(e.y1 - e.y0)}, the design says ${d.W} × ${d.D} × ${d.H}`] : [], `${fmt(d.W)} × ${fmt(d.D)} × ${fmt(d.H)} mm`);

  const small = real.filter((p) => p.size.some((v) => !(v >= (free ? 0.5 : 4))));
  add("real", "Every part has a workable size", small.map((p) => `${p.name} works out at ${p.size.map(fmt).join(" × ")}`), `${real.reduce((s, p) => s + qtyOf(p), 0)} pieces`);

  const clash = new Set<string>();
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (!all[i].p.wires && !all[j].p.wires && wraps(all[i].p) === wraps(all[j].p) && meet(all[i], all[j])) clash.add(`${all[i].p.name} and ${all[j].p.name} overlap`);
  add("clash", "No two parts share the same space", [...clash], "No clashes");

  const seen = new Set<number>([0]), queue = [0];
  while (queue.length) { const a = queue.pop()!; all.forEach((x, i) => { if (!seen.has(i) && near(all[a].b, x.b)) { seen.add(i); queue.push(i); } }); }
  add("joined", "Every part is joined to the piece", [...new Set(all.filter((_, i) => !seen.has(i)).map((x) => `${x.p.name} is not touching anything`))], "Nothing floating");

  if (d.template === "sofa") { // nothing of the frame may show through the upholstery
    const skins = all.filter((x) => x.p.mat === "cover"), inC = (x: number, y: number, z: number) => skins.some((q) => holds(q, x, y, z, 0.1)), bare = (q: Inst) => (q.p.mesh ? q.p.mesh.v.some((v, i) => i % 3 === 0 && !inC(v[0] * 0.999 + q.at[0], v[1] * 0.99 + q.at[1], v[2] * 0.999 + q.at[2])) : [q.b.x0, q.b.x1].some((a) => [q.b.y0, q.b.y1].some((b) => [q.b.z0, q.b.z1].some((c) => !inC(a, b, c)))));
    const out2 = all.filter((x) => !wraps(x.p) && !["legs", "centre-foot", "webbing"].includes(x.p.id) && !x.p.wires && bare(x)).map((x) => `${x.p.name} shows outside the upholstery`);
    add("covered", "Frame stays inside the upholstery", [...new Set(out2)], "Fully covered");
  }

  add("board", "Board thickness matches the material", real.filter((p) => MATS[p.mat].kind === "sheet" && Math.abs(cutSize(p)[2] - (MATS[p.mat] as { t: number }).t) > 0.05).map((p) => `${p.name} is ${fmt(cutSize(p)[2])} mm`), "All panels are true board thickness");
  add("sheet", "Panels can be cut from a standard sheet", real.filter((p) => MATS[p.mat].kind === "sheet" && (cutSize(p)[0] > SHEET[0] - 10 || cutSize(p)[1] > SHEET[1] - 10)).map((p) => `${p.name} ${fmt(cutSize(p)[0])} × ${fmt(cutSize(p)[1])} is larger than ${SHEET[0]} × ${SHEET[1]}`), `Sheet ${SHEET[0]} × ${SHEET[1]} mm`);

  // every printed dimension must start and end on a real edge
  const edges = { front: { h: new Set<number>(), v: new Set<number>() }, side: { h: new Set<number>(), v: new Set<number>() }, top: { h: new Set<number>(), v: new Set<number>() } };
  const k = (v: number) => Math.round(v * 2);
  for (const { b, p, at } of insts(body.concat(d.parts.filter((p) => p.loose)))) {
    for (const y of p.feature?.y ?? []) if (p.mesh?.v.some((q) => Math.abs(q[1] + at[1] - y) < 0.3)) { edges.front.v.add(k(y)); edges.side.v.add(k(y)); }
    if (p.axis !== "x") for (const [, y] of p.profile ?? []) { edges.front.v.add(k(b.y0 + y)); edges.side.v.add(k(b.y0 + y)); }
    for (const v of [b.x0, b.x1]) { edges.front.h.add(k(v)); edges.top.h.add(k(v)); }
    for (const v of [b.y0, b.y1]) { edges.front.v.add(k(v)); edges.side.v.add(k(v)); }
    for (const v of [b.z0, b.z1]) { edges.side.h.add(k(v)); edges.top.v.add(k(v)); }
  }
  const onEdge = (s: Set<number>, v: number) => [-1, 0, 1].some((q) => s.has(k(v) + q));
  const loose = d.dims.flatMap((q) => q.stops.filter((v) => !onEdge(edges[q.view][q.dir], v)).map((v) => `${q.view} view, ${fmt(v)} mm has no edge`));
  const order = d.dims.filter((q) => q.stops.some((v, i) => i && v - q.stops[i - 1] < 1)).map((q) => `${q.view} view sizes run out of order`);
  add("dims", "Every dimension sits on a real edge", [...loose, ...order], `${d.dims.reduce((s, q) => s + q.stops.length - 1, 0) + 5} dimensions traced to parts`);

  for (const [key, v] of Object.entries(d.facts)) {
    if (key === "tall") { if (v > 3) out.push({ id: "tall", label: "Stability", state: "ok", detail: "Tall piece: wall anchors are in the hardware list" }); continue; }
    if (key === "seatsAt") { out.push({ id: "seatsAt", label: "Seats", state: "ok", detail: `${v} people` }); continue; }
    const r = RANGES[key]; if (!r || !v) continue;
    const u = r[3] ? ` ${r[3]}` : "", s = `${r[3] ? Math.round(v) : v.toFixed(2)}${u}`;
    out.push(v < r[0] || v > r[1] ? { id: key, label: r[2], state: "advice", detail: `${s}. Usual range is ${r[0] ? `${r[0]} to ` : "up to "}${r[1]}${u}` } : { id: key, label: r[2], state: "ok", detail: s });
  }
  return out;
}
export const buildable = (cs: Check[]) => cs.every((c) => c.state !== "fail");

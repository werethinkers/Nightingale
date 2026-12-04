// DXF export (plan + shop drawing) and DXF/DWG wall-to-room conversion. Pure TypeScript, runs
// on client and server. Units are millimetres ($INSUNITS 4). DXF R12 ASCII, which AutoCAD,
// BricsCAD, LibreCAD, DraftSight and ezdxf all read.
import { type Plan, type Furniture, type CadData, type Room, type RoomKind, openingGeom, roomAreaSqm, uid, isOutdoor } from "./plan";
import { wallSegments } from "./walls";
import { FURNITURE_CATALOG, buildComponents, bom, type Component } from "./furniture";
import { formatFtIn } from "./units";

export const PLAN_LAYERS = [
  { name: "WALLS", color: 7 }, { name: "DOORS", color: 30 }, { name: "WINDOWS", color: 4 },
  { name: "FURNITURE", color: 8 }, { name: "DIMENSIONS", color: 3 }, { name: "ANNOTATIONS", color: 2 },
] as const;
type Layer = (typeof PLAN_LAYERS)[number]["name"] | string;

class Dxf {
  private ents: string[] = [];
  constructor(private layers: { name: string; color: number; ltype?: string }[]) {}
  private f(n: number) { return (Math.round(n * 1000) / 1000).toString(); }
  line(l: Layer, x1: number, y1: number, x2: number, y2: number) {
    if (Math.hypot(x2 - x1, y2 - y1) < 0.01) return;
    this.ents.push(`0\nLINE\n8\n${l}\n10\n${this.f(x1)}\n20\n${this.f(y1)}\n30\n0\n11\n${this.f(x2)}\n21\n${this.f(y2)}\n31\n0`);
  }
  rect(l: Layer, x: number, y: number, w: number, h: number) { this.line(l, x, y, x + w, y); this.line(l, x + w, y, x + w, y + h); this.line(l, x + w, y + h, x, y + h); this.line(l, x, y + h, x, y); }
  arc(l: Layer, cx: number, cy: number, r: number, a0: number, a1: number) {
    this.ents.push(`0\nARC\n8\n${l}\n10\n${this.f(cx)}\n20\n${this.f(cy)}\n30\n0\n40\n${this.f(r)}\n50\n${this.f(a0)}\n51\n${this.f(a1)}`);
  }
  circle(l: Layer, cx: number, cy: number, r: number) { this.ents.push(`0\nCIRCLE\n8\n${l}\n10\n${this.f(cx)}\n20\n${this.f(cy)}\n30\n0\n40\n${this.f(r)}`); }
  text(l: Layer, x: number, y: number, h: number, s: string, align: "left" | "center" = "left") {
    const t = s.replace(/[\r\n]+/g, " ").replace(/[^\x20-\x7E]/g, (c) => (c === "×" ? "x" : c === "²" ? "2" : c === "₹" ? "Rs " : c === "–" || c === "—" ? "-" : c === "·" ? "-" : "?"));
    this.ents.push(align === "center"
      ? `0\nTEXT\n8\n${l}\n10\n${this.f(x)}\n20\n${this.f(y)}\n30\n0\n40\n${this.f(h)}\n1\n${t}\n72\n1\n11\n${this.f(x)}\n21\n${this.f(y)}\n31\n0`
      : `0\nTEXT\n8\n${l}\n10\n${this.f(x)}\n20\n${this.f(y)}\n30\n0\n40\n${this.f(h)}\n1\n${t}`);
  }
  /** Linear dimension drawn as primitives (line, ticks, text) so every reader shows it the same. */
  dim(l: Layer, x1: number, y1: number, x2: number, y2: number, off: number, label: string, th: number) {
    const horiz = Math.abs(y2 - y1) < Math.abs(x2 - x1);
    if (horiz) {
      const y = y1 + off; this.line(l, x1, y, x2, y); this.line(l, x1, y1, x1, y + Math.sign(off) * th * 0.6); this.line(l, x2, y2, x2, y + Math.sign(off) * th * 0.6);
      for (const x of [x1, x2]) this.line(l, x - th * 0.3, y - th * 0.3, x + th * 0.3, y + th * 0.3);
      this.text(l, (x1 + x2) / 2, y + th * 0.4, th, label, "center");
    } else {
      const x = x1 + off; this.line(l, x, y1, x, y2); this.line(l, x1, y1, x + Math.sign(off) * th * 0.6, y1); this.line(l, x2, y2, x + Math.sign(off) * th * 0.6, y2);
      for (const y of [y1, y2]) this.line(l, x - th * 0.3, y - th * 0.3, x + th * 0.3, y + th * 0.3);
      this.text(l, x + th * 0.5, (y1 + y2) / 2, th, label);
    }
  }
  toString() {
    const lt = `0\nTABLE\n2\nLTYPE\n70\n2\n0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n0\nLTYPE\n2\nDASHED\n70\n0\n3\n__ __ __\n72\n65\n73\n2\n40\n15.0\n49\n10.0\n49\n-5.0\n0\nENDTAB`;
    const ly = `0\nTABLE\n2\nLAYER\n70\n${this.layers.length + 1}\n0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS\n` +
      this.layers.map((x) => `0\nLAYER\n2\n${x.name}\n70\n0\n62\n${x.color}\n6\n${x.ltype ?? "CONTINUOUS"}`).join("\n") + `\n0\nENDTAB`;
    return [
      "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n9\n$MEASUREMENT\n70\n1\n0\nENDSEC",
      `0\nSECTION\n2\nTABLES\n${lt}\n${ly}\n0\nENDSEC`,
      "0\nSECTION\n2\nBLOCKS\n0\nENDSEC",
      `0\nSECTION\n2\nENTITIES\n${this.ents.join("\n")}\n0\nENDSEC`,
      "0\nEOF\n",
    ].join("\n");
  }
}

/** Plan to DXF. DXF Y points up, the plan's Y points south, so y is negated. */
export function planToDxf(plan: Plan): string {
  const d = new Dxf([...PLAN_LAYERS]);
  const Y = (y: number) => -y;
  // walls: both faces, cut at openings, end caps at free ends
  for (const s of wallSegments(plan)) {
    const half = s.thick / 2;
    const L = s.horiz ? s.x2 - s.x1 : s.y2 - s.y1;
    const cuts = [...s.openings].sort((a, b) => a.a - b.a);
    const solid: [number, number][] = []; let t = 0;
    for (const o of cuts) { if (o.a > t) solid.push([t, o.a]); t = Math.max(t, o.b); }
    if (t < L) solid.push([t, L]);
    for (const [a, b] of solid) {
      if (s.horiz) {
        d.line("WALLS", s.x1 + a, Y(s.y1 - half), s.x1 + b, Y(s.y1 - half)); d.line("WALLS", s.x1 + a, Y(s.y1 + half), s.x1 + b, Y(s.y1 + half));
        if (a > 0) d.line("WALLS", s.x1 + a, Y(s.y1 - half), s.x1 + a, Y(s.y1 + half));
        if (b < L) d.line("WALLS", s.x1 + b, Y(s.y1 - half), s.x1 + b, Y(s.y1 + half));
      } else {
        d.line("WALLS", s.x1 - half, Y(s.y1 + a), s.x1 - half, Y(s.y1 + b)); d.line("WALLS", s.x1 + half, Y(s.y1 + a), s.x1 + half, Y(s.y1 + b));
        if (a > 0) d.line("WALLS", s.x1 - half, Y(s.y1 + a), s.x1 + half, Y(s.y1 + a));
        if (b < L) d.line("WALLS", s.x1 - half, Y(s.y1 + b), s.x1 + half, Y(s.y1 + b));
      }
    }
  }
  // openings
  for (const o of plan.openings) {
    const g = openingGeom(plan, o); if (!g) continue;
    if (o.kind === "window") {
      for (const k of [-40, 0, 40]) g.horiz ? d.line("WINDOWS", g.x1, Y(g.y1 + k), g.x2, Y(g.y2 + k)) : d.line("WINDOWS", g.x1 + k, Y(g.y1), g.x2 + k, Y(g.y2));
      d.text("WINDOWS", (g.x1 + g.x2) / 2, Y((g.y1 + g.y2) / 2) + 200, 100, `W ${o.width}x${o.height} sill ${o.sill}`, "center");
    } else if (o.kind === "door") {
      const into = { n: 1, s: -1, w: 1, e: -1 }[o.side] * ((o.swing ?? "in") === "in" ? 1 : -1);
      const hx = g.x1, hy = g.y1, w = o.width;
      const leaf = g.horiz ? { x: hx, y: hy + into * w } : { x: hx + into * w, y: hy };
      d.line("DOORS", hx, Y(hy), leaf.x, Y(leaf.y));
      // arc from the leaf to the far jamb, angles in DXF space (y up)
      const ang = (x: number, y: number) => (Math.atan2(Y(y) - Y(hy), x - hx) * 180) / Math.PI;
      const far = g.horiz ? { x: hx + w, y: hy } : { x: hx, y: hy + w };
      let a0 = ang(leaf.x, leaf.y), a1 = ang(far.x, far.y);
      if (((a1 - a0 + 360) % 360) > 180) [a0, a1] = [a1, a0];
      d.arc("DOORS", hx, Y(hy), w, (a0 + 360) % 360, (a1 + 360) % 360);
      d.text("DOORS", (g.x1 + g.x2) / 2, Y((g.y1 + g.y2) / 2) - 250, 100, `D ${o.width}x${o.height}`, "center");
    }
  }
  // furniture footprints (rotated rectangles are axis-aligned in plan: w/h already swapped)
  for (const f of plan.furniture) {
    d.rect("FURNITURE", f.x, Y(f.y + f.h), f.w, f.h);
    const c = FURNITURE_CATALOG[f.kind];
    if (f.kind !== "rug") d.line("FURNITURE", f.x, Y(f.y), f.x + f.w, Y(f.y + f.h));
    d.text("FURNITURE", f.x + f.w / 2, Y(f.y + f.h / 2), Math.min(120, f.w / 8), `${c.code ?? ""} ${c.name}`.trim(), "center");
  }
  for (const l of plan.lights) { d.circle("FURNITURE", l.x, Y(l.y), 90); d.line("FURNITURE", l.x - 64, Y(l.y - 64), l.x + 64, Y(l.y + 64)); d.line("FURNITURE", l.x - 64, Y(l.y + 64), l.x + 64, Y(l.y - 64)); }
  // room names, areas and dimensions
  for (const r of plan.rooms) {
    d.text("ANNOTATIONS", r.x + r.w / 2, Y(r.y + r.h / 2) + 60, 180, r.name.toUpperCase(), "center");
    d.text("ANNOTATIONS", r.x + r.w / 2, Y(r.y + r.h / 2) - 220, 120, `${formatFtIn(r.w)} x ${formatFtIn(r.h)} (${roomAreaSqm(r).toFixed(2)} m2)`, "center");
    d.dim("DIMENSIONS", r.x, Y(r.y), r.x + r.w, Y(r.y), -350, `${Math.round(r.w)}`, 90);
    d.dim("DIMENSIONS", r.x + r.w, Y(r.y), r.x + r.w, Y(r.y + r.h), -350, `${Math.round(r.h)}`, 90);
  }
  const fp = plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height };
  d.dim("DIMENSIONS", fp.x, Y(fp.y + fp.h), fp.x + fp.w, Y(fp.y + fp.h), -900, `OVERALL ${Math.round(fp.w)} (${formatFtIn(fp.w)})`, 140);
  d.dim("DIMENSIONS", fp.x, Y(fp.y), fp.x, Y(fp.y + fp.h), -900, `OVERALL ${Math.round(fp.h)} (${formatFtIn(fp.h)})`, 140);
  d.text("ANNOTATIONS", fp.x, Y(fp.y + fp.h) - 1600, 250, `${plan.name} - Rev ${plan.revision} - Nightingale - all dimensions in mm`);
  return d.toString();
}

// ------------------------------------------------------------------ shop drawing
export const SHEETS = { A1: [841, 594], A2: [594, 420], A3: [420, 297] } as const;
export type SheetSize = keyof typeof SHEETS;

/** Orthographic projection of the parametric components: front (x–y), side (z–y), top (x–z), section. */
export function projectViews(comps: Component[]) {
  type R = { no: number; x: number; y: number; w: number; h: number; group: string };
  const front: R[] = [], side: R[] = [], top: R[] = [];
  for (const c of comps) for (const at of c.at) {
    const [w, h, d] = c.size;
    if (!(w > 0 && h > 0 && d > 0)) continue;
    front.push({ no: c.no, x: at[0] - w / 2, y: at[1] - h / 2, w, h, group: c.group });
    side.push({ no: c.no, x: at[2] - d / 2, y: at[1] - h / 2, w: d, h, group: c.group });
    top.push({ no: c.no, x: at[0] - w / 2, y: at[2] - d / 2, w, h: d, group: c.group });
  }
  return { front, side, top };
}

export function shopDrawingDxf(f: Furniture, opts: { sheet?: SheetSize; project?: string; revision?: string } = {}): string {
  const sheet = SHEETS[opts.sheet ?? "A2"];
  const c = FURNITURE_CATALOG[f.kind];
  const turned = f.rot === 90 || f.rot === 270;
  const W = turned ? f.h : f.w, D = turned ? f.w : f.h;
  const params: Record<string, number | string> = { ...(f.params ?? {}), width: W, depth: D };
  const comps = buildComponents(f.kind, params, W, D);
  const H = Number(params.height ?? c.height);
  const v = projectViews(comps);
  // sheet in paper mm; views drawn at 1:S in model space = paper × S so that the sheet border is right
  const S = Math.ceil(Math.max((W + D + 600) / (sheet[0] * 0.62), (H + D + 600) / (sheet[1] * 0.75)) / 5) * 5;
  const PW = sheet[0] * S, PH = sheet[1] * S, m = 10 * S;
  const d = new Dxf([{ name: "BORDER", color: 7 }, { name: "OUTLINE", color: 7 }, { name: "HIDDEN", color: 8, ltype: "DASHED" }, { name: "DIMENSIONS", color: 3 }, { name: "BALLOONS", color: 1 }, { name: "TITLE", color: 2 }]);
  d.rect("BORDER", m, m, PW - 2 * m, PH - 2 * m);
  const fx = 3 * m, fy = PH - 3 * m - H; // front view origin (bottom-left of the piece)
  const sx = fx + W + 4 * m, tx = fx, ty = fy - D - 4 * m;
  const draw = (rs: { x: number; y: number; w: number; h: number; group: string }[], ox: number, oy: number, cx: number, flipY = false) => {
    for (const r of rs) d.rect(r.group === "hardware" || r.group === "upholstery" ? "HIDDEN" : "OUTLINE", ox + (r.x + cx), flipY ? oy - r.y - r.h : oy + r.y, r.w, r.h);
  };
  draw(v.front, fx, fy, W / 2); draw(v.side, sx, fy, D / 2); draw(v.top, tx, ty, W / 2, true);
  d.text("TITLE", fx, fy + H + 2 * m, 4 * S, "FRONT ELEVATION"); d.text("TITLE", sx, fy + H + 2 * m, 4 * S, "SIDE ELEVATION"); d.text("TITLE", tx, ty + 2 * m, 4 * S, "PLAN (TOP)");
  d.dim("DIMENSIONS", fx, fy, fx + W, fy, -2 * m, `${W}`, 3 * S); d.dim("DIMENSIONS", fx + W, fy, fx + W, fy + H, 2 * m, `${H}`, 3 * S);
  d.dim("DIMENSIONS", sx, fy, sx + D, fy, -2 * m, `${D}`, 3 * S);
  // balloons on the front view, one per BOM line
  const seen = new Set<number>();
  for (const r of v.front) {
    if (seen.has(r.no)) continue; seen.add(r.no);
    const bx = fx + r.x + W / 2 + r.w / 2, by = fy + r.y + r.h / 2;
    const lx = fx - 1.5 * m - (r.no % 2) * 2 * m, ly = fy + H - (r.no * (H / Math.max(seen.size + 6, 12)));
    d.line("BALLOONS", bx, by, lx + 2.5 * S, ly); d.circle("BALLOONS", lx, ly, 2.5 * S); d.text("BALLOONS", lx, ly - 1.2 * S, 2.6 * S, String(r.no), "center");
  }
  // BOM table and title block on the right
  const rows = bom(f.kind, params, W, D);
  const bx = PW - m - 160 * S, rowH = 6 * S;
  let y = PH - 2 * m;
  d.text("TITLE", bx, y, 4 * S, "BILL OF MATERIALS"); y -= rowH * 1.4;
  for (const r of rows) {
    d.text("TITLE", bx, y, 2.4 * S, `${String(r.no).padStart(2, " ")}  ${r.component.slice(0, 38)}  ${r.qty} ${r.unit}  ${r.size}`);
    d.text("TITLE", bx + 4 * S, y - 3 * S, 2 * S, `${r.material} ${r.finish !== "—" ? "/ " + r.finish : ""}`.slice(0, 70));
    y -= rowH * 1.3;
  }
  const tb = { x: PW - m - 160 * S, y: m, w: 160 * S, h: 40 * S };
  d.rect("TITLE", tb.x, tb.y, tb.w, tb.h);
  d.text("TITLE", tb.x + 4 * S, tb.y + tb.h - 8 * S, 5 * S, `${c.code ?? ""} ${c.name}`.trim());
  d.text("TITLE", tb.x + 4 * S, tb.y + tb.h - 16 * S, 3 * S, `${opts.project ?? "Nightingale project"} - Rev ${f.revision ?? opts.revision ?? "A"}`);
  d.text("TITLE", tb.x + 4 * S, tb.y + tb.h - 23 * S, 3 * S, `Scale 1:${S} on ${opts.sheet ?? "A2"} - mm - ${W} W x ${D} D x ${H} H`);
  d.text("TITLE", tb.x + 4 * S, tb.y + 6 * S, 2.6 * S, "Drawn with Nightingale. Verify all dimensions on site.");
  return d.toString();
}

// ------------------------------------------------------------------ CAD walls → rooms
const KIND_WORDS: [RegExp, RoomKind][] = [
  [/bed|master|kids|guest/i, "bedroom"], [/living|lounge|drawing|hall/i, "living"], [/dining/i, "dining"], [/kitchen/i, "kitchen"],
  [/toilet|bath|wc|wash ?room/i, "toilet"], [/puja|pooja|prayer/i, "puja"], [/stair/i, "stair"], [/study|office/i, "study"],
  [/utility/i, "utility"], [/wash/i, "wash"], [/porch|parking|car/i, "porch"], [/sit ?out|verandah|veranda/i, "sitout"], [/garden|lawn/i, "garden"],
  [/passage|corridor|lobby/i, "passage"], [/balcony/i, "balcony"], [/store/i, "store"],
];
const cluster = (vals: number[], tol: number) => {
  const s = [...vals].sort((a, b) => a - b); const out: number[][] = [];
  for (const v of s) { const last = out[out.length - 1]; if (last && v - last[last.length - 1] <= tol) last.push(v); else out.push([v]); }
  return out.map((g) => ({ v: g.reduce((a, b) => a + b, 0) / g.length, lo: g[0], hi: g[g.length - 1] }));
};

/**
 * Convert the wall layer of an imported drawing into rectangular rooms that tile the building.
 * Double wall lines collapse to centrelines (faces within 300 mm), edges count as walls when
 * at least half their length is drawn (so doorways don't merge rooms), regions open to the
 * outside are dropped, and room names come from the drawing's own text.
 */
export function roomsFromCad(cad: CadData, opts: { onlyBounds?: { minX: number; maxX: number; minY: number; maxY: number } } = {}): { rooms: Room[]; doors: { roomId: string; side: "n" | "s" | "e" | "w"; offset: number; width: number }[]; warnings: string[] } {
  const warnings: string[] = [];
  const wallLayers = new Set(cad.layers.map((l, i) => (l.isWall ? i : -1)).filter((i) => i >= 0));
  const b = opts.onlyBounds;
  const segs: { x1: number; y1: number; x2: number; y2: number }[] = [];
  let slanted = 0;
  for (let i = 0; i < cad.segs.length; i += 5) {
    if (wallLayers.size && !wallLayers.has(cad.segs[i + 4])) continue;
    let [x1, y1, x2, y2] = cad.segs.slice(i, i + 4);
    if (b && (Math.min(x1, x2) < b.minX - 1 || Math.max(x1, x2) > b.maxX + 1 || Math.min(y1, y2) < b.minY - 1 || Math.max(y1, y2) > b.maxY + 1)) continue;
    const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    if (Math.hypot(dx, dy) < 200) continue;
    if (dy < dx * 0.02) { y1 = y2 = (y1 + y2) / 2; } else if (dx < dy * 0.02) { x1 = x2 = (x1 + x2) / 2; } else { if (Math.hypot(dx, dy) > 1500) slanted++; continue; } // orthogonal walls only
    segs.push({ x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) });
  }
  if (slanted >= 2) warnings.push(`${slanted} slanted walls were skipped: rooms are kept rectangular so the plan tiles exactly. Draw the rooms behind slanted walls with the Room tool over the drawing.`);
  if (!wallLayers.size) warnings.push("No layer is named like a wall layer, so every line was treated as a wall. Rename the wall layer to WALLS for a cleaner result.");
  if (segs.length < 4) return { rooms: [], doors: [], warnings: [...warnings, "Not enough straight wall lines to find rooms."] };
  const xs = cluster(segs.filter((s) => s.x1 === s.x2).map((s) => s.x1), 300);
  const ys = cluster(segs.filter((s) => s.y1 === s.y2).map((s) => s.y1), 300);
  const snapX = (v: number) => xs.reduce((a, c) => (Math.abs(c.v - v) < Math.abs(a.v - v) ? c : a)).v;
  const snapY = (v: number) => ys.reduce((a, c) => (Math.abs(c.v - v) < Math.abs(a.v - v) ? c : a)).v;
  const V = segs.filter((s) => s.x1 === s.x2).map((s) => ({ x: snapX(s.x1), a: s.y1, b: s.y2 }));
  const Hs = segs.filter((s) => s.y1 === s.y2).map((s) => ({ y: snapY(s.y1), a: s.x1, b: s.x2 }));
  const X = xs.map((c) => c.v), Yv = ys.map((c) => c.v);
  const coverage = (list: { k: number; a: number; b: number }[], k: number, a: number, bb: number) => {
    const iv = list.filter((s) => Math.abs(s.k - k) < 1 && s.b > a && s.a < bb).map((s) => [Math.max(a, s.a), Math.min(bb, s.b)] as [number, number]).sort((p, q) => p[0] - q[0]);
    let cov = 0, end = a; for (const [p, q] of iv) { if (q > end) { cov += q - Math.max(p, end); end = q; } }
    return cov / (bb - a);
  };
  const holes = (list: { k: number; a: number; b: number }[], k: number, a: number, bb: number) => {
    const iv = list.filter((s) => Math.abs(s.k - k) < 1 && s.b > a && s.a < bb).map((s) => [Math.max(a, s.a), Math.min(bb, s.b)] as [number, number]).sort((p, q) => p[0] - q[0]);
    const out: [number, number][] = []; let end = a;
    for (const [p, q] of iv) { if (p > end) out.push([end, p]); end = Math.max(end, q); }
    if (end < bb) out.push([end, bb]);
    return out.filter(([p, q]) => q - p >= 600).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
  };
  const vl = V.map((s) => ({ k: s.x, a: s.a, b: s.b })), hl = Hs.map((s) => ({ k: s.y, a: s.a, b: s.b }));
  // For finding enclosed space, doorways and windows count as closed: on each wall line, a gap of
  // up to DOORWAY between two wall pieces is bridged. Without this, rooms flood into each other
  // through their doors and out of the front door, and get dropped as "open". The raw lines (vl/hl)
  // are still used to place the doors themselves.
  const DOORWAY = 1800;
  const close = (list: { k: number; a: number; b: number }[]) => {
    const by = new Map<number, [number, number][]>();
    for (const s of list) { const k = Math.round(s.k); (by.get(k) ?? by.set(k, []).get(k)!).push([s.a, s.b]); }
    const out: { k: number; a: number; b: number }[] = [];
    for (const [k, iv] of by) {
      iv.sort((p, q) => p[0] - q[0]);
      let [a, b] = iv[0];
      for (const [p, q] of iv.slice(1)) { if (p - b <= DOORWAY) b = Math.max(b, q); else { out.push({ k, a, b }); [a, b] = [p, q]; } }
      out.push({ k, a, b });
    }
    return out;
  };
  const vc = close(vl), hc = close(hl);
  const nx = X.length - 1, ny = Yv.length - 1;
  if (nx < 1 || ny < 1) return { rooms: [], doors: [], warnings: [...warnings, "Walls don't enclose any space."] };
  const wallE = (i: number, j: number) => coverage(vc, X[i + 1], Yv[j], Yv[j + 1]); // between cell (i,j) and (i+1,j)
  const wallS = (i: number, j: number) => coverage(hc, Yv[j + 1], X[i], X[i + 1]);
  const wallW0 = (j: number) => coverage(vc, X[0], Yv[j], Yv[j + 1]);
  const wallN0 = (i: number) => coverage(hc, Yv[0], X[i], X[i + 1]);
  const region = Array.from({ length: nx }, () => new Array(ny).fill(-1));
  let nr = 0;
  const open: boolean[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (region[i][j] >= 0) continue;
    const stack = [[i, j]]; region[i][j] = nr; let outside = false;
    while (stack.length) {
      const [a, c] = stack.pop()!;
      const nb: [number, number, number][] = [
        [a + 1, c, a + 1 < nx ? wallE(a, c) : coverage(vc, X[nx], Yv[c], Yv[c + 1])],
        [a - 1, c, a - 1 >= 0 ? wallE(a - 1, c) : wallW0(c)],
        [a, c + 1, c + 1 < ny ? wallS(a, c) : coverage(hc, Yv[ny], X[a], X[a + 1])],
        [a, c - 1, c - 1 >= 0 ? wallS(a, c - 1) : wallN0(a)],
      ];
      for (const [p, q, cov] of nb) {
        if (cov >= 0.5) continue;
        if (p < 0 || q < 0 || p >= nx || q >= ny) { outside = true; continue; }
        if (region[p][q] < 0) { region[p][q] = nr; stack.push([p, q]); }
      }
    }
    open[nr++] = outside;
  }
  // each enclosed region → rectangles (row-wise merge of cells), named from drawing text
  const rooms: Room[] = [];
  const doors: { roomId: string; side: "n" | "s" | "e" | "w"; offset: number; width: number }[] = [];
  const counts = new Map<string, number>();
  for (let rId = 0; rId < nr; rId++) {
    if (open[rId]) continue;
    const cells: [number, number][] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (region[i][j] === rId) cells.push([i, j]);
    const i0 = Math.min(...cells.map((c) => c[0])), i1 = Math.max(...cells.map((c) => c[0])), j0 = Math.min(...cells.map((c) => c[1])), j1 = Math.max(...cells.map((c) => c[1]));
    const rects: { x: number; y: number; w: number; h: number }[] = [];
    if (cells.length === (i1 - i0 + 1) * (j1 - j0 + 1)) rects.push({ x: X[i0], y: Yv[j0], w: X[i1 + 1] - X[i0], h: Yv[j1 + 1] - Yv[j0] });
    else {
      warnings.push("An L-shaped or irregular room was split into rectangles; rename the parts if needed.");
      for (let j = j0; j <= j1; j++) {
        let i = i0;
        while (i <= i1) { if (region[i][j] !== rId) { i++; continue; } const s = i; while (i <= i1 && region[i][j] === rId) i++; rects.push({ x: X[s], y: Yv[j], w: X[i] - X[s], h: Yv[j + 1] - Yv[j] }); }
      }
    }
    // Rows of the grid cut irregular rooms into strips; stack strips that share the same span back together.
    rects.sort((p, q) => p.x - q.x || p.y - q.y);
    for (let k = 0; k < rects.length; k++) for (let m = k + 1; m < rects.length; m++) {
      const p = rects[k], q = rects[m];
      if (Math.abs(p.x - q.x) < 1 && Math.abs(p.w - q.w) < 1 && Math.abs(p.y + p.h - q.y) < 1) { p.h += q.h; rects.splice(m, 1); m = k; }
    }
    for (const rc of rects) {
      if (rc.w < 600 || rc.h < 600) continue;
      const label = cad.texts.filter((t) => t.x > rc.x && t.x < rc.x + rc.w && t.y > rc.y && t.y < rc.y + rc.h && /[a-z]{3,}/i.test(t.text) && !/^\d/.test(t.text)).sort((a, b) => b.h - a.h)[0];
      const dimText = cad.texts.find((t) => t.x > rc.x && t.x < rc.x + rc.w && t.y > rc.y && t.y < rc.y + rc.h && /\d+\s*['’x×X]/.test(t.text));
      const kind = KIND_WORDS.find(([re]) => label && re.test(label.text))?.[1] ?? "other";
      let name = label?.text.trim().replace(/\s+/g, " ") ?? "Room";
      name = name.length > 30 ? name.slice(0, 30) : name;
      const n = (counts.get(name) ?? 0) + 1; counts.set(name, n);
      const id = uid("r");
      rooms.push({ id, name: n > 1 ? `${name} ${n}` : name, kind, ...rc, wallColor: "warm-white", floor: isOutdoor({ kind } as Room) ? "lawn-grass" : "vitrified-tile", labelled: dimText?.text });
    }
  }
  // doorways: shared edges that are partly open
  for (const a of rooms) for (const c of rooms) {
    if (a.id >= c.id) continue;
    if (Math.abs(a.x + a.w - c.x) < 1) {
      const lo = Math.max(a.y, c.y), hi = Math.min(a.y + a.h, c.y + c.h);
      const h = hi - lo > 700 ? holes(vl, c.x, lo, hi)[0] : undefined;
      if (h) doors.push({ roomId: a.id, side: "e", offset: Math.round(h[0] - a.y), width: Math.min(1200, Math.round((h[1] - h[0]) / 10) * 10) });
    }
    if (Math.abs(a.y + a.h - c.y) < 1) {
      const lo = Math.max(a.x, c.x), hi = Math.min(a.x + a.w, c.x + c.w);
      const h = hi - lo > 700 ? holes(hl, c.y, lo, hi)[0] : undefined;
      if (h) doors.push({ roomId: a.id, side: "s", offset: Math.round(h[0] - a.x), width: Math.min(1200, Math.round((h[1] - h[0]) / 10) * 10) });
    }
  }
  return { rooms, doors, warnings: [...new Set(warnings)] };
}

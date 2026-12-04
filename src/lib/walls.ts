// Wall graph derived from room rectangles. Shared walls are drawn once; exterior walls are 230 mm,
// interior 115 mm; openings are attached to the segment they sit on. Used by 2D, 3D and DXF so they agree.
import { type Plan, type Opening, isOutdoor, openingGeom } from "./plan";

export type WallOpening = { id: string; kind: Opening["kind"]; a: number; b: number; sill: number; height: number; swing?: "in" | "out"; side: Opening["side"]; roomId: string };
export type WallSeg = {
  x1: number; y1: number; x2: number; y2: number; horiz: boolean;
  thick: number; height: number; exterior: boolean; compound: boolean;
  rooms: string[]; openings: WallOpening[];
};

export const EXT_WALL = 230;
export const INT_WALL = 115;

type Edge = { c: number; a: number; b: number; roomId: string; side: -1 | 1 }; // side: room lies on the -1 (before) or +1 (after) side of the line

export function wallSegments(plan: Plan): WallSeg[] {
  const out: WallSeg[] = [];
  const indoor = new Map(plan.rooms.map((r) => [r.id, !isOutdoor(r)]));
  for (const horiz of [true, false]) {
    const edges: Edge[] = [];
    for (const r of plan.rooms) {
      if (horiz) { edges.push({ c: r.y, a: r.x, b: r.x + r.w, roomId: r.id, side: 1 }); edges.push({ c: r.y + r.h, a: r.x, b: r.x + r.w, roomId: r.id, side: -1 }); }
      else { edges.push({ c: r.x, a: r.y, b: r.y + r.h, roomId: r.id, side: 1 }); edges.push({ c: r.x + r.w, a: r.y, b: r.y + r.h, roomId: r.id, side: -1 }); }
    }
    const lines = new Map<number, Edge[]>();
    for (const e of edges) { const k = Math.round(e.c); lines.set(k, [...(lines.get(k) ?? []), e]); }
    for (const [c, es] of lines) {
      const cuts = [...new Set(es.flatMap((e) => [Math.round(e.a), Math.round(e.b)]))].sort((p, q) => p - q);
      let cur: WallSeg | null = null;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i], b = cuts[i + 1];
        if (b - a < 1) continue;
        const mid = (a + b) / 2;
        const on = es.filter((e) => e.a <= mid && e.b >= mid);
        const before = on.find((e) => e.side === -1), after = on.find((e) => e.side === 1);
        const anyIndoor = on.some((e) => indoor.get(e.roomId));
        const exterior = !before || !after || !indoor.get(before.roomId) || !indoor.get(after.roomId);
        const compound = !anyIndoor && (!before || !after); // plot boundary of an outdoor space
        if (!anyIndoor && !compound) { cur = null; continue; }
        const thick = compound ? 150 : exterior ? EXT_WALL : INT_WALL;
        const height = compound ? 1000 : plan.wallHeight;
        const rooms = on.map((e) => e.roomId);
        if (cur && cur.thick === thick && cur.height === height && (horiz ? cur.x2 : cur.y2) === a && cur.rooms.join() === rooms.join()) {
          if (horiz) cur.x2 = b; else cur.y2 = b;
        } else {
          cur = horiz
            ? { x1: a, y1: c, x2: b, y2: c, horiz, thick, height, exterior, compound, rooms, openings: [] }
            : { x1: c, y1: a, x2: c, y2: b, horiz, thick, height, exterior, compound, rooms, openings: [] };
          out.push(cur);
        }
      }
    }
  }
  for (const o of plan.openings) {
    const g = openingGeom(plan, o);
    if (!g) continue;
    for (const s of out) {
      if (s.horiz !== g.horiz) continue;
      if (g.horiz ? Math.abs(s.y1 - g.y1) > 1 : Math.abs(s.x1 - g.x1) > 1) continue;
      const s0 = g.horiz ? s.x1 : s.y1, s1 = g.horiz ? s.x2 : s.y2;
      const o0 = g.horiz ? g.x1 : g.y1, o1 = g.horiz ? g.x2 : g.y2;
      const a = Math.max(s0, o0), b = Math.min(s1, o1);
      if (b - a > 1) s.openings.push({ id: o.id, kind: o.kind, a: a - s0, b: b - s0, sill: o.sill, height: o.height, swing: o.swing, side: o.side, roomId: o.roomId });
    }
  }
  return out;
}

/** Wall pieces after cutting openings: [start, end, bottom, top] along each segment. */
export function wallPieces(s: WallSeg): { a: number; b: number; z0: number; z1: number }[] {
  const len = s.horiz ? s.x2 - s.x1 : s.y2 - s.y1;
  const ops = [...s.openings].sort((p, q) => p.a - q.a);
  const out: { a: number; b: number; z0: number; z1: number }[] = [];
  let x = 0;
  for (const o of ops) {
    if (o.a > x) out.push({ a: x, b: o.a, z0: 0, z1: s.height });
    if (o.sill > 0) out.push({ a: o.a, b: o.b, z0: 0, z1: o.sill });
    const top = o.sill + o.height;
    if (top < s.height) out.push({ a: o.a, b: o.b, z0: top, z1: s.height });
    x = Math.max(x, o.b);
  }
  if (x < len) out.push({ a: x, b: len, z0: 0, z1: s.height });
  return out.filter((p) => p.b - p.a > 1 && p.z1 - p.z0 > 1);
}

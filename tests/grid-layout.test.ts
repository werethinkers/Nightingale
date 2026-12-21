import { describe, expect, it } from "vitest";
import { buildFromGrid, envelopeOf, normaliseRun } from "../src/lib/design-ai/grid";
import { reportFor, roomProgramme, type HomeBrief } from "../src/lib/generator";
import { layoutInput } from "../src/lib/design-ai/input";
import { opensBetween, unreachableRooms, findGaps, findOverlaps, MIN_ROOM, isOutdoor, roomAreaSqm } from "../src/lib/plan";
import { DEFAULT_REQUIREMENTS, syncFloorPlan, toBrief, type Requirements } from "../src/lib/requirements";
import type { CellRoom, LayoutResult } from "../src/lib/design-ai/contract";

const B = (type: string, attached: boolean, dressing: boolean) => ({ type, attached, dressing });
const brief = (over: Partial<Requirements>): HomeBrief => toBrief(syncFloorPlan({ ...DEFAULT_REQUIREMENTS, ...over } as Requirements));

/** A plain tiling of the grid: each floor's rooms laid out in reading order, rows filled left to right.
 *  It is deliberately dumb — the point is to prove the engine accepts and corrects a well-formed answer. */
function packed(b: HomeBrief, nc = 6): LayoutResult {
  const prog = roomProgramme(b);
  const env = envelopeOf(b);
  const nr = Math.max(...prog.map((f) => Math.ceil(f.rooms.length / nc)), 2);
  const floors = prog.map((f) => {
    const rooms: CellRoom[] = [];
    const k = f.rooms.length;
    // how many rooms sit in each row, at least one, the last row taking what is left
    const per: number[] = [];
    for (let i = 0; i < nr; i++) per.push(Math.max(1, Math.floor(k / nr) + (i < k % nr ? 1 : 0)));
    let used = per.reduce((a, c) => a + c, 0);
    for (let i = nr - 1; used > k && i >= 0; i--) while (per[i] > 1 && used > k) { per[i]--; used--; }
    let at = 0;
    for (let r = 0; r < nr; r++) {
      const n = Math.min(per[r], Math.max(1, k - at));
      for (let i = 0; i < n && at < k; i++, at++) {
        const room = f.rooms[at];
        const c0 = Math.round((i * nc) / n), c1 = i === n - 1 ? nc : Math.round(((i + 1) * nc) / n);
        rooms.push({ name: room.name, kind: room.kind, c0, r0: r, c1: Math.max(c0 + 1, c1), r1: r + 1 });
      }
      if (at >= k && r < nr - 1) { rooms[rooms.length - 1].r1 = nr; break; }
    }
    return { floor: f.floor, rooms };
  });
  return {
    concept: "test", floors,
    grid: { cols: Array.from({ length: nc }, () => Math.round(env.w / nc)), rows: Array.from({ length: nr }, () => Math.round(env.h / nr)) },
  };
}

describe("the grid the design layer plans", () => {
  const b = brief({
    plotW: 12192, plotD: 18288, facing: "w", floors: 2, lift: true, right: "open", rear: "open", parking: "car", vastu: "strict",
    floorPlan: [
      { beds: 1, baths: 2, spaces: ["living", "kitchen", "dining", "puja", "parking"], rooms: [B("parents", true, false)] },
      { beds: 2, baths: 2, spaces: ["lounge"], rooms: [B("master", true, true), B("kids", true, false)] },
    ],
  } as never);

  it("turns a well-formed grid into floors that tile the plot exactly", () => {
    const g = buildFromGrid(b, packed(b));
    expect(g.plans.length).toBe(2);
    for (const p of g.plans) {
      expect(findOverlaps(p)).toHaveLength(0);
      expect(findGaps(p)).toHaveLength(0);
    }
  });

  it("places every room the brief asked for, under the name the rest of the app uses", () => {
    const g = buildFromGrid(b, packed(b));
    expect(g.missing).toHaveLength(0);
    const names = g.plans.flatMap((p) => p.rooms.map((r) => r.name));
    expect(names).toContain("Parents' Bedroom");
    expect(names).toContain("Kitchen");
    expect(names).toContain("Staircase");
    expect(names).toContain("Lift");
  });

  it("grows the grid until every room meets its NBC minimum", () => {
    const g = buildFromGrid(b, packed(b));
    const under = g.plans.flatMap((p) => p.rooms.filter((r) => {
      const m = MIN_ROOM[r.kind];
      return m && !isOutdoor(r) && !r.site && r.kind !== "passage" && (roomAreaSqm(r) < m.area - 0.01 || Math.min(r.w, r.h) < m.side - 10);
    }).map((r) => `${p.name}: ${r.name}`));
    expect(under).toHaveLength(0);
  });

  it("keeps the stair and the lift on the same spot on every floor", () => {
    const g = buildFromGrid(b, packed(b));
    const core = (i: number) => g.plans[i].rooms.filter((r) => r.kind === "stair" || r.name === "Lift").map((r) => `${r.name}:${r.x},${r.y},${r.w},${r.h}`).sort().join("|");
    expect(core(0)).toBe(core(1));
    expect(core(0)).not.toBe("");
  });

  it("leaves nothing called open space, and gives every room a door", () => {
    const g = buildFromGrid(b, packed(b));
    for (const p of g.plans) {
      expect(p.rooms.map((r) => r.name).filter((n) => /open space|open bay|open hall|leftover|spare/i.test(n) && !/side open space|rear open/i.test(n))).toHaveLength(0);
      const shut = p.rooms.filter((r) => !isOutdoor(r) && !r.site && r.kind !== "passage" && !p.openings.some((o) => o.kind !== "window" && (o.roomId === r.id || opensBetween(p,o)?.some(other=>other.id===r.id))));
      expect(unreachableRooms(p).map(r=>r.name)).toEqual([]);
      expect(shut.map((r) => r.name)).toHaveLength(0);
    }
  });

  it("fills a hole the answer left, and says it had to", () => {
    const one = packed(b);
    // take a bite out of the ground floor
    const gf = one.floors[0].rooms;
    gf[gf.length - 1].c1 = Math.max(gf[gf.length - 1].c0 + 1, gf[gf.length - 1].c1 - 1);
    const g = buildFromGrid(b, one);
    expect(findGaps(g.plans[0])).toHaveLength(0);
    expect(g.issues.length).toBeGreaterThan(0);
  });

  it("trims a room that lands on one already placed instead of overlapping it", () => {
    const one = packed(b);
    const gf = one.floors[0].rooms;
    gf[1] = { ...gf[1], c0: gf[0].c0, c1: gf[0].c1 + 1, r0: gf[0].r0, r1: gf[0].r1 };
    const g = buildFromGrid(b, one);
    expect(findOverlaps(g.plans[0])).toHaveLength(0);
  });

  it("scales the columns and rows to the buildable envelope exactly", () => {
    const env = envelopeOf(b);
    const cols = normaliseRun([1, 2, 3, 4], env.w);
    expect(cols.reduce((a, c) => a + c, 0)).toBe(env.w);
    expect(Math.min(...cols)).toBeGreaterThanOrEqual(450);
    const one = normaliseRun([5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000], 3000);
    expect(one.reduce((a, c) => a + c, 0)).toBe(3000);
  });

  it("tells the design layer the Vastu rules at the level the family asked for", () => {
    const strict = layoutInput({ ...b, vastu: true, vastuLevel: "strict" });
    expect(strict.vastu?.rules.length).toBeGreaterThan(6);
    expect(strict.vastu?.how).toMatch(/strictly/);
    const basic = layoutInput({ ...b, vastu: true, vastuLevel: "basic" });
    expect(basic.vastu?.rules).toHaveLength(3);
    expect(layoutInput({ ...b, vastu: false }).vastu).toBeNull();
    // the compass lines it is given are the ones the check uses
    expect(strict.compass.north_to_y).toBeGreaterThan(0);
    expect(strict.compass.east_from_x).toBeGreaterThan(strict.compass.west_to_x);
  });

  it("catches a toilet in the north-east and one in the middle of the plan", () => {
    const g = buildFromGrid(b, packed(b));
    const p = g.plans[0];
    const W = p.width, H = p.height;
    const put = (name: string, x: number, y: number) => ({ id: name, name, kind: "toilet" as const, x, y, w: 1500, h: 1500, wallColor: "warm-white", floor: "ceramic-antiskid" });
    const ne = reportFor([{ ...p, rooms: [put("Toilet", W - 2000, 500)] }], { ...b, vastu: true });
    expect(ne.vastu.find((v) => /No toilet in the north-east/.test(v.label))?.ok).toBe(false);
    const mid = reportFor([{ ...p, rooms: [put("Toilet", W / 2, H / 2)] }], { ...b, vastu: true });
    expect(mid.vastu.find((v) => /middle of the plan/.test(v.label))?.ok).toBe(false);
    const clear = reportFor([{ ...p, rooms: [put("Toilet", 500, H - 2000)] }], { ...b, vastu: true });
    expect(clear.vastu.filter((v) => /toilet/i.test(v.label)).every((v) => v.ok)).toBe(true);
  });

  it("puts the building inside its setbacks, with the road side left open", () => {
    const env = envelopeOf(b);
    expect(env.w).toBeLessThanOrEqual(env.W);
    expect(env.h).toBeLessThanOrEqual(env.H);
    const g = buildFromGrid(b, packed(b));
    const inside = g.plans[0].rooms.filter((r) => !r.site);
    expect(Math.min(...inside.map((r) => r.x))).toBeGreaterThanOrEqual(env.x);
    expect(Math.max(...inside.map((r) => r.x + r.w))).toBeLessThanOrEqual(env.x + env.w);
  });
});

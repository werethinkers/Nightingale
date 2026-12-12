import { describe, expect, it } from "vitest";
import { spaceProblems } from "../src/lib/design-ai/grid";
import { generateHome, type HomeBrief } from "../src/lib/generator";
import { isUnbuilt, type Plan, type Room } from "../src/lib/plan";

const room = (name: string, kind: Room["kind"], x: number, y: number, w: number, h: number, extra: Partial<Room> = {}): Room =>
  ({ id: `r-${name}`, name, kind, x, y, w, h, walls: [], furniture: [], ...extra }) as Room;

/** One floor 14 m × 12 m, which wants a biggest room of about 24 sqm and carries about 8 rooms. */
const floor = (rooms: Room[]): Plan => ({ level: 0, footprint: { x: 0, y: 0, w: 14000, h: 12000 }, rooms } as Plan);

describe("spaceProblems", () => {
  it("passes a floor with one generous room and no corridor", () => {
    expect(spaceProblems([floor([
      room("Living", "living", 0, 0, 7000, 6000),
      room("Bedroom", "bedroom", 7000, 0, 7000, 6000),
      room("Kitchen", "kitchen", 0, 6000, 4000, 6000),
      room("Dining", "dining", 4000, 6000, 10000, 6000),
    ])])).toEqual([]);
  });

  it("catches a room more than three times as long as it is wide", () => {
    const p = spaceProblems([floor([room("Living", "living", 0, 0, 14000, 3000), room("Hall", "living", 0, 3000, 14000, 9000)])]);
    expect(p.some((x) => /Living is 14 m long and only 3 m wide/.test(x))).toBe(true);
  });

  it("ignores a long thin cupboard, which is meant to be thin", () => {
    const p = spaceProblems([floor([room("Shelf", "store", 0, 0, 3500, 900), room("Hall", "living", 0, 900, 14000, 11100)])]);
    expect(p.some((x) => /Shelf/.test(x))).toBe(false);
  });

  it("catches a long narrow corridor and names the width to use instead", () => {
    const p = spaceProblems([floor([
      room("Passage", "passage", 0, 0, 13000, 1100),
      room("Living", "living", 0, 1100, 7000, 10900),
      room("Bedroom", "bedroom", 7000, 1100, 7000, 10900),
    ])]);
    expect(p.some((x) => /13 m corridor only 1.1 m wide/.test(x))).toBe(true);
    expect(p.some((x) => /at least 2.4 m wide/.test(x))).toBe(true);
  });

  it("accepts a wide bay of the same length, because you can sit in it", () => {
    const p = spaceProblems([floor([
      room("Family bay", "passage", 0, 0, 13000, 2600),
      room("Living", "living", 0, 2600, 7000, 9400),
      room("Bedroom", "bedroom", 7000, 2600, 7000, 9400),
    ])]);
    expect(p.some((x) => /m corridor only/.test(x))).toBe(false);
  });

  it("catches circulation over a tenth of the floor", () => {
    const p = spaceProblems([floor([
      room("Lobby", "passage", 0, 0, 7000, 4000),
      room("Living", "living", 7000, 0, 7000, 4000),
      room("Bedroom", "bedroom", 0, 4000, 14000, 8000),
    ])]);
    expect(p.some((x) => /passages take \d+% of the floor/.test(x))).toBe(true);
  });

  it("leaves a shallow service strip alone, because that is what pays for the big room", () => {
    const p = spaceProblems([floor([
      room("Store", "store", 0, 0, 5000, 1200),
      room("Utility", "utility", 5000, 0, 5000, 1200),
      room("Living", "living", 0, 1200, 8000, 10800),
      room("Bedroom", "bedroom", 8000, 1200, 6000, 10800),
    ])]);
    expect(p).toEqual([]);
  });

  it("wants the main room near square, not a long slab", () => {
    const p = spaceProblems([floor([
      room("Living", "living", 0, 0, 13000, 5000),
      room("Bedroom", "bedroom", 0, 5000, 7000, 7000),
      room("Bedroom 2", "bedroom", 7000, 5000, 7000, 7000),
    ])]);
    expect(p.some((x) => /Living is the main room but runs 2.6 to 1/.test(x))).toBe(true);
  });

  it("catches a floor with no room that is actually big", () => {
    const rooms = Array.from({ length: 8 }, (_, i) =>
      room(`Room ${i + 1}`, "bedroom", (i % 4) * 3500, i < 4 ? 0 : 4000, 3500, 4000));
    const p = spaceProblems([floor(rooms)]);
    expect(p.some((x) => /the biggest room, Room 1, is 14 sqm — only 8% of the floor/.test(x))).toBe(true);
    expect(p.some((x) => /should reach about 30 sqm, near square/.test(x))).toBe(true);
  });

  it("catches a floor cut into too many rooms", () => {
    const rooms = Array.from({ length: 12 }, (_, i) =>
      room(`Room ${i + 1}`, "bedroom", (i % 4) * 3500, Math.floor(i / 4) * 4000, 3500, 4000));
    rooms.push(room("Living", "living", 0, 11000, 14000, 1000));
    const p = spaceProblems([floor(rooms)]);
    expect(p.some((x) => /rooms on a 168 sqm floor/.test(x))).toBe(true);
  });

  it("does not count a void, a garden or a porch as a room that must be in proportion", () => {
    const p = spaceProblems([floor([
      room("Open to sky", "balcony", 0, 0, 14000, 2000, { voidSpace: true }),
      room("Garden", "garden", 0, 2000, 14000, 1500),
      room("Living", "living", 0, 3500, 7000, 8500),
      room("Bedroom", "bedroom", 7000, 3500, 7000, 8500),
    ])]);
    expect(p.some((x) => /Open to sky|Garden/.test(x))).toBe(false);
  });

  it("says nothing about a floor with no footprint", () => {
    expect(spaceProblems([{ level: 0, rooms: [] } as unknown as Plan])).toEqual([]);
  });
});

describe("a void costs nothing and carries no finishes", () => {
  it("is unbuilt, so cost and schedules skip it", () => {
    expect(isUnbuilt(room("Open to sky", "balcony", 0, 0, 3000, 3000, { voidSpace: true }))).toBe(true);
    expect(isUnbuilt(room("Living", "living", 0, 0, 3000, 3000))).toBe(false);
  });
});

describe("the engine's own leftover", () => {
  const brief: Partial<HomeBrief> = {
    plotW: 15240, plotD: 18288, facing: "n", floors: 3, bedrooms: 5, bathrooms: 5,
    attachedMaster: true, adults: 4, kids: 2, elderly: 2, lift: true, puja: true,
    parking: "car", dining: true, utility: true, store: true, garden: true,
    sideSetback: 1200, rearSetback: 1500,
  };

  it("never leaves a store the size of a living room on an upper floor", () => {
    const home = generateHome(brief as HomeBrief);
    for (const p of home.plans) {
      for (const r of p.rooms) {
        if (r.kind !== "store" || isUnbuilt(r)) continue;
        expect((r.w * r.h) / 1e6, `${r.name} on ${p.level}`).toBeLessThan(20);
      }
    }
  });

  it("turns a big leftover upstairs into an open-to-sky court, which is never costed", () => {
    const home = generateHome(brief as HomeBrief);
    const voids = home.plans.flatMap((p) => p.rooms.filter((r) => r.voidSpace));
    const ids = new Set(voids.map((v) => v.id));
    for (const p of home.plans) expect(p.furniture.filter((f) => f.roomId && ids.has(f.roomId))).toHaveLength(0);
    for (const v of voids) expect(isUnbuilt(v)).toBe(true);
  });
});

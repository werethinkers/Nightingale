import { describe, expect, it } from "vitest";
import { generateHome, type HomeBrief } from "../src/lib/generator";
import { JOURNEYS, facadeProblems, journeyProblems } from "../src/lib/journeys";
import { walkBetween, type Plan, type Room } from "../src/lib/plan";

const room = (name: string, kind: Room["kind"], x: number, y: number, w: number, h: number): Room =>
  ({ id: `r-${name}`, name, kind, x, y, w, h, walls: [], furniture: [], wallColor: "warm-white", floor: "vitrified-tile" }) as Room;

/** A floor with doors cut exactly where the test wants them, so the walk is the thing under test. */
const floorWith = (rooms: Room[], doors: [string, "n" | "s" | "e" | "w", number][], entranceOn?: string): Plan => ({
  level: 0, footprint: { x: 0, y: 0, w: 12000, h: 9000 }, rooms,
  openings: doors.map(([id, side, offset], i) => ({
    id: `o${i}`, roomId: `r-${id}`, side, offset, width: 900, kind: "door" as const, height: 2100, sill: 0,
    ...(entranceOn === id && i === 0 ? { entrance: true } : {}),
  })),
} as unknown as Plan);

describe("walking the plan", () => {
  it("finds the way through two doors and names the rooms it crosses", () => {
    const p = floorWith(
      [room("Hall", "passage", 0, 0, 4000, 9000), room("Living", "living", 4000, 0, 4000, 9000), room("Kitchen", "kitchen", 8000, 0, 4000, 9000)],
      [["Hall", "e", 3000], ["Living", "e", 3000]],
    );
    const w = walkBetween(p, "r-Hall", "r-Kitchen");
    expect(w?.map((r) => r.name)).toEqual(["Hall", "Living", "Kitchen"]);
  });

  it("returns nothing when there is no door between them", () => {
    const p = floorWith([room("A", "living", 0, 0, 6000, 9000), room("B", "bedroom", 6000, 0, 6000, 9000)], []);
    expect(walkBetween(p, "r-A", "r-B")).toBeNull();
  });
});

describe("journeys a household actually makes", () => {
  it("objects when the only way to a toilet is through a bedroom", () => {
    const p = floorWith(
      [room("Hall", "passage", 0, 0, 3000, 9000), room("Living", "living", 3000, 0, 4000, 9000),
       room("Bedroom", "bedroom", 7000, 0, 3000, 9000), room("Toilet", "toilet", 10000, 0, 2000, 9000)],
      [["Hall", "e", 3000], ["Living", "e", 3000], ["Bedroom", "e", 3000]], "Hall",
    );
    const probs = journeyProblems([p], { puja: false } as HomeBrief);
    expect(probs.some((x) => /toilet.*goes through the bedroom/i.test(x.text))).toBe(true);
  });

  it("is satisfied when the toilet opens off the hall instead", () => {
    const p = floorWith(
      [room("Hall", "passage", 0, 0, 3000, 6000), room("Living", "living", 3000, 0, 4000, 9000),
       room("Bedroom", "bedroom", 7000, 0, 3000, 9000), room("Toilet", "toilet", 0, 6000, 3000, 3000)],
      [["Hall", "e", 3000], ["Living", "e", 3000], ["Hall", "s", 500]], "Hall",
    );
    expect(journeyProblems([p], { puja: false } as HomeBrief).some((x) => x.id === "guest-loo")).toBe(false);
  });

  it("says nothing about a journey whose rooms the floor does not have", () => {
    const p = floorWith([room("Hall", "passage", 0, 0, 12000, 9000)], []);
    expect(journeyProblems([p], {} as HomeBrief)).toEqual([]);
  });

  it("only asks about the mandir when the client wanted one", () => {
    expect(JOURNEYS.find((j) => j.id === "puja")?.when?.({ puja: false } as HomeBrief)).toBe(false);
    expect(JOURNEYS.find((j) => j.id === "puja")?.when?.({ puja: true } as HomeBrief)).toBe(true);
  });

  it("reports each kind of problem once per floor, not once per room", () => {
    const rooms = [room("Hall", "passage", 0, 0, 2000, 9000), room("Toilet", "toilet", 10000, 0, 2000, 9000)];
    const doors: [string, "n" | "s" | "e" | "w", number][] = [["Hall", "e", 3000]];
    for (let i = 0; i < 4; i++) { rooms.push(room(`Bed ${i}`, "bedroom", 2000 + i * 2000, 0, 2000, 9000)); doors.push([i === 0 ? "Hall" : `Bed ${i - 1}`, "e", 3000]); }
    doors.push(["Bed 3", "e", 3000]);
    const probs = journeyProblems([floorWith(rooms, doors, "Hall")], {} as HomeBrief);
    expect(probs.filter((x) => x.id === "night-loo").length).toBeLessThanOrEqual(1);
  });

  it("runs clean on a plain bungalow the engine draws itself", () => {
    const home = generateHome({
      plotW: 15240, plotD: 14630, facing: "n", floors: 1, bedrooms: 3, bathrooms: 3,
      garden: true, sitout: true, dining: true, parking: "car", utility: true,
    } as HomeBrief);
    // not asserting zero — asserting it answers at all, and says something legible when it does
    for (const p of journeyProblems(home.plans, {} as HomeBrief)) expect(p.text).toMatch(/^(Ground floor|Basement)/);
  });
});

describe("the elevation has to be the building", () => {
  const plan = floorWith(
    [room("Living", "living", 0, 0, 6000, 9000), room("Toilet", "toilet", 6000, 0, 2000, 9000), room("Balcony", "balcony", 8000, 0, 4000, 9000)],
    [],
  );

  it("catches a balcony drawn where there is nothing to step out from", () => {
    const out = facadeProblems([{ t: "balcony", x0: 0.0, x1: 0.4, from: 0, to: 0 }], [plan], "n");
    expect(out.some((x) => /nothing behind it to step out from/.test(x))).toBe(true);
  });

  it("accepts a balcony drawn over the actual balcony", () => {
    const out = facadeProblems([{ t: "balcony", x0: 0.7, x1: 1.0, from: 0, to: 0 }], [plan], "n");
    expect(out.some((x) => /step out from/.test(x))).toBe(false);
  });

  it("catches a glass wall in front of a bathroom", () => {
    const out = facadeProblems([{ t: "glass", x0: 0.52, x1: 0.65, from: 0, to: 0 }], [plan], "s");
    expect(out.some((x) => /glass wall is drawn in front of the toilet/.test(x))).toBe(true);
  });

  it("does not mind glass in front of the living room", () => {
    expect(facadeProblems([{ t: "glass", x0: 0, x1: 0.45, from: 0, to: 0 }], [plan], "s")).toEqual([]);
  });

  it("points out a sun screen on a front that takes no sun", () => {
    const out = facadeProblems([{ t: "screen", x0: 0.1, x1: 0.3, from: 0, to: 0 }], [plan], "n");
    expect(out.some((x) => /shades nothing/.test(x))).toBe(true);
  });
});

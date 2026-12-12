import { describe, expect, it } from "vitest";
import { generateHome, type HomeBrief } from "../src/lib/generator";
import { isOutdoor, isUnbuilt, opensBetween, unreachableRooms, type Plan, type Room } from "../src/lib/plan";

/** abhi's home: the brief from the client's own requirement sheet. 40' x 60' west-facing, G+3 + basement. */
const abhi: Partial<HomeBrief> = {
  plotW: 12192, plotD: 18288, facing: "w", floors: 4, basement: true, parkingAt: "basement",
  bedrooms: 5, bathrooms: 7, attachedMaster: true, adults: 4, kids: 2, elderly: 3,
  elderlyGround: true, lift: true, puja: true, pujaClear: true, garden: true, sitout: false,
  drawingRoom: true, drawingSeats: 10, loungeSeats: 8, dining: true, diningSeats: 12, bedSize: "king",
  kitchen: "open", utility: true, store: true, parking: "two-cars", vastu: true, vastuLevel: "basic",
  city: "Bengaluru", sideSetback: 610, rearSetback: 610, frontSetback: 610,
};

const standable = (p: Plan) => p.rooms.filter((r) => isOutdoor(r) && !isUnbuilt(r) && Math.min(r.w, r.h) >= 900);
const wayIn = (p: Plan, r: Room) =>
  p.openings.map((o) => opensBetween(p, o)).some((x) => !!x && (x[0].id === r.id || x[1].id === r.id));

describe("you can walk into every room", () => {
  const briefs: [string, Partial<HomeBrief>][] = [
    ["abhi's home", abhi],
    ["a bungalow", { plotW: 15240, plotD: 14630, facing: "n", floors: 1, bedrooms: 3, bathrooms: 3, garden: true, sitout: true, dining: true, parking: "car" }],
    ["a narrow G+2", { plotW: 7620, plotD: 18288, facing: "e", floors: 3, bedrooms: 4, bathrooms: 4, garden: true, lift: true, dining: true, utility: true, parking: "car" }],
  ];

  for (const [label, b] of briefs) {
    it(`${label}: no room is sealed off`, () => {
      for (const p of generateHome(b as HomeBrief).plans)
        expect(unreachableRooms(p).map((r) => r.name), p.name).toEqual([]);
    });

    it(`${label}: every terrace, balcony and garden has a door`, () => {
      for (const p of generateHome(b as HomeBrief).plans)
        for (const r of standable(p))
          expect(wayIn(p, r), `${r.name} on ${p.name} has no way in`).toBe(true);
    });
  }

  it("a terrace you cannot stand in is not given a pointless door", () => {
    const home = generateHome(abhi as HomeBrief);
    for (const p of home.plans)
      for (const r of p.rooms.filter((x) => isUnbuilt(x)))
        expect(wayIn(p, r), `${r.name} is unbuilt but has a door`).toBe(false);
  });

  it("a living room keeps its way in from the house, not only its way out", () => {
    for (const p of generateHome(abhi as HomeBrief).plans)
      for (const r of p.rooms.filter((x) => x.kind === "living")) {
        const inside = p.openings.map((o) => opensBetween(p, o))
          .filter((x): x is [Room, Room] => !!x)
          .filter(([a, b2]) => a.id === r.id || b2.id === r.id)
          .map(([a, b2]) => (a.id === r.id ? b2 : a))
          .filter((o) => !isOutdoor(o));
        expect(inside.length, `${r.name} on ${p.name} only opens outdoors`).toBeGreaterThan(0);
      }
  });
});

describe("glazing is sized by the room, not by one constant", () => {
  it("gives a living room on a glass-and-steel house far more glass than a toilet", () => {
    const home = generateHome({ ...abhi, facade: "Contemporary with louvers, glass and steel" } as HomeBrief);
    const widest = (kind: Room["kind"]) => {
      let best = 0;
      for (const p of home.plans)
        for (const r of p.rooms.filter((x) => x.kind === kind))
          for (const o of p.openings.filter((x) => x.kind === "window" && x.roomId === r.id))
            best = Math.max(best, o.width);
      return best;
    };
    expect(widest("living")).toBeGreaterThan(2000);
    expect(widest("toilet")).toBeLessThan(1000);
  });

  it("does not glaze a house with no openings at all", () => {
    const home = generateHome(abhi as HomeBrief);
    const windows = home.plans.reduce((t, p) => t + p.openings.filter((o) => o.kind === "window").length, 0);
    expect(windows).toBeGreaterThan(10);
  });
});

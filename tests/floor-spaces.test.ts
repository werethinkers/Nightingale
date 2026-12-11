import { describe, expect, it } from "vitest";
import { generateHome, floorSpecs, floorSummary } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, toBrief, startFloorPlan, syncFloorPlan, tidyFloor, toggleSpace, changeBeds, customFloors, type Requirements } from "../src/lib/requirements";

const req = (o: Partial<Requirements> = {}): Requirements => ({ ...DEFAULT_REQUIREMENTS, plotW: 12192, plotD: 18288, ...o });
const names = (plan: { rooms: { name: string }[] }) => plan.rooms.map((r) => r.name.toLowerCase()).join(" | ");

describe("choosing the spaces on each floor", () => {
  it("starts from the plan that would be made anyway", () => {
    const r = req({ floors: 3, bedrooms: 5, bathrooms: 5 });
    const plan = startFloorPlan(r);
    expect(plan).toHaveLength(3);
    expect(plan[0].spaces).toContain("kitchen");
    expect(plan.reduce((t, f) => t + f.beds, 0)).toBe(5);
  });

  it("builds each floor from what was picked for it", () => {
    const r = syncFloorPlan(req({
      floors: 3,
      floorPlan: [
        { beds: 1, baths: 1, spaces: ["living", "kitchen", "dining", "parking"] },
        { beds: 2, baths: 2, spaces: ["lounge", "study"] },
        { beds: 0, baths: 1, spaces: ["gym", "hall"] },
      ],
    }));
    expect(customFloors(r)).toBe(true);
    expect(r.bedrooms).toBe(3);
    expect(r.study).toBe(true);
    const g = generateHome(toBrief(r));
    expect(g.report.ok).toBe(true);
    expect(g.plans).toHaveLength(3);
    expect(names(g.plans[0])).toMatch(/kitchen/);
    expect(names(g.plans[1])).toMatch(/study/);
    expect(names(g.plans[1])).not.toMatch(/kitchen/);
    expect(names(g.plans[2])).toMatch(/hall|gym/);
    const s = floorSummary(toBrief(r));
    expect(s[1].text).toMatch(/2 beds/);
  });

  it("drops entrance-only spaces (parking, sit-out) from upper floors, keeps a garden there, and fills new floors", () => {
    const r = syncFloorPlan(req({ floors: 2, floorPlan: [{ beds: 1, baths: 1, spaces: ["living", "kitchen"] }] }));
    expect(r.floorPlan).toHaveLength(2);
    const bad = syncFloorPlan({ ...r, floorPlan: [r.floorPlan![0], { beds: 1, baths: 1, spaces: ["lounge", "garden", "parking"] }] });
    expect(bad.floorPlan![1].spaces).toEqual(["lounge", "garden"]);
    expect(bad.parking).toBe("none");
  });

  it("a toggle on the spaces step moves through the floors", () => {
    const plan = startFloorPlan(req({ floors: 2, bedrooms: 3, bathrooms: 3 }));
    const on = toggleSpace(plan, "study", true);
    expect(on[1].spaces).toContain("study");
    const off = toggleSpace(on, "study", false);
    expect(off.some((f) => f.spaces.includes("study"))).toBe(false);
    const more = changeBeds(plan, 1);
    expect(more.reduce((t, f) => t + f.beds, 0)).toBe(plan.reduce((t, f) => t + f.beds, 0) + 1);
    expect(more[0].beds).toBe(plan[0].beds);
  });

  it("warns when no floor has a kitchen", () => {
    const r = syncFloorPlan(req({ floors: 1, floorPlan: [{ beds: 2, baths: 1, spaces: ["living"] }] }));
    const g = generateHome(toBrief(r));
    expect(g.report.warnings.join(" ")).toMatch(/No floor has a kitchen/);
  });

  it("flats ignore a floor plan", () => {
    const r = req({ floors: 2, floorUse: "flats", floorPlan: startFloorPlan(req({ floors: 2 })) });
    expect(customFloors(r)).toBe(false);
    expect(floorSpecs(toBrief(r))).toHaveLength(2);
  });
});

describe("bedroom kinds, attached baths and dressing", () => {
  it("starts every floor with its bedrooms and which have their own bath", () => {
    const plan = startFloorPlan(req({ floors: 2, bedrooms: 3, bathrooms: 3 }));
    for (const f of plan) expect(f.rooms).toHaveLength(f.beds);
    expect(plan.flatMap((f) => f.rooms ?? []).some((b) => b.type === "master" && b.attached)).toBe(true);
  });

  it("plans the bedrooms the client set up, with attached toilets and dressing", () => {
    const r = syncFloorPlan(req({
      floors: 2,
      floorPlan: [
        { beds: 1, baths: 2, spaces: ["living", "kitchen", "dining"], rooms: [{ type: "guest", attached: true, dressing: false }] },
        { beds: 2, baths: 2, spaces: ["lounge"], rooms: [{ type: "master", attached: true, dressing: true }, { type: "kids", attached: false, dressing: false }] },
      ],
    }));
    expect(tidyFloor({ ...r.floorPlan![1], baths: 0 }).baths).toBe(1); // at least the master's own
    const g = generateHome(toBrief(r));
    expect(g.report.ok).toBe(true);
    expect(names(g.plans[0])).toMatch(/guest bedroom/);
    expect(names(g.plans[0])).toMatch(/toilet \(guest\)/);
    expect(names(g.plans[1])).toMatch(/master bedroom/);
    expect(names(g.plans[1])).toMatch(/dressing \(master\)/);
    expect(names(g.plans[1])).toMatch(/kids' bedroom/);
    expect(floorSummary(toBrief(r))[1].text).toMatch(/1 dressing/);
  });

  it("adds and removes bedroom cards with the bedroom count", () => {
    const plan = startFloorPlan(req({ floors: 2, bedrooms: 3, bathrooms: 3 }));
    const more = changeBeds(plan, 1);
    const at = more.findIndex((f, i) => f.beds !== plan[i].beds);
    expect(more[at].rooms).toHaveLength(more[at].beds);
    const fewer = changeBeds(more, -1);
    expect(fewer.reduce((t, f) => t + f.beds, 0)).toBe(plan.reduce((t, f) => t + f.beds, 0));
    expect(tidyFloor({ beds: 0, baths: 0, spaces: [], rooms: [{ type: "master", attached: true, dressing: false }, { type: "bedroom", attached: true, dressing: false }] })).toMatchObject({ beds: 2, baths: 2 });
  });
});

describe("a floor without a bathroom or any other room", () => {
  it("keeps a floor at no bathroom when the client asks for none", () => {
    expect(tidyFloor({ beds: 1, baths: 0, spaces: ["lounge"], rooms: [{ type: "bedroom", attached: false, dressing: false }] }).baths).toBe(0);
    const r = syncFloorPlan(req({
      floors: 2,
      floorPlan: [
        { beds: 0, baths: 1, spaces: ["living", "kitchen", "dining"], rooms: [] },
        { beds: 2, baths: 0, spaces: ["lounge"], rooms: [{ type: "master", attached: false, dressing: false }, { type: "kids", attached: false, dressing: false }] },
      ],
    }));
    const g = generateHome(toBrief(r));
    expect(g.report.ok).toBe(true);
    const upper = names(g.plans[1]);
    expect(upper).not.toMatch(/toilet/);
    expect(g.report.warnings.join(" ")).not.toMatch(/needs a bathroom/);
    expect(floorSummary(toBrief(r))[1].text).toContain("no bath");
  });

  it("plans a floor that has nothing chosen on it", () => {
    const r = syncFloorPlan(req({
      floors: 2,
      floorPlan: [
        { beds: 1, baths: 1, spaces: ["living", "kitchen"], rooms: [{ type: "master", attached: true, dressing: false }] },
        { beds: 0, baths: 0, spaces: [], rooms: [] },
      ],
    }));
    const g = generateHome(toBrief(r));
    expect(g.plans).toHaveLength(2);
    expect(names(g.plans[1])).not.toMatch(/toilet|bedroom/);
  });
});

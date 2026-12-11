import { describe, expect, it } from "vitest";
import { generateHome } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, toBrief, syncFloorPlan, applyFix, amenityFloor, connectionSpaces, connectionIdeas, type Requirements } from "../src/lib/requirements";

const B = (type: string, attached: boolean, dressing: boolean) => ({ type, attached, dressing });
const req = (over: Partial<Requirements>) => syncFloorPlan({ ...DEFAULT_REQUIREMENTS, ...over } as Requirements);

describe("fitting rooms on real plots", () => {
  it("a 40x60 plot holds 3 bedrooms with bath and dressing and a lift", () => {
    const r = req({
      plotW: 12192, plotD: 18288, facing: "w", floors: 5, lift: true, right: "open", rear: "open", parking: "car", garden: true, vastu: "strict",
      floorPlan: [
        { beds: 0, baths: 0, spaces: ["parking", "garden"], rooms: [] },
        { beds: 2, baths: 3, spaces: ["drawing"], rooms: [B("parents", true, true), B("guest", true, false)] },
        { beds: 0, baths: 1, spaces: ["living", "kitchen", "dining", "puja", "utility", "store"], rooms: [] },
        { beds: 3, baths: 3, spaces: [], rooms: [B("bedroom", true, true), B("bedroom", true, true), B("kids", true, true)] },
        { beds: 0, baths: 1, spaces: ["hall", "gym"], rooms: [] },
      ],
    } as never);
    const g = generateHome(toBrief(r));
    expect(g.report.errors).toEqual([]);
    expect(g.plans).toHaveLength(5);
  });

  it("bedrooms stay a sensible size on a big plot", () => {
    const g = generateHome(toBrief(req({ plotW: 15240, plotD: 24384, floors: 2 })));
    for (const p of g.plans) for (const x of p.rooms) if (/bedroom/i.test(x.name) && !/bath|dress/i.test(x.name)) expect((x.w * x.h) / 1e6).toBeLessThanOrEqual(30);
  });

  it("every fix offered for a full plot makes it fit when applied", () => {
    const r = req({ plotW: 7620, plotD: 12192, floors: 1, bedrooms: 3, bathrooms: 3, parking: "car", drawingRoom: true, study: true });
    const g = generateHome(toBrief(r));
    if (g.report.ok) return;
    expect(g.report.fixes?.length).toBeGreaterThan(0);
    for (const f of g.report.fixes!) {
      const next = generateHome({ ...toBrief(applyFix(r, f.fix)), quick: true });
      expect(next.report.ok).toBe(true);
    }
  });
});

describe("extras, connections and the mandir", () => {
  it("finds a floor for a gym on a roomy house, and none for a pool on a tiny one", () => {
    const big = req({ plotW: 12192, plotD: 18288, floors: 3 });
    expect(amenityFloor(big, "gym")).not.toBeNull();
    const tiny = req({ plotW: 6096, plotD: 9144, floors: 1, bedrooms: 2, bathrooms: 1 });
    expect(amenityFloor(tiny, "pool")).toBeNull();
  });

  it("lists only the spaces this house has", () => {
    const r = req({ study: false, store: true, floors: 2 });
    const names = connectionSpaces(r);
    expect(names).not.toContain("Study");
    expect(names).toContain("Store");
    expect(names).toContain("Staircase");
    for (const c of connectionIdeas(r)) { expect(names).toContain(c.a); expect(names).toContain(c.b); }
  });

  it("checks each connection against the plan", () => {
    const g = generateHome(toBrief(req({ connections: [{ a: "Kitchen", b: "Dining", how: "near" }] })));
    const c = g.report.connections?.find((x) => x.a === "Kitchen" && x.b === "Dining");
    expect(c).toBeDefined();
    expect(typeof c!.ok).toBe("boolean");
  });
});

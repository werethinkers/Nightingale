import { describe, expect, it } from "vitest";
import { generateHome } from "../src/lib/generator";
import { reviewIssues } from "../src/lib/discovery";
import { syncFloorPlan, toBrief, type Requirements } from "../src/lib/requirements";
import { T02 } from "./test02";

const ft = (n: number) => Math.round(n * 304.8);
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w - 50 && a.x + a.w > b.x + 50 && a.y < b.y + b.h - 50 && a.y + a.h > b.y + 50;

// the family puts the mandir on a floor with bedrooms and baths on the floor above, and asks for nothing over it
const withMandirOn = (at: number, w: number, d: number, facing: Requirements["facing"]): Requirements => {
  const r0 = syncFloorPlan({ ...T02, plotW: ft(w), plotD: ft(d), facing, mandirPrefs: { ...T02.mandirPrefs, nothingAbove: true } });
  const floorPlan = r0.floorPlan!.map((f, li) => ({ ...f, spaces: li === at ? [...new Set([...f.spaces, "puja" as const])] : f.spaces.filter((s) => s !== "puja") }));
  return syncFloorPlan({ ...r0, floorPlan });
};

describe("Nothing above the mandir: the family sets the floors and the rule, the design meets it", () => {
  for (const [w, d] of [[30, 40], [40, 60]]) for (const facing of ["n", "e", "s", "w"] as const) {
    const r = withMandirOn(2, w, d, facing);
    const g = generateHome(toBrief(r));
    it(`${w}x${d} ${facing}-facing: no bedroom or toilet over the mandir, which stays on the floor chosen`, () => {
      expect(g.report.ok).toBe(true);
      const at = g.plans.findIndex((p) => p.rooms.some((x) => x.kind === "puja"));
      expect(at).toBe(2);
      const pj = g.plans[at].rooms.find((x) => x.kind === "puja")!;
      expect(g.plans[at + 1].rooms.filter((x) => (x.kind === "bedroom" || x.kind === "toilet") && overlap(x, pj)).map((x) => x.name)).toEqual([]);
      expect(g.report.warnings.some((x) => x.startsWith("Above the mandir"))).toBe(false);
    });
    it(`${w}x${d} ${facing}-facing: the final check asks no question about how to fix it`, () => {
      const ids = reviewIssues(r, g).map((i) => i.id);
      expect(ids).not.toContain("mandir-above-plan");
      expect(ids).not.toContain("mandir-garden-plan");
    });
  }
  it("still asks the family what may sit above the mandir when they haven't said", () => {
    const r = { ...withMandirOn(2, 40, 60, "n"), mandirPrefs: { ...T02.mandirPrefs, nothingAbove: false }, mandirAbove: "undecided" as const };
    expect(reviewIssues(r, generateHome(toBrief(r))).map((i) => i.id)).toContain("mandir-above");
  });
});

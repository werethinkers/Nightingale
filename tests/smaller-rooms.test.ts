import { describe, expect, it } from "vitest";
import { generateHome, type FloorSpec } from "../src/lib/generator";
import { applyFix, requirementsText, syncFloorPlan, toBrief, type Requirements } from "../src/lib/requirements";
import { resolveIssue, reviewIssues } from "../src/lib/discovery";
import { T02 } from "./test02";

const ft = (n: number) => Math.round(n * 304.8);
const gen = (r: Requirements) => generateHome(toBrief(r));
const bed = (type: "master" | "guest" | "kids") => ({ type, attached: true, dressing: true });
// Abhi's G+3 from the screenshots: the living floor on the first floor, with a garden there too
const PLAN: FloorSpec[] = [
  { beds: 2, baths: 3, spaces: ["drawing", "parking"], rooms: [bed("master"), bed("guest")] },
  { beds: 0, baths: 1, spaces: ["living", "kitchen", "dining", "puja", "utility", "store", "garden"], rooms: [] },
  { beds: 3, baths: 3, spaces: [], rooms: [bed("master"), bed("master"), bed("kids")] },
  { beds: 0, baths: 0, spaces: ["gym", "store"], rooms: [] },
];
const at = (w: number, d: number) => syncFloorPlan({ ...T02, floors: 4, parkingAt: "ground", plotW: ft(w), plotD: ft(d), floorPlan: PLAN });

describe("A garden on an upper floor", () => {
  const r = at(40, 60), g = gen(r);
  it("stays on the first floor and is drawn there", () => {
    expect(r.floorPlan![1].spaces).toContain("garden");
    expect(g.report.ok).toBe(true);
    expect(g.plans[1].rooms.some((x) => x.name === "Garden")).toBe(true);
  });
  it("is listed in the requirements sheet", () => {
    expect(requirementsText(r, { generated: g })).toMatch(/Garden on the first floor/);
  });
});

describe("Rooms made smaller so that everything fits", () => {
  const r = at(30, 40), g = gen(r);
  const adv = g.report.advice?.find((a) => a.id === "smaller");
  it("fits, says how much smaller each room is, and asks before applying", () => {
    expect(g.report.ok).toBe(true);
    expect(g.report.shrunk?.length).toBeGreaterThan(0);
    for (const x of g.report.shrunk!) expect(x.now).toBeLessThan(x.usual);
    expect(adv?.detail).toMatch(/sq ft in all/);
    expect(adv?.fixes[0]).toEqual({ label: "Apply the smaller rooms", fix: { kind: "accept-smaller" } });
  });
  it("offers other ways that keep the usual sizes, each checked to fit at those sizes", () => {
    for (const f of adv!.fixes.slice(1)) {
      const g2 = gen(applyFix(r, f.fix));
      expect(g2.report.ok).toBe(true);
      expect(g2.report.floorFit).not.toContain("tight");
    }
  });
  it("stops asking once applied, and keeps the numbers", () => {
    const r2 = applyFix(r, adv!.fixes[0].fix);
    expect(r2.smallerOk).toBe(true);
    const g2 = gen(r2);
    expect(g2.report.ok).toBe(true);
    expect(g2.report.advice?.some((a) => a.id === "smaller") ?? false).toBe(false);
    expect(g2.report.shrunk?.length).toBeGreaterThan(0);
  });
  it("is a question in the final check, not a 'doesn't fit' error", () => {
    const issues = reviewIssues(r, g);
    expect(issues.some((i) => i.id === "fit")).toBe(false);
    const s = issues.find((i) => i.id === "smaller")!;
    expect(s.question).toMatch(/sq ft/);
    const r2 = resolveIssue(r, s, s.choices.find((c) => c.id === "apply")!);
    expect(reviewIssues(r2, gen(r2)).some((i) => i.id === "smaller")).toBe(false);
  });
});

describe("Smaller rooms on one floor, by choice", () => {
  const r = at(40, 60);
  it("applies to that floor only, with each room's size before and after", () => {
    const r2 = applyFix(r, { kind: "compact", li: 2, on: true });
    expect(r2.floorPlan![2].compact).toBe(true);
    const g2 = gen(r2);
    expect(g2.report.ok).toBe(true);
    const rows = g2.report.shrunk ?? [];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((x) => x.li === 2 && x.now < x.usual)).toBe(true);
    // and back again
    const r3 = applyFix(r2, { kind: "compact", li: 2, on: false });
    expect(r3.floorPlan![2].compact).toBeUndefined();
    expect(gen(r3).report.shrunk).toBeUndefined();
  });
});

describe("His G+3 from the screenshot fits on the current build", () => {
  for (const [w, d] of [[40, 60], [30, 50]]) it(`${w}×${d}: no fit issue in the final check`, () => {
    const r = at(w, d), g = gen(r);
    expect(g.report.ok).toBe(true);
    expect(reviewIssues(r, g).some((i) => i.id === "fit")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { generateHome } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, applyFix, autoBedrooms, newMember, requirementsText, syncFloorPlan, toBrief, type Requirements } from "../src/lib/requirements";
import { projectData } from "../src/lib/project-data";
import { T02 } from "./test02";

const ft = (n: number) => Math.round(n * 304.8);
const gen = (r: Requirements) => generateHome(toBrief(r));

describe("Test 02: a house that fits, with one wish unmet", () => {
  const r = syncFloorPlan(T02);
  const g = gen(r);
  it("fits on the plot: every floor fits and nothing is flagged as too full", () => {
    expect(g.plans.length).toBe(5);
    expect(g.report.ok).toBe(true);
    expect(g.report.floorFit).toEqual(["ok", "ok", "ok", "ok", "ok"]);
    expect(g.report.errors).toEqual([]);
  });
  it("names the elders' ground-floor wish as advice, with fixes that each fit", () => {
    const a = (g.report.advice ?? []).filter((x) => /ground-floor bedroom/.test(x.label));
    expect(a).toHaveLength(1);
    expect(a[0].fixes.length).toBeGreaterThanOrEqual(2);
    for (const f of a[0].fixes) {
      const g2 = gen(applyFix(r, f.fix));
      expect(g2.report.ok, f.label).toBe(true);
    }
  });
  it("adding a parents' bedroom on the ground floor puts one there with its own bath", () => {
    const fix = g.report.advice!.flatMap((x) => x.fixes).find((f) => f.fix.kind === "add-bed")!;
    const r2 = applyFix(r, fix.fix);
    expect(r2.floorPlan![0].rooms).toEqual([{ type: "parents", attached: true, dressing: false }]);
    expect(r2.bedrooms).toBe(6);
    const g2 = gen(r2);
    expect(g2.report.checks.find((c) => c.label.startsWith("Elderly"))?.ok).toBe(true);
    expect((g2.report.advice ?? []).some((x) => /ground-floor/.test(x.label))).toBe(false);
  });
  it("keeps bedrooms and toilets off the mandir itself, with the floors the family chose, and asks nothing", () => {
    expect((g.report.advice ?? []).some((x) => /mandir/i.test(x.label))).toBe(false);
    expect(g.report.warnings.some((w) => w.startsWith("Above the mandir"))).toBe(false);
    expect(g.report.warnings.some((w) => w.startsWith("To keep bedrooms and toilets off the mandir"))).toBe(true);
    expect(g.report.connections?.find((c) => c.b === "Toilet or bedroom above")?.ok).toBe(true);
    const at = r.floorPlan!.findIndex((f) => f.spaces.includes("puja"));
    expect(g.plans.findIndex((p) => p.rooms.some((x) => x.kind === "puja"))).toBe(at);
  });
  it("fits on smaller plots too: an open kitchen reached through the dining counts as reachable", () => {
    for (const [w, d] of [[30, 45], [35, 50], [25, 50]]) expect(gen(syncFloorPlan({ ...T02, plotW: ft(w), plotD: ft(d) })).report.ok, `${w}x${d}`).toBe(true);
  });
});

describe("Bedroom count follows the family until the client sets it", () => {
  const base: Requirements = { ...DEFAULT_REQUIREMENTS, touched: [] };
  it("adds bedrooms as members are added", () => {
    const next = { ...base, members: [...base.members, newMember("elders", "Parents"), newMember("couple", "Brother 1's family")] };
    expect(autoBedrooms(next, base).bedrooms).toBe(4);
  });
  it("leaves a count the client set alone", () => {
    const set = { ...base, bedrooms: 2, touched: ["bedrooms" as const] };
    const next = { ...set, members: [...set.members, newMember("elders", "Parents")] };
    expect(autoBedrooms(next, set).bedrooms).toBe(2);
  });
  it("leaves bedrooms planned floor by floor alone", () => {
    const r = syncFloorPlan(T02);
    expect(autoBedrooms({ ...r, members: [...r.members, newMember("child", "Child 2")] }, r).bedrooms).toBe(r.bedrooms);
  });
});

describe("Extras per bedroom and spaces of your own on any floor", () => {
  const r0 = syncFloorPlan(T02);
  const plan = r0.floorPlan!.map((f, li) => ({
    ...f,
    rooms: f.rooms?.map((b) => ({ ...b, balcony: b.type === "master", study: b.type === "kids" })),
    own: li === 1 ? ["Garden by the mandir"] : li === 4 ? ["Terrace garden", "Bar"] : undefined,
  }));
  const r = syncFloorPlan({ ...r0, floorPlan: plan });
  const g = gen(r);
  const names = g.plans.flatMap((p) => p.rooms.map((x) => x.name));
  it("draws a balcony for each bedroom that asked for one, and only those", () => {
    expect(g.report.ok).toBe(true);
    expect(names.filter((n) => n.startsWith("Balcony ("))).toHaveLength(3);
  });
  it("draws the spaces the client named, on their floors", () => {
    expect(g.plans[1].rooms.some((x) => x.name === "Garden by the mandir")).toBe(true);
    expect(g.plans[4].rooms.map((x) => x.name)).toEqual(expect.arrayContaining(["Terrace garden", "Bar"]));
  });
  it("lists them in the requirements sheet and the project data", () => {
    const t = requirementsText(r, { generated: g });
    expect(t).toMatch(/its own balcony/);
    expect(t).toMatch(/a study table/);
    expect(t).toMatch(/terrace garden, bar/i);
    const d = projectData(r, g);
    expect(d.building.levels.find((f) => f.level === 4)).toMatchObject({ ownSpaces: ["Terrace garden", "Bar"] });
    expect(d.building.levels.find((f) => f.level === 3)?.bedrooms.filter((b) => b.balcony)).toHaveLength(2);
  });
  it("offers to leave the extras out when a floor is too full", () => {
    const crowd = syncFloorPlan({ ...r, plotW: ft(20), plotD: ft(40) });
    const g2 = gen(crowd);
    if (g2.report.ok) return;
    const labels = (g2.report.fixes ?? []).map((f) => f.label).join(" | ");
    expect(labels.length).toBeGreaterThan(0);
  });
});

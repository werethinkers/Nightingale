import { describe, expect, it } from "vitest";
import { generateHome, DEFAULT_BRIEF } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, connectionFloors, connectionIdeas, requirementsDoc, sameFloor, syncFloorPlan, toBrief, newMember, type Requirements } from "../src/lib/requirements";
import { requirementsHtml } from "../src/lib/requirements-html";
import { reviewIssues, planOf } from "../src/lib/discovery";

const ft = (n: number) => Math.round(n * 304.8);
const req = (o: Partial<Requirements> = {}): Requirements => syncFloorPlan({ ...DEFAULT_REQUIREMENTS, ...o });
const ids = (r: Requirements) => reviewIssues(r, generateHome(toBrief(r))).map((i) => i.id);

describe("connections stay on one floor", () => {
  const r = req({ floors: 3, bedrooms: 4, bathrooms: 4, plotW: ft(40), plotD: ft(60) });
  const at = connectionFloors(r);
  it("puts each room on its floor, and the stair on all of them", () => {
    expect(at.Kitchen).toEqual([0]);
    expect(at.Staircase).toEqual([0, 1, 2]);
    expect(at.Entrance).toEqual([0]);
  });
  it("pairs the kitchen only with rooms on its floor", () => {
    const upstairs = Object.keys(at).find((n) => !at[n].includes(0))!;
    expect(sameFloor(at, "Kitchen", "Dining")).toBe(true);
    expect(sameFloor(at, "Kitchen", upstairs)).toBe(false);
    expect(sameFloor(at, "Kitchen", "Staircase")).toBe(true);
  });
  it("suggests only pairs on one floor", () => {
    for (const c of connectionIdeas(r)) if (c.how !== "apart") expect(sameFloor(at, c.a, c.b)).toBe(true);
  });
});

describe("conflicts in the brief", () => {
  it("flags a basement with no cars", () => {
    expect(ids(req({ floors: 3, parkingAt: "basement", parking: "none" }))).toContain("parking-level");
    expect(ids(req({ floors: 3, parkingAt: "basement", parking: "two-cars" }))).not.toContain("parking-level");
  });
  it("flags a terrace garden by the mandir with floors built over it", () => {
    const base = req({ floors: 4, bedrooms: 4, bathrooms: 4, plotW: ft(40), plotD: ft(60), mandirPrefs: { lowFloor: false, nothingAbove: false, nearGarden: true } });
    const plan = planOf(base);
    const withTerrace = syncFloorPlan({ ...base, touched: [...base.touched, "floors"], floorPlan: plan.map((f, i) => ({ ...f, spaces: i === 1 ? [...f.spaces.filter((k) => k !== "terrace"), "puja", "terrace"] : f.spaces.filter((k) => k !== "puja") })) });
    expect(ids(withTerrace)).toContain("mandir-terrace-sky");
  });
  it("asks the layout to put the mandir beside its garden on the same floor", () => {
    const r = req({ floors: 1, bedrooms: 2, bathrooms: 2, plotW: ft(40), plotD: ft(60), garden: true, mandirPrefs: { lowFloor: true, nothingAbove: false, nearGarden: true } });
    expect(toBrief(r).connections).toContainEqual({ a: "Mandir", b: "Garden", how: "direct" });
  });
});

describe("staff room on the parking level", () => {
  it("keeps the same cars on a stilt floor with room to spare", () => {
    const b = { ...DEFAULT_BRIEF, plotW: ft(40), plotD: ft(60), floors: 4 as const, bedrooms: 4, bathrooms: 4, parking: "two-cars" as const, parkingAt: "stilt" as const };
    const without = generateHome(b), withStaff = generateHome({ ...b, staffBelow: true });
    expect(withStaff.plans[0].rooms.some((r) => r.name === "Staff room")).toBe(true);
    expect(withStaff.report.parking?.cars).toBe(without.report.parking?.cars);
    expect(withStaff.report.parking?.staff).toBe("same");
  });
  it("puts it in the basement and says when a car is lost", () => {
    const g = generateHome({ ...DEFAULT_BRIEF, plotW: ft(40), plotD: ft(60), floors: 4, bedrooms: 4, bathrooms: 4, parking: "two-cars", parkingAt: "basement", staffBelow: true });
    const base = g.plans.find((p) => p.level === -1)!;
    expect(base.rooms.some((r) => r.name === "Staff room")).toBe(true);
    expect(["same", "fewer"]).toContain(g.report.parking?.staff);
    if (g.report.parking?.staff === "fewer") expect(g.report.parking.carsWithout).toBeGreaterThan(g.report.parking.cars);
  });
  it("offers the parking level for the live-in help", () => {
    const r = req({ floors: 3, parkingAt: "basement", parking: "two-cars", members: [...DEFAULT_REQUIREMENTS.members, newMember("help")] });
    const room = reviewIssues(r, generateHome(toBrief(r))).find((i) => i.id === "staff-room")!;
    expect(room.choices.map((c) => c.id)).toContain("below");
    const moved = room.choices.find((c) => c.id === "below")!.apply!(r);
    expect(toBrief(moved).staffBelow).toBe(true);
    expect(ids(moved)).not.toContain("staff-room");
  });
});

describe("the brief", () => {
  const r = req({ name: "Test house", floors: 2, parkingAt: "basement", parking: "two-cars", pets: false, store: false });
  const g = generateHome(toBrief(r));
  const doc = requirementsDoc(r, g);
  it("lists only what was asked for", () => {
    for (const s of doc) for (const [, v] of [...s.rows, ...(s.groups ?? []).flatMap((x) => x.rows)]) expect(v).not.toMatch(/^(No|None|Not given|Not said|Nothing specific)$/);
  });
  it("has a parking plan with the basement and how cars get in", () => {
    const p = doc.find((s) => s.id === "parking")!;
    expect(p.rows.find(([k]) => k === "Getting in")?.[1]).toMatch(/car lift/);
    expect(p.groups?.[0].rows.length).toBeGreaterThan(0);
  });
  it("downloads as a formatted page with closed accordions and the floor drawings", () => {
    const html = requirementsHtml(r, { generated: g, date: new Date(2026, 11, 11) });
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain('<details name="brief" id="parking">');
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toContain("<svg");
    expect(html).toContain("Basement");
    expect(html).not.toContain(">Assumptions<");
  });
});

describe("narrower rooms", () => {
  it("come as numbers, floor by floor", () => {
    const g = generateHome({ ...DEFAULT_BRIEF, plotW: ft(20), plotD: ft(40), floors: 2, bedrooms: 3, bathrooms: 3 });
    for (const x of g.report.narrow ?? []) expect(Math.min(x.w, x.h)).toBeLessThan(x.usualSide);
    expect((g.report.narrow ?? []).length).toBe((g.report.smaller ?? []).length);
  });
});

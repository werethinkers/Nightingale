import { describe, expect, it } from "vitest";
import { sampleImagePlan, checkPlan, roomAreaSqft, findGaps, findOverlaps, moveEdge, resizeRoom, placeFurniture, migrate, fitsAt, type Plan } from "../src/lib/plan";
import { costPlan } from "../src/lib/cost";
import { generateHome, fixBrief, DEFAULT_BRIEF, briefFromText, type HomeBrief } from "../src/lib/generator";
import { buildComponents, defaultParams, bom, FURNITURE_CATALOG, type FurnitureKind } from "../src/lib/furniture";
import { MATERIALS, RUGS, PAINTS, FLOOR_MATERIALS, FABRICS, METALS, STONES, CEILINGS, INDIA } from "../src/lib/library";
import { applyStyle, STYLES } from "../src/lib/styles";
import { MM_PER_FT } from "../src/lib/units";

const tiled = (p: Plan) => { expect(findGaps(p)).toEqual([]); expect(findOverlaps(p)).toEqual([]); };

describe("traced sample plan", () => {
  const p = sampleImagePlan();
  it("plot is exactly 50' x 48'", () => { expect(p.width).toBeCloseTo(50 * MM_PER_FT, 0); expect(p.height).toBeCloseTo(48 * MM_PER_FT, 0); });
  it("rooms tile the plot exactly: no gaps, no overlaps", () => tiled(p));
  it("room areas add up to the plot", () => expect(p.rooms.reduce((s, r) => s + roomAreaSqft(r), 0)).toBeCloseTo(2400, -1));
  it("furniture never overlaps or blocks a door", () => expect(checkPlan(p).filter((i) => /overlaps|blocks|sticks out/.test(i.text))).toEqual([]));
  it("v1 plans migrate", () => { const m = migrate({ version: 1, name: "x", width: 1, height: 1, rooms: [], furniture: [{ id: "a", kind: "sofa", x: 0, y: 0, w: 2200, h: 920 }] }); expect(m.version).toBe(2); expect(m.furniture[0].params?.seats).toBe(3); });
});

describe("resizing moves shared walls (no gaps)", () => {
  const p = sampleImagePlan();
  it("moveEdge drags neighbours", () => {
    const living = p.rooms.find((r) => r.id === "living")!;
    const res = moveEdge(p, "living", "e", living.x + living.w - 300);
    if (!res.ok) throw new Error(res.reason);
    tiled(res.plan);
    expect(res.plan.rooms.find((r) => r.id === "living")!.w).toBe(living.w - 300);
  });
  it("refuses to move the outer wall", () => { const r = moveEdge(p, "bed2", "w", -300); expect(r.ok).toBe(false); });
  it("resizeRoom finds a wall that works", () => {
    const r = resizeRoom(p, "kitchen", "w", 3658);
    if (!r.ok) throw new Error(r.reason);
    tiled(r.plan);
  });
});

describe("furniture placement", () => {
  const p = sampleImagePlan();
  it("places each kind collision-free where it fits", () => {
    const living = p.rooms.find((r) => r.id === "living")!;
    for (const k of ["armchair", "plant", "lounge-chair", "ottoman"] as FurnitureKind[]) {
      const f = placeFurniture(p, k, living);
      if (f) { expect(fitsAt(p, f, living)).toBe(true); p.furniture.push(f); }
    }
    expect(checkPlan(p).filter((i) => /overlaps|blocks/.test(i.text))).toEqual([]);
  });
});

describe("library (blueprint counts)", () => {
  it("200+ swatches across categories", () => {
    expect(MATERIALS.length).toBeGreaterThanOrEqual(200);
    expect(PAINTS.length).toBe(60); expect(FLOOR_MATERIALS.length).toBeGreaterThanOrEqual(20);
    expect(CEILINGS.length).toBeGreaterThan(0); expect(FABRICS.length).toBeGreaterThan(0); expect(METALS.length).toBeGreaterThan(0); expect(STONES.length).toBeGreaterThan(0);
    expect(INDIA.length).toBeGreaterThanOrEqual(10);
  });
  it("40+ rugs: 12 geometric, 8 persian, 6 moroccan, 6 dhurrie, 4 plain, 4 botanical", () => {
    expect(RUGS.length).toBe(40);
    const n = (s: string) => RUGS.filter((r) => r.style === s).length;
    expect([n("geometric"), n("persian"), n("moroccan"), n("dhurrie"), n("plain"), n("botanical")]).toEqual([12, 8, 6, 6, 4, 4]);
  });
  it("ids are unique", () => expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length));
});

describe("parametric furniture", () => {
  it.each(["armchair", "ottoman", "bed", "bedside-table", "sofa", "lounge-chair"] as FurnitureKind[])("%s has ≥ 10 components with unique BOM numbers", (k) => {
    const c = buildComponents(k, defaultParams(k));
    expect(c.length).toBeGreaterThanOrEqual(10);
    expect(new Set(c.map((x) => x.no)).size).toBe(c.length);
  });
  it("nailhead count follows spacing", () => {
    const touching = bom("armchair", { ...defaultParams("armchair"), nailheadSpacing: "touching" }).find((b) => /Nailheads/.test(b.component))!.qty;
    const twoInch = bom("armchair", { ...defaultParams("armchair"), nailheadSpacing: "2-inch" }).find((b) => /Nailheads/.test(b.component))!.qty;
    expect(touching).toBeGreaterThan(twoInch * 3);
  });
  it("blueprint codes", () => { expect(FURNITURE_CATALOG.armchair.code).toBe("FT-CH-01"); expect(FURNITURE_CATALOG.ottoman.code).toBe("FT-OT-01"); });
});

describe("live costing", () => {
  const p = sampleImagePlan();
  const c = costPlan(p);
  it("GST is 18% of the pre-tax amount", () => expect(c.gst).toBeCloseTo((c.material + c.labour) * 0.18, -1));
  it("total = material + labour + GST", () => expect(c.total).toBeCloseTo(c.material + c.labour + c.gst, -1));
  it("margin folds into client price", () => expect(c.clientTotal).toBeGreaterThan(c.total));
  it("city rates change the total", () => expect(costPlan({ ...p, city: "Jaipur" }).total).toBeLessThan(costPlan({ ...p, city: "Mumbai" }).total));
  it("upgrading a fabric raises the cost", () => {
    const q = structuredClone(p);
    const chair = placeFurniture(q, "armchair", q.rooms.find((r) => r.id === "living")!)!;
    q.furniture.push({ ...chair, params: { ...chair.params, fabric: "fab-cotton-canvas-ivory" } });
    const lo = costPlan(q).total;
    q.furniture.at(-1)!.params!.fabric = "fab-leather-rust";
    expect(costPlan(q).total).toBeGreaterThan(lo);
  });
});

describe("home generator (form or voice)", () => {
  const briefs: [string, Partial<HomeBrief>][] = [
    ["default brief (2BHK duplex 30×40 east, car)", {}],
    ["2BHK 30×40 east, one floor, bike, puja", { plotW: 9144, plotD: 12192, facing: "e", floors: 1, bedrooms: 2, bathrooms: 2, parking: "bike", rearSetback: 600 }],
    ["3BHK 40×60 north with study", { plotW: 12192, plotD: 18288, facing: "n", floors: 1, bedrooms: 3, bathrooms: 3, study: true }],
    ["1BHK 20×40 south (narrow plot, side passage)", { plotW: 6096, plotD: 12192, facing: "s", floors: 1, bedrooms: 1, bathrooms: 1, parking: "none", sitout: false, dining: false, utility: false, puja: false }],
    ["4BHK duplex 30×50 west with elders", { plotW: 9144, plotD: 15240, facing: "w", bedrooms: 4, bathrooms: 4, floors: 2, elderly: 2, elderlyGround: true }],
    ["3BHK 30×50 duplex, side setbacks", { plotW: 9144, plotD: 15240, facing: "s", floors: 2, bedrooms: 3, bathrooms: 3, sideSetback: 900 }],
    ["3BHK 40×60 north, one floor", { plotW: 12192, plotD: 18288, facing: "n", floors: 1, bedrooms: 3, bathrooms: 3 }],
    ["4BHK 50×80, wide plot", { plotW: 15240, plotD: 24384, facing: "e", floors: 1, bedrooms: 4, bathrooms: 4, parking: "two-cars", study: true, garden: true }],
    ["3BHK G+2 30×40", { floors: 3, bedrooms: 3, bathrooms: 3 }],
    ["4BHK G+3 30×40 with a lift", { floors: 4, bedrooms: 4, bathrooms: 4, lift: true }],
    ["2BHK G+4 30×40 (spare floors become halls)", { floors: 5, bedrooms: 2, bathrooms: 2 }],
    ["G+3 a 2BHK flat on each floor, stilt parking", { floors: 4, floorUse: "flats", bedrooms: 2, bathrooms: 2 }],
    ["G+4 a 3BHK flat on each floor, 40×60 with a lift", { plotW: 12192, plotD: 18288, floors: 5, floorUse: "flats", bedrooms: 3, bathrooms: 2, lift: true }],
  ];
  it.each(briefs)("%s tiles exactly with doors to every room", (_, b) => {
    const g = generateHome({ ...DEFAULT_BRIEF, ...b });
    expect(g.report.errors).toEqual([]);
    for (const p of g.plans) {
      tiled(p);
      expect(p.rooms.reduce((s, r) => s + r.w * r.h, 0)).toBe(p.width * p.height);
    }
    expect(g.report.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.detail}`)).toEqual([]);
  });
  it.each([2, 3, 4, 5] as const)("%i floors: one plan per floor, stair at the same spot on each", (floors) => {
    const g = generateHome({ ...DEFAULT_BRIEF, floors, bedrooms: Math.min(floors + 1, 4), bathrooms: Math.min(floors + 1, 4), lift: floors >= 4 });
    expect(g.report.errors).toEqual([]);
    expect(g.plans).toHaveLength(floors);
    const cores = g.plans.map((p) => p.rooms.filter((r) => r.kind === "stair" || r.name === "Lift").map((r) => `${r.name} ${r.x},${r.y} ${r.w}×${r.h}`).sort().join(" | "));
    expect(new Set(cores).size).toBe(1);
    expect(g.plans.every((p) => p.width === g.plans[0].width && p.height === g.plans[0].height)).toBe(true);
  });
  it("G+n in words sets the floors", () => {
    expect(briefFromText("4BHK G+3 with a lift on a 30 by 40 plot").brief).toMatchObject({ floors: 4, lift: true, bedrooms: 4 });
    expect(briefFromText("a flat on each floor, three floors, 30 x 40 plot").brief).toMatchObject({ floors: 3, floorUse: "flats" });
  });
  it("a tight brief fits with smaller rooms and says which", () => {
    const g = generateHome({ ...DEFAULT_BRIEF, floors: 1, bedrooms: 3, parking: "car" });
    expect(g.report.ok).toBe(true); expect(g.report.smaller?.length).toBeGreaterThan(0);
    expect(g.report.warnings[0]).toMatch(/smaller than usual but still above the legal minimum/);
  });
  it("a brief that can't fit explains why and offers changes that are tested to fit", () => {
    const b = { ...DEFAULT_BRIEF, plotW: 6096, plotD: 12192, floors: 1 as const, bedrooms: 3, bathrooms: 3, parking: "car" as const };
    const g = generateHome(b);
    expect(g.plans).toEqual([]); expect(g.report.errors[0]).toMatch(/too small for/);
    expect(g.report.fixes?.length).toBeGreaterThan(0);
    for (const f of g.report.fixes!) expect(generateHome(fixBrief(b, f.fix)).report.ok).toBe(true);
  });
  it("too-small plot is refused with a reason", () => expect(generateHome({ ...DEFAULT_BRIEF, plotW: 3000, plotD: 5000 }).report.errors[0]).toMatch(/too small/));
  it("voice brief", () => {
    const { brief, missing } = briefFromText("3 BHK on a 30 x 40 feet plot, east facing, with car parking and a puja room");
    expect(missing).toEqual([]); expect(brief).toMatchObject({ bedrooms: 3, plotW: 9144, plotD: 12192, facing: "e", parking: "car", puja: true });
  });
  it("styles fill the palette", () => { for (const s of STYLES) expect(applyStyle(sampleImagePlan(), s.id).palette["primary-wall"]).toBeTruthy(); });
});

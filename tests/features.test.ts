import { describe, expect, it } from "vitest";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { sampleImagePlan, splitRoom, findGaps, findOverlaps, type Plan, type CadData } from "../src/lib/plan";
import { planToDxf, shopDrawingDxf, roomsFromCad, PLAN_LAYERS } from "../src/lib/dxf";
import { nextRev, diffPlans } from "../src/lib/revisions";
import { TIERS, can, needs, EXTRA_SEAT } from "../src/lib/tiers";
import { RUGS, RUG_SIZES, MATERIALS, INDIA } from "../src/lib/library";
import { buildComponents, defaultParams, FURNITURE_CATALOG } from "../src/lib/furniture";

const tiled = (p: Plan) => { expect(findGaps(p)).toEqual([]); expect(findOverlaps(p)).toEqual([]); };

describe("split room keeps the plan tiled", () => {
  const p = sampleImagePlan();
  const living = p.rooms.find((r) => r.id === "living")!;
  it("splits into two rooms with a door in the new wall", () => {
    const res = splitRoom(p, "living", "x", living.x + Math.round(living.w / 2));
    if (!res.ok) throw new Error(res.reason);
    tiled(res.plan);
    expect(res.plan.rooms.length).toBe(p.rooms.length + 1);
    const total = res.plan.rooms.reduce((s, r) => s + r.w * r.h, 0);
    expect(total).toBe(p.rooms.reduce((s, r) => s + r.w * r.h, 0));
    expect(res.plan.openings.length).toBeGreaterThan(p.openings.length);
  });
  it("refuses a split that leaves a sliver", () => expect(splitRoom(p, "living", "x", living.x + 300).ok).toBe(false));
});

describe("DXF export", () => {
  const p = sampleImagePlan();
  const dxf = planToDxf(p);
  it("has all six layers", () => { for (const l of ["WALLS", "DOORS", "WINDOWS", "FURNITURE", "DIMENSIONS", "ANNOTATIONS"]) expect(dxf).toContain(`\n${l}\n`); expect(PLAN_LAYERS.length).toBe(6); });
  it("opens in ezdxf with entities on each layer and mm units", () => {
    const dir = mkdtempSync(join(tmpdir(), "ng-"));
    writeFileSync(join(dir, "plan.dxf"), dxf);
    writeFileSync(join(dir, "shop.dxf"), shopDrawingDxf(p.furniture.find((f) => f.kind === "wardrobe") ?? p.furniture[0], { sheet: "A2", project: "T", revision: "A" }));
    const out = execFileSync("python3", ["-I", "-c", `
import ezdxf, sys, json, collections
d = ezdxf.readfile(sys.argv[1]); s = ezdxf.readfile(sys.argv[2])
c = collections.Counter(e.dxf.layer for e in d.modelspace())
print(json.dumps({"layers": c, "units": d.header.get("$INSUNITS"), "shop": len(list(s.modelspace()))}))`, join(dir, "plan.dxf"), join(dir, "shop.dxf")]).toString();
    const r = JSON.parse(out);
    for (const l of ["WALLS", "DOORS", "WINDOWS", "FURNITURE", "DIMENSIONS", "ANNOTATIONS"]) expect(r.layers[l] ?? 0).toBeGreaterThan(0);
    expect(r.units).toBe(4);
    expect(r.shop).toBeGreaterThan(30);
  });
});

describe("CAD walls become rooms", () => {
  // two rooms 4000x3000 and 3000x3000 side by side, 230 mm walls drawn as double lines, a 900 doorway in the shared wall
  const segs: number[] = [];
  const L = (x1: number, y1: number, x2: number, y2: number) => segs.push(x1, y1, x2, y2, 0);
  const box = (x: number, y: number, w: number, h: number) => { L(x, y, x + w, y); L(x + w, y, x + w, y + h); L(x + w, y + h, x, y + h); L(x, y + h, x, y); };
  box(0, 0, 7230, 3230); box(115, 115, 7000, 3000); // outer wall faces
  L(4000, 115, 4000, 1000); L(4230, 115, 4230, 1000); L(4000, 1900, 4000, 3115); L(4230, 1900, 4230, 3115); // shared wall with a gap
  const cad: CadData = { layers: [{ name: "0", visible: true, isWall: true }], segs, texts: [{ x: 2000, y: 1500, h: 200, text: "LIVING", layer: 0 }, { x: 5600, y: 1500, h: 200, text: "BEDROOM", layer: 0 }], bounds: { minX: 0, minY: 0, maxX: 7230, maxY: 3230 }, units: "mm", source: "test" };
  const res = roomsFromCad(cad);
  it("finds two rooms named from the drawing", () => {
    expect(res.rooms.length).toBe(2);
    expect(res.rooms.map((r) => r.kind).sort()).toEqual(["bedroom", "living"]);
  });
  it("finds the doorway", () => expect(res.doors.length).toBeGreaterThanOrEqual(1));
});

describe("CAD rooms with wide doorways and irregular shapes", () => {
  // three 2 m rooms in a row; the middle one has a 1.5 m front door in the outer wall (75% of that wall open)
  const segs: number[] = [];
  const L = (x1: number, y1: number, x2: number, y2: number) => segs.push(x1, y1, x2, y2, 0);
  L(0, 0, 6000, 0); L(0, 0, 0, 3000); L(6000, 0, 6000, 3000); L(2000, 0, 2000, 3000); L(4000, 0, 4000, 3000);
  L(0, 3000, 2000, 3000); L(2000, 3000, 2250, 3000); L(3750, 3000, 6000, 3000);
  const cad: CadData = { layers: [{ name: "WALLS", visible: true, isWall: true }], segs, texts: [], bounds: { minX: 0, minY: 0, maxX: 6000, maxY: 3000 }, units: "mm", source: "t" };
  it("keeps a room whose front door is wide (no leak to outside)", () => {
    const r = roomsFromCad(cad);
    expect(r.rooms.length).toBe(3);
    expect(r.rooms.reduce((a, x) => a + x.w * x.h, 0)).toBe(6000 * 3000);
  });
  it("an L-shaped room comes back as two rectangles, not grid strips", () => {
    const s2: number[] = []; const M = (x1: number, y1: number, x2: number, y2: number) => s2.push(x1, y1, x2, y2, 0);
    // L: 6000 wide top half, 3000 wide bottom half; extra grid lines from a far-away wall stub at y=700,1400
    M(0, 0, 6000, 0); M(6000, 0, 6000, 3000); M(6000, 3000, 3000, 3000); M(3000, 3000, 3000, 6000); M(3000, 6000, 0, 6000); M(0, 6000, 0, 0);
    M(9000, 700, 9600, 700); M(9000, 1400, 9600, 1400);
    const r = roomsFromCad({ ...cad, segs: s2, bounds: { minX: 0, minY: 0, maxX: 9600, maxY: 6000 } });
    expect(r.rooms.length).toBe(2);
  });
});

describe("revisions", () => {
  it("letters run A..Z then AA", () => { expect(nextRev("A")).toBe("B"); expect(nextRev("Z")).toBe("AA"); expect(nextRev("AZ")).toBe("BA"); });
  it("diff lists a moved piece and the cost change", () => {
    const a = sampleImagePlan(); const b = structuredClone(a);
    b.furniture[0].x += 300; b.rooms[0].wallColor = b.rooms[0].wallColor === "navy" ? "teal" : "navy";
    const d = diffPlans(a, b);
    expect(d.items.length).toBeGreaterThanOrEqual(2);
  });
});

describe("plans and prices", () => {
  it("matches the blueprint", () => {
    expect([TIERS.pro.monthly, TIERS.pro.yearly, TIERS.firm.monthly, TIERS.firm.yearly]).toEqual([799, 7990, 3999, 39990]);
    expect(TIERS.firm.seats).toBe(5); expect(EXTRA_SEAT).toBe(499);
    expect(can("free", "dxf")).toBe(false); expect(can("pro", "dxf")).toBe(true); expect(needs("firm-portal")).toBe("firm");
  });
});

describe("libraries", () => {
  it("200+ materials incl. an India library, 40+ rugs in 3 sizes", () => {
    expect(MATERIALS.length).toBeGreaterThanOrEqual(200); expect(INDIA.length).toBeGreaterThanOrEqual(15);
    expect(RUGS.length).toBeGreaterThanOrEqual(40); expect(RUG_SIZES.length).toBe(3);
  });
  it("6 parametric templates with 10+ components each", () => {
    const templ = Object.entries(FURNITURE_CATALOG).filter(([, c]) => c.code).map(([k]) => k);
    const rich = templ.filter((k) => buildComponents(k as never, defaultParams(k as never)).length >= 10);
    expect(rich.length).toBeGreaterThanOrEqual(6);
    for (const k of ["sofa", "bed", "wardrobe", "tv-unit", "kitchen-counter", "armchair"]) expect(rich).toContain(k);
  });
});

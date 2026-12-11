import { describe, it, expect } from "vitest";
import type { CadData } from "../src/lib/plan";
import { floorHint, placeFiles, swapFloors, cropCad, cadFloors, buildFloorLevels, type FloorFile } from "../src/lib/floorplans";

// one sheet, two floor plans side by side 5 m apart: each two rooms with a doorway, labelled
function sheet(): CadData {
  const segs: number[] = [];
  const L = (x1: number, y1: number, x2: number, y2: number) => segs.push(x1, y1, x2, y2, 0);
  const box = (x: number, y: number, w: number, h: number) => { L(x, y, x + w, y); L(x + w, y, x + w, y + h); L(x + w, y + h, x, y + h); L(x, y + h, x, y); };
  const plan = (ox: number) => {
    box(ox, 0, 7230, 3230); box(ox + 115, 115, 7000, 3000);
    L(ox + 4000, 115, ox + 4000, 1000); L(ox + 4230, 115, ox + 4230, 1000); L(ox + 4000, 1900, ox + 4000, 3115); L(ox + 4230, 1900, ox + 4230, 3115);
  };
  plan(0); plan(12230);
  return {
    layers: [{ name: "WALLS", visible: true, isWall: true }], segs,
    texts: [
      { x: 2000, y: 1500, h: 200, text: "LIVING", layer: 0 }, { x: 5600, y: 1500, h: 200, text: "KITCHEN", layer: 0 },
      { x: 14230, y: 1500, h: 200, text: "BEDROOM", layer: 0 }, { x: 17830, y: 1500, h: 200, text: "BEDROOM", layer: 0 },
      { x: 3000, y: 3900, h: 400, text: "GROUND FLOOR PLAN", layer: 0 }, { x: 15230, y: 3900, h: 400, text: "FIRST FLOOR PLAN", layer: 0 },
    ],
    bounds: { minX: 0, minY: 0, maxX: 19460, maxY: 4300 }, units: "mm", source: "test.dxf",
  };
}
const img = (name: string): FloorFile => ({ kind: "image", name, src: "data:,", pxW: 1500, pxH: 1000 });

describe("Ready floor plans placed floor by floor", () => {
  it("reads the floor from a file name", () => {
    expect(floorHint("Ground Floor Plan.jpg")).toBe(0);
    expect(floorHint("GF.png")).toBe(0);
    expect(floorHint("first-floor.pdf")).toBe(1);
    expect(floorHint("2nd floor")).toBe(2);
    expect(floorHint("G+3 layout")).toBe(3);
    expect(floorHint("house plan")).toBeNull();
    expect(floorHint("terrace floor")).toBeNull();
  });

  it("puts named files on their floor and the rest from the ground up", () => {
    const { slots } = placeFiles([null, null, null], [img("plan a.jpg"), img("Second floor.jpg"), img("plan b.jpg")]);
    expect(slots.map((s) => (s && s.kind === "image" ? s.name : null))).toEqual(["plan a.jpg", "plan b.jpg", "Second floor.jpg"]);
  });

  it("adds floors up to G+4 when more files come in, and no further", () => {
    const { slots, leftover } = placeFiles([null], ["a", "b", "c", "d", "e", "f"].map(img));
    expect(slots).toHaveLength(5);
    expect(leftover).toHaveLength(1);
  });

  it("swaps floors but never puts 'same as below' on the ground floor", () => {
    const s: (FloorFile | null)[] = [img("a"), img("b"), { kind: "same" }];
    expect(swapFloors(s, 0, 1).map((x) => (x && x.kind === "image" ? x.name : x?.kind))).toEqual(["b", "a", "same"]);
    expect(swapFloors(s, 0, 2)).toBe(s);
  });

  it("splits one drawing into its floors, ground first, and lines them up", () => {
    const floors = cadFloors(sheet(), "house.dxf");
    expect(floors).toHaveLength(2);
    expect(floors.map((f) => (f.kind === "cad" ? f.viewName : ""))).toEqual(["GROUND FLOOR PLAN", "FIRST FLOOR PLAN"]);
    const [a, b] = floors.map((f) => (f.kind === "cad" ? cropCad(f.cad, f.view) : null));
    expect(a!.bounds.maxX).toBeCloseTo(b!.bounds.maxX, 0);
    expect(Math.min(...a!.segs.filter((_, i) => i % 5 === 0))).toBeCloseTo(Math.min(...b!.segs.filter((_, i) => i % 5 === 0)), 0);
  });

  it("builds one level per floor with rooms found, and copies a typical floor", () => {
    const floors = cadFloors(sheet(), "house.dxf");
    const { levels, results } = buildFloorLevels([...floors, { kind: "same" }], { name: "Jain residence", mmPerPx: null, wallHeight: 3000 });
    expect(levels).toHaveLength(3);
    expect(levels.map((l) => l.rooms.length)).toEqual([2, 2, 2]);
    expect(levels[0].rooms.map((r) => r.kind).sort()).toEqual(["kitchen", "living"]);
    expect(levels[1].rooms.every((r) => r.kind === "bedroom")).toBe(true);
    expect(levels[2].name).toBe("Jain residence · Second floor");
    expect(results.every((r) => r.ready)).toBe(true);
  });

  it("scales image floors from one measurement", () => {
    const { levels, results } = buildFloorLevels([img("g.jpg"), img("f.jpg")], { name: "", mmPerPx: 8, wallHeight: 3000 });
    expect(levels[1].underlay!.w).toBe(12000);
    expect(results[0].ready).toBe(false);
  });

  it("refuses to build with an empty floor", () => {
    expect(() => buildFloorLevels([img("g.jpg"), null], { name: "", mmPerPx: 8, wallHeight: 3000 })).toThrow(/First floor/);
  });
});

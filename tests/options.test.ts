import { describe, expect, it } from "vitest";
import { sampleImagePlan, roomAreaSqft } from "../src/lib/plan";
import { categoriesFor, categoryById, optionsFor, estimate, budgetEstimate, acTons, wallAreaSqm } from "../src/lib/options";
import { PRODUCTS } from "../src/lib/products";
import { parseCommand } from "../src/lib/voice";

const plan = sampleImagePlan();
const byName = (n: string) => plan.rooms.find((r) => r.name === n)!;

describe("options: what each room needs", () => {
  it("bedrooms get bed, wardrobe, AC, fan, paint, tiles, curtains; toilets get geyser and exhaust; kitchen gets chimney", () => {
    const ids = (n: string) => categoriesFor(byName(n)).map((c) => c.id);
    expect(ids("Master Bedroom")).toEqual(expect.arrayContaining(["bed", "wardrobe", "mattress", "ac", "fan", "paint", "tile", "light", "switch", "curtain"]));
    expect(ids("Toilet 1")).toEqual(expect.arrayContaining(["geyser", "exhaust", "tile"]));
    expect(ids("Toilet 1")).not.toContain("ac");
    expect(ids("Kitchen")).toContain("chimney");
    expect(ids("Garden")).toEqual([]);
  });
  it("AC options match the room's tonnage", () => {
    for (const n of ["Master Bedroom", "Bedroom 2", "Living"]) {
      const r = byName(n), list = optionsFor(categoryById("ac")!, r);
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((p) => p.tons === acTons(r))).toBe(true);
    }
  });
  it("paint litres come from wall area (2 coats, 10 m²/L) and tiles add 10% wastage", () => {
    const r = byName("Kitchen");
    expect(categoryById("paint")!.qty(r, plan).qty).toBe(Math.ceil((wallAreaSqm(r, plan) * 2) / 10));
    expect(categoryById("tile")!.qty(r, plan).qty).toBe(Math.ceil(roomAreaSqft(r) * 1.1));
  });
  it("every product links to a real seller page", () => {
    for (const p of PRODUCTS) expect(p.url).toMatch(/^https:\/\//);
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(PRODUCTS.length);
  });
});

describe("estimate", () => {
  it("is quantity × listed price per pick, with a qty override", () => {
    const r = byName("Master Bedroom");
    const p = { ...plan, picks: [{ roomId: r.id, category: "ac" as const, productId: "lg-15t-3s" }, { roomId: r.id, category: "paint" as const, productId: "ap-royale", qty: 20 }] };
    const e = estimate(p);
    const ac = e.lines.find((l) => l.cat.id === "ac")!, paint = e.lines.find((l) => l.cat.id === "paint")!;
    expect(ac.total).toBe(29690 * ac.qty);
    expect(paint.total).toBe(798 * 20);
    expect(e.total).toBe(ac.total + paint.total);
    expect(e.byRoom).toHaveLength(1);
  });
  it("the quick budget prices every room at the cheapest option", () => { const b = budgetEstimate(plan); expect(b.total).toBeGreaterThan(100000); expect(b.missing).toEqual([]); });
});

describe("voice opens the options page", () => {
  const edit = (t: string) => { const r = parseCommand(t, { plan }); if (!r.ok) throw new Error(r.clarify); return r.edits[0] as { kind: string; roomId?: string; category?: string; tab?: string }; };
  it.each([
    ["show AC options for master bedroom", "ac", "Master Bedroom"], ["tiles options for the kitchen", "tile", "Kitchen"], ["geyser options for toilet 1", "geyser", "Toilet 1"],
    ["what fan should I buy for living", "fan", "Living"], ["show me sofa options", "sofa", undefined],
  ])("%s", (t, cat, room) => {
    const e = edit(t); expect(e.kind).toBe("options"); expect(e.category).toBe(cat);
    expect(e.roomId ? plan.rooms.find((r) => r.id === e.roomId)!.name : undefined).toBe(room);
  });
  it("open the estimate", () => { expect(edit("open the estimate").tab).toBe("estimate"); });
  it("plain cost questions still read the cost", () => { expect(edit("how much does the kitchen cost").kind).toBe("cost"); });
});

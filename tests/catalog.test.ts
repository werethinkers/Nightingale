import { describe, expect, it } from "vitest";
import { BRANDED } from "../src/lib/catalog";
import { productsFor } from "../src/lib/products";

describe("branded catalog", () => {
  it("every row names a brand and links to an https listing", () => {
    for (const p of BRANDED) {
      expect(p.brand.trim().length).toBeGreaterThan(0);
      expect(p.url).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//);
      if (p.price != null) expect(p.price).toBeGreaterThan(0);
      if (p.mrp != null) expect(p.mrp).toBeGreaterThan(p.price ?? 0);
    }
  });
  it("has each kind's round in the picker", () => {
    // 50 per round; purifiers stopped at 35 and dryers at 13 (all in stock with product links).
    const min = { hob: 50, sink: 50, fridge: 50, dishwasher: 50, "water-purifier": 35, "washing-machine": 50, dryer: 13, "shoe-rack": 50, dresser: 50, "chest-of-drawers": 47, console: 50, "side-table": 50, recliner: 50, sideboard: 50, "bar-unit": 50, "bunk-bed": 48, swing: 50, mirror: 50, "office-chair": 50, altar: 50, "outdoor-chair": 50, vanity: 32, treadmill: 47, "exercise-bike": 29, bathtub: 44, diwan: 6, sofa: 50, "coffee-table": 38, "tv-unit": 50, armchair: 39, "lounge-chair": 39, ottoman: 50, bed: 50, "single-bed": 41, wardrobe: 50, "bedside-table": 39, mattress: 48, "dining-table": 40, "dining-chair": 39, desk: 40, bookshelf: 40, rug: 50, plant: 37, curtain: 50, fan: 50, ac: 44, geyser: 32, exhaust: 11, chimney: 21, light: 50, "toilet-wc": 50, basin: 42, shower: 38 } as const;
    for (const [kind, n] of Object.entries(min)) expect(productsFor(kind as keyof typeof min).length).toBeGreaterThanOrEqual(n);
  });
});

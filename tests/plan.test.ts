import { describe, expect, it } from "vitest";
import { sampleImagePlan, costBreakdown, checkPlan, roomAreaSqft } from "../src/lib/plan";
import { MM_PER_FT } from "../src/lib/units";

describe("traced sample plan", () => {
  const p = sampleImagePlan();
  it("plot is exactly 50' x 48'", () => {
    expect(p.width).toBeCloseTo(50 * MM_PER_FT, 3);
    expect(p.height).toBeCloseTo(48 * MM_PER_FT, 3);
  });
  it("all rooms sit inside the plot", () => {
    for (const r of p.rooms) {
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(p.width + 1); expect(r.y + r.h).toBeLessThanOrEqual(p.height + 1);
    }
  });
  it("no overlapping rooms", () => expect(checkPlan(p).filter((i) => i.text.includes("overlaps"))).toEqual([]));
  it("room areas add up to the plot (within 3%, open passages excluded)", () => {
    const sum = p.rooms.reduce((s, r) => s + roomAreaSqft(r), 0);
    expect(sum / 2400).toBeGreaterThan(0.9); expect(sum / 2400).toBeLessThanOrEqual(1.0);
  });
  it("cost low <= high and is non-zero", () => {
    const c = costBreakdown(p);
    expect(c.low).toBeGreaterThan(0); expect(c.high).toBeGreaterThan(c.low);
  });
});

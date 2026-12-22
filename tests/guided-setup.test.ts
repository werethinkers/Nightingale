import { describe, expect, it } from "vitest";
import { applyBudgetRange, applyPlotPreset, BUDGET_PRESETS, confirmFields, PLOT_PRESETS } from "../src/lib/guided-setup";
import { DEFAULT_REQUIREMENTS, toBrief } from "../src/lib/requirements";
import { MM_PER_FT } from "../src/lib/units";

describe("tap-first guided setup", () => {
  it("applies each plot preset in mm without changing the rest of the brief", () => {
    for (const [w,d] of PLOT_PRESETS) {
      const r=applyPlotPreset(DEFAULT_REQUIREMENTS,w,d);
      expect(toBrief(r).plotW).toBe(Math.round(w*MM_PER_FT));
      expect(toBrief(r).plotD).toBe(Math.round(d*MM_PER_FT));
      expect(r.touched).toEqual(expect.arrayContaining(["plotW","plotD"]));
      expect(r.members).toEqual(DEFAULT_REQUIREMENTS.members);
      expect(r.setbackMm).toEqual(DEFAULT_REQUIREMENTS.setbackMm);
    }
  });
  it("records an explicit choice of the already-suggested value without touching unrelated fields", () => {
    const r=confirmFields(DEFAULT_REQUIREMENTS,"facing","facing");
    expect(r.touched.filter(k=>k==="facing")).toHaveLength(1);
    expect(r.touched).not.toContain("plotW");
    expect(DEFAULT_REQUIREMENTS.touched).not.toContain("facing");
  });
  it("clears a target that falls outside a new budget range", () => {
    const r={...DEFAULT_REQUIREMENTS,budgetTarget:85};
    expect(applyBudgetRange(r,20,50).budgetTarget).toBeNull();
    expect(applyBudgetRange(r,75,100).budgetTarget).toBe(85);
    for(const [lo,hi] of BUDGET_PRESETS) expect(applyBudgetRange(r,lo,hi).budget).toEqual([lo,hi]);
  });
});

import { describe, expect, it } from "vitest";
import { useStudio, bundle, restore } from "../src/lib/store";
import { generateHome } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, toBrief } from "../src/lib/requirements";

describe("saving a design", () => {
  it("keeps every floor, the open floor and the brief, and brings them back", () => {
    const g = generateHome({ ...toBrief({ ...DEFAULT_REQUIREMENTS, plotW: 12192, plotD: 18288 }), floors: 3, bedrooms: 4, bathrooms: 4 });
    expect(g.plans).toHaveLength(3);
    useStudio.getState().setLevels(g.plans, g.report, { text: "brief", fileName: "brief.txt" });
    useStudio.getState().switchLevel(2);
    useStudio.getState().update((p) => ({ ...p, name: "Edited top floor" }), "Renamed");
    const saved = JSON.parse(JSON.stringify(bundle()));
    expect(saved.building.levels).toHaveLength(3);
    expect(saved.building.levels[2].name).toBe("Edited top floor");
    expect(saved.building.levels.every((l: { building?: unknown }) => !l.building)).toBe(true);

    useStudio.getState().setPlan(g.plans[0], { newDesign: true });
    expect(useStudio.getState().levels).toBeNull();
    restore(saved);
    const s = useStudio.getState();
    expect(s.levels).toHaveLength(3);
    expect(s.levelIndex).toBe(2);
    expect(s.plan.name).toBe("Edited top floor");
    expect(s.plan.building).toBeUndefined();
    expect(s.requirements?.fileName).toBe("brief.txt");
  });

  it("opens a design saved before floors were kept", () => {
    const g = generateHome(toBrief({ ...DEFAULT_REQUIREMENTS, plotW: 12192, plotD: 18288 }));
    restore(JSON.parse(JSON.stringify(g.plans[0])));
    expect(useStudio.getState().levels).toBeNull();
    expect(useStudio.getState().plan.rooms.length).toBe(g.plans[0].rooms.length);
  });
});

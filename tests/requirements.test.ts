import { describe, expect, it } from "vitest";
import { generateHome, briefFromText } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, toBrief, fromBrief, requirementsText, requirementsDoc, requirementsFileName, setbacks, type Requirements } from "../src/lib/requirements";

const req = (o: Partial<Requirements> = {}): Requirements => ({ ...DEFAULT_REQUIREMENTS, ...o });

describe("requirements brief", () => {
  it("the default answers generate a house", () => {
    const g = generateHome(toBrief(DEFAULT_REQUIREMENTS));
    expect(g.report.errors).toEqual([]);
    expect(g.plans.length).toBe(2);
  });

  it("maps neighbours to setbacks", () => {
    expect(setbacks({ left: "house", right: "house", rear: "house" })).toEqual({ sideSetback: 0, rearSetback: 900 });
    expect(setbacks({ left: "open", right: "house", rear: "garden" })).toEqual({ sideSetback: 600, rearSetback: 1500 });
  });

  it("maps kitchen, Vastu, work from home and elders", () => {
    const b = toBrief(req({ kitchen: "dual", utility: false, vastu: "none", needs: { ...DEFAULT_REQUIREMENTS.needs, wfh: true }, elders: 2, eldersOnGround: true }));
    expect(b.kitchen).toBe("closed");
    expect(b.utility).toBe(true);
    expect(b.vastu).toBe(false);
    expect(b.study).toBe(true);
    expect(b.elderlyGround).toBe(true);
    expect(toBrief(req({ kitchen: "convertible" })).kitchen).toBe("open");
    expect(toBrief(req({ floors: 1, lift: true, eldersOnGround: true, elders: 1 }))).toMatchObject({ lift: false, elderlyGround: false });
  });

  it("generates G + 4 flats with a lift from the answers", () => {
    const g = generateHome(toBrief(req({ floors: 5, floorUse: "flats", lift: true, bedrooms: 2, bathrooms: 2, plotW: 12192, plotD: 18288 })));
    expect(g.report.errors).toEqual([]);
    expect(g.plans.length).toBe(5);
  });

  it("a spoken brief fills the answers in", () => {
    const { brief } = briefFromText("4BHK on a 30 by 50 feet plot, north facing, G+2 with a lift, Vastu please");
    const r = fromBrief(brief);
    expect(r.floors).toBe(3);
    expect(r.lift).toBe(true);
    expect(r.facing).toBe("n");
    expect(r.bedrooms).toBe(4);
    expect(r.vastu).not.toBe("none");
  });

  it("writes every section into the text document", () => {
    const r = req({ name: "Sharma residence", notes: "A big east window", connections: [{ a: "Kitchen", b: "Dining", how: "direct" }] });
    const text = requirementsText(r, { date: new Date(2026, 11, 11) });
    for (const s of requirementsDoc(r)) expect(text).toContain(s.title.toUpperCase());
    expect(text).toContain("SHARMA RESIDENCE");
    expect(text).toContain("11 December 2026");
    expect(text).toContain("Kitchen ................ directly connected to dining");
    expect(text).toContain("A big east window");
    expect(text.split("\n").every((l) => l.length <= 72)).toBe(true);
    expect(requirementsFileName(r)).toBe("sharma-residence-requirements.txt");
    expect(requirementsFileName(req({ name: "" }))).toBe("home-requirements.txt");
  });

  it("adds the generated floors once the house is made", () => {
    const g = generateHome(toBrief(DEFAULT_REQUIREMENTS));
    const text = requirementsText(DEFAULT_REQUIREMENTS, { levels: g.plans });
    expect(text).toContain("THE DESIGN WE GENERATED");
    expect(text).toContain("Ground floor");
    expect(text).toContain("First floor");
  });
});

import { describe, expect, it } from "vitest";
import { generateHome, briefFromText } from "../src/lib/generator";
import {
  DEFAULT_REQUIREMENTS, toBrief, fromBrief, requirementsText, requirementsDoc, requirementsFileName, setbacks,
  household, suggestedBedrooms, compass, daylight, newMember, type Requirements,
} from "../src/lib/requirements";

const req = (o: Partial<Requirements> = {}): Requirements => ({ ...DEFAULT_REQUIREMENTS, ...o });
const joint = req({
  members: [
    { ...newMember("elders", "Parents"), groundFloor: true },
    newMember("couple", "Brother 1's family"),
    newMember("couple", "Brother 2's family"),
    { ...newMember("child", "Kids"), people: 3 },
  ],
  floors: 3, bedrooms: 5, bathrooms: 5, plotW: 12192, plotD: 18288,
});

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

  it("works out the family from the member cards", () => {
    const h = household(joint);
    expect(h).toMatchObject({ elders: 2, adults: 4, children: 3, total: 9, type: "Joint family" });
    expect(suggestedBedrooms(joint)).toBe(5); // parents, two couples, two rooms for three kids
    expect(household(req({ members: [newMember("man", "Me")] })).type).toBe("Living alone");
    expect(household(req({ members: [newMember("couple")] })).type).toBe("Couple");
    expect(suggestedBedrooms(req({ members: [newMember("couple")], guests: "often" }))).toBe(2);
  });

  it("maps kitchen, Vastu, work from home and elders", () => {
    const b = toBrief({ ...joint, kitchen: "dual", utility: false, vastu: "none", needs: { ...DEFAULT_REQUIREMENTS.needs, wfh: true } });
    expect(b).toMatchObject({ kitchen: "closed", utility: true, vastu: false, study: true, elderlyGround: true, elderly: 2, adults: 4, kids: 3 });
    expect(toBrief(req({ kitchen: "convertible" })).kitchen).toBe("open");
    expect(toBrief(req({ livingType: "formal" })).drawingRoom).toBe(true);
    expect(toBrief({ ...joint, floors: 1, lift: true })).toMatchObject({ lift: false, elderlyGround: false });
  });

  it("finds compass sides and daylight from the road side", () => {
    expect(compass("s")).toEqual({ front: "s", rear: "n", left: "w", right: "e" });
    expect(compass("e")).toEqual({ front: "e", rear: "w", left: "s", right: "n" });
    expect(daylight(req({ facing: "s", left: "house", right: "house", rear: "house" })).text).toContain("skylight");
    expect(daylight(req({ facing: "e", left: "house", right: "open", rear: "house" })).open).toEqual(["e", "n"]);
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
    expect(r.members.length).toBeGreaterThan(0);
  });

  it("writes every section into the text document", () => {
    const r = req({ name: "Sharma residence", notes: "A big east window", connections: [{ a: "Kitchen", b: "Dining", how: "direct" }], vastuNotes: "Main door north-east" });
    const text = requirementsText(r, { date: new Date(2026, 11, 11) });
    for (const s of requirementsDoc(r).filter((x) => x.id !== "assumptions")) expect(text).toContain(s.title.toUpperCase());
    expect(text).toContain("SHARMA RESIDENCE");
    expect(text).toContain("11 December 2026");
    expect(text).toMatch(/Kitchen \.+ directly connected to dining/);
    expect(text).toContain("A big east window");
    expect(text).toContain("Main door north-east");
    expect(text).toContain("Buildable footprint");
    expect(text.split("\n").every((l) => l.length <= 76)).toBe(true);
    expect(requirementsFileName(r)).toBe("sharma-residence-requirements.txt");
    expect(requirementsFileName(req({ name: "" }))).toBe("home-requirements.txt");
  });

  it("adds the room schedule, checks and estimate once the house is generated", () => {
    const g = generateHome(toBrief(joint));
    expect(g.report.errors).toEqual([]);
    const text = requirementsText(joint, { generated: g });
    for (const t of ["ROOM SCHEDULE OF THE GENERATED DESIGN", "CHECKS ON THE GENERATED DESIGN", "STUDIO ESTIMATE", "Ground floor", "Second floor", "Total built-up", "sq ft", "₹", "Brother 2's family", "WHAT THIS MEANS FOR THE DESIGN"]) expect(text).toContain(t);
    expect(text.split("\n").every((l) => l.length <= 76)).toBe(true);
  });
});

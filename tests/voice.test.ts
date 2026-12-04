import { describe, expect, it } from "vitest";
import { parseCommand, type Action } from "../src/lib/voice";
import { sampleImagePlan } from "../src/lib/plan";
import { parseLength, formatFtIn } from "../src/lib/units";

const plan = sampleImagePlan();
const ok = (text: string, selectedRoomId?: string) => {
  const r = parseCommand(text, { plan, selectedRoomId });
  if (!r.ok) throw new Error(`expected ok for "${text}" but got clarify: ${r.clarify}`);
  return r.actions;
};
const clarify = (text: string, selectedRoomId?: string) => {
  const r = parseCommand(text, { plan, selectedRoomId });
  if (r.ok) throw new Error(`expected clarification for "${text}" but got ${JSON.stringify(r.actions)}`);
  return r;
};

describe("lengths (never guess units)", () => {
  it.each([
    ["15 feet", 4572], ["14 feet 6 inches", 4419.6], ["14'6\"", 4419.6], ["4.5 m", 4500],
    ["4500 mm", 4500], ["450 cm", 4500], ["fifteen feet", 4572], ["12 ft 6 in", 3810], ["3.6 metres", 3600],
  ])("%s -> %d mm", (t, mm) => expect(parseLength(t)).toBeCloseTo(mm, 1));
  it("rejects a bare number", () => expect(parseLength("make it 15")).toBeNull());
  it("formats feet-inches", () => {
    expect(formatFtIn(4267.2)).toBe(`14'-0"`);
    expect(formatFtIn(4419.6)).toBe(`14'-6"`);
    expect(formatFtIn(3657.6)).toBe(`12'-0"`);
  });
});

describe("wall colours", () => {
  it("english", () => expect(ok("paint the living room sage green")).toEqual<Action[]>([{ type: "setWall", roomIds: ["living"], color: "sage-green" }]));
  it("misheard colour snaps to vocabulary", () => expect(ok("make the kitchen walls teracota")).toEqual([{ type: "setWall", roomIds: ["kitchen"], color: "terracotta" }]));
  it("hinglish", () => expect(ok("living room ki deewar hara kar do")).toEqual([{ type: "setWall", roomIds: ["living"], color: "sage-green" }]));
  it("master bedroom resolves uniquely", () => expect(ok("paint master bedroom navy")).toEqual([{ type: "setWall", roomIds: ["master"], color: "navy" }]));
  it("ordinal bedroom", () => expect(ok("make the second bedroom walls lavender")).toEqual([{ type: "setWall", roomIds: ["bed2"], color: "lavender" }]));
  it("all bedrooms", () => expect(ok("paint all bedrooms warm white")[0]).toMatchObject({ type: "setWall", color: "warm-white", roomIds: ["bed2", "master", "bed3"] }));
  it("uses selected room for 'it'", () => expect(ok("paint it mint", "puja")).toEqual([{ type: "setWall", roomIds: ["puja"], color: "mint" }]));
  it("vague colour asks", () => expect(clarify("make the dining room darker").clarify).toMatch(/exact colour/));
  it("bare 'bedroom' asks which one", () => {
    const r = clarify("paint the bedroom blue");
    expect(r.options).toEqual(["Bedroom 2", "Master Bedroom", "Bedroom 3"]);
  });
  it("no room and nothing selected asks", () => expect(clarify("paint it teal").clarify).toMatch(/Which room/));
});

describe("floors", () => {
  it("english", () => expect(ok("change the kitchen floor to granite")).toEqual([{ type: "setFloor", roomIds: ["kitchen"], material: "granite" }]));
  it("misheard material", () => expect(ok("bedroom 3 flooring valnut")).toEqual([{ type: "setFloor", roomIds: ["bed3"], material: "walnut" }]));
  it("hinglish", () => expect(ok("dining ka farsh marble kar do")).toEqual([{ type: "setFloor", roomIds: ["dining"], material: "italian-marble" }]));
  it("teak is a floor, teal is a colour", () => {
    expect(ok("puja floor teak")).toEqual([{ type: "setFloor", roomIds: ["puja"], material: "teak" }]);
    expect(ok("paint puja teal")).toEqual([{ type: "setWall", roomIds: ["puja"], color: "teal" }]);
  });
});

describe("dimensions", () => {
  it("feet + inches", () => expect(ok("make bedroom 3 14 feet 6 inches wide")).toEqual([{ type: "resize", roomId: "bed3", dim: "w", mm: 4420 }]));
  it("metres length", () => expect(ok("set the kitchen length to 3.2 metres")).toEqual([{ type: "resize", roomId: "kitchen", dim: "h", mm: 3200 }]));
  it("missing unit asks instead of guessing", () => expect(clarify("make the kitchen 12 wide").clarify).toMatch(/with a unit/));
  it("absurd size rejected", () => expect(clarify("make the kitchen 300 feet wide").clarify).toMatch(/looks wrong/));
});

describe("furniture", () => {
  it("add", () => expect(ok("add a wardrobe to the master bedroom")).toEqual([{ type: "addFurniture", roomId: "master", kind: "wardrobe" }]));
  it("hinglish add", () => expect(ok("living room mein rug lagao")).toEqual([{ type: "addFurniture", roomId: "living", kind: "rug" }]));
  it("remove ambiguous asks", () => expect(clarify("remove the bed").clarify).toMatch(/There are 3/));
  it("remove in room", () => expect(ok("remove the bed from bedroom 3")[0]).toMatchObject({ type: "removeFurniture" }));
});

describe("views, cost, undo", () => {
  it("3d", () => expect(ok("show 3D")).toEqual([{ type: "view", mode: "3d" }]));
  it("3d hinglish", () => expect(ok("3D dikhao")).toEqual([{ type: "view", mode: "3d" }]));
  it("2d", () => expect(ok("back to 2D")).toEqual([{ type: "view", mode: "2d" }]));
  it("cost", () => expect(ok("what's the total cost")).toEqual([{ type: "cost" }]));
  it("cost hinglish", () => expect(ok("kitna kharcha hoga")).toEqual([{ type: "cost" }]));
  it("undo", () => expect(ok("undo")).toEqual([{ type: "undo" }]));
});

describe("misheard rooms", () => {
  it("'giving room' is not silently applied when it could be living or dining", () => {
    const r = parseCommand("paint the giving room mint", { plan });
    // 'giving' is 1 edit from 'living' and 2 from 'dining': closest wins
    expect(r.ok && r.actions[0]).toMatchObject({ roomIds: ["living"] });
  });
  it("unknown bedroom number asks", () => expect(clarify("paint bedroom 5 mint").clarify).toMatch(/Which/));
});

describe("numbers without a unit or dimension are never guessed", () => {
  it("asks for the unit", async () => {
    const { parseCommand } = await import("../src/lib/voice");
    const { sampleImagePlan } = await import("../src/lib/plan");
    const plan = sampleImagePlan();
    const r = parseCommand("make the kitchen 12", { plan });
    expect(r.ok).toBe(false);
    const r2 = parseCommand("make the kitchen 12 feet", { plan });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.clarify).toMatch(/Width or length/);
    expect(parseCommand("select bedroom 3", { plan }).ok).toBe(true);
    expect(parseCommand("bedroom 3", { plan }).ok).toBe(true);
  });
});

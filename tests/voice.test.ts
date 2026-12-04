import { describe, expect, it } from "vitest";
import { parseCommand, type Edit } from "../src/lib/voice";
import { sampleImagePlan, findGaps, findOverlaps, checkPlan, type Plan } from "../src/lib/plan";
import { parseLength, formatFtIn } from "../src/lib/units";
import { MATERIAL_BY_ID } from "../src/lib/library";

const base = sampleImagePlan();
type Ctx = { plan?: Plan; selectedId?: string; lastFurnitureIds?: string[]; lastRoomIds?: string[] };
const run = (text: string, c: Ctx = {}) => parseCommand(text, { plan: c.plan ?? base, selectedId: c.selectedId, lastFurnitureIds: c.lastFurnitureIds, lastRoomIds: c.lastRoomIds });
const ok = (text: string, c: Ctx = {}) => {
  const r = run(text, c);
  if (!r.ok) throw new Error(`expected ok for "${text}" but got clarify: ${r.clarify}`);
  return r;
};
const clarify = (text: string, c: Ctx = {}) => {
  const r = run(text, c);
  if (r.ok) throw new Error(`expected clarification for "${text}" but got ${r.chips.join(" | ")}`);
  return r;
};
const room = (p: Plan, id: string) => p.rooms.find((r) => r.id === id)!;
const tiled = (p: Plan) => { expect(findGaps(p)).toEqual([]); expect(findOverlaps(p)).toEqual([]); };

describe("lengths (never guess units)", () => {
  it.each([
    ["15 feet", 4572], ["14 feet 6 inches", 4419.6], ["14'6\"", 4419.6], ["4.5 m", 4500],
    ["4500 mm", 4500], ["450 cm", 4500], ["fifteen feet", 4572], ["12 ft 6 in", 3810], ["3.6 metres", 3600],
  ])("%s -> %d mm", (t, mm) => expect(parseLength(t)).toBeCloseTo(mm, 1));
  it("rejects a bare number", () => expect(parseLength("make it 15")).toBeNull());
  it("formats feet-inches", () => { expect(formatFtIn(4267.2)).toBe(`14'-0"`); expect(formatFtIn(4419.6)).toBe(`14'-6"`); });
});

describe("walls, floors, ceilings, palette", () => {
  it("english colour", () => expect(room(ok("paint the living room sage green").plan, "living").wallColor).toBe("sage-green"));
  it("misheard colour snaps", () => expect(room(ok("make the kitchen walls teracota").plan, "kitchen").wallColor).toBe("terracotta"));
  it("hinglish", () => expect(room(ok("living room ki deewar hara kar do").plan, "living").wallColor).toBe("sage-green"));
  it("master bedroom resolves uniquely", () => expect(room(ok("paint master bedroom navy").plan, "master").wallColor).toBe("navy"));
  it("ordinal bedroom", () => expect(room(ok("make the second bedroom walls lavender").plan, "bed2").wallColor).toBe("lavender"));
  it("all bedrooms", () => { const p = ok("paint all bedrooms warm white").plan; for (const id of ["bed2", "master", "bed3"]) expect(room(p, id).wallColor).toBe("warm-white"); });
  it("two named rooms", () => { const p = ok("paint living and dining sand beige").plan; expect(room(p, "living").wallColor).toBe("sand-beige"); expect(room(p, "dining").wallColor).toBe("sand-beige"); });
  it("selected room for 'it'", () => expect(room(ok("paint it mint", { selectedId: "puja" }).plan, "puja").wallColor).toBe("mint"));
  it("vague colour asks", () => expect(clarify("make the dining room darker").clarify).toMatch(/exact colour/));
  it("bare 'bedroom' asks which one, with one-tap answers", () => {
    const r = clarify("paint the bedroom blue");
    expect(r.options?.map((o) => o.label)).toEqual(["Bedroom 2", "Master Bedroom", "Bedroom 3"]);
    expect(r.options?.[0].command).toBe("paint the Bedroom 2 blue");
  });
  it("no room and nothing selected asks", () => expect(clarify("paint it teal").clarify).toMatch(/Which room/));
  it("floors", () => {
    expect(room(ok("change the kitchen floor to granite").plan, "kitchen").floor).toBe("granite");
    expect(room(ok("bedroom 3 flooring valnut").plan, "bed3").floor).toBe("walnut");
    expect(room(ok("dining ka farsh marble kar do").plan, "dining").floor).toBe("italian-marble");
  });
  it("teak is a floor, teal is a colour", () => {
    expect(room(ok("puja floor teak").plan, "puja").floor).toBe("teak");
    expect(room(ok("paint puja teal").plan, "puja").wallColor).toBe("teal");
  });
  it("India collection", () => expect(room(ok("make the puja floor blue pottery").plan, "puja").floor).toBe("in-rajasthani-blue-pottery-tile"));
  it("ceiling", () => expect(room(ok("give the living room a cove ceiling").plan, "living").ceiling).toBe("ceil-cove-gypsum-with-light-trough"));
  it("primary wall palette restyles every room using it", () => {
    const styled = ok("apply the boho style").plan;
    const p = ok("make the primary wall pistachio", { plan: styled }).plan;
    expect(p.palette["primary-wall"].materialId).toBe("pistachio");
    expect(room(p, "bed2").wallColor).toBe("palette:primary-wall");
  });
  it("all alias targets exist in the library", () => {
    for (const id of ["ivory-white", "warm-white", "sand-beige", "sage-green", "mint", "sky-blue", "powder-blue", "navy", "blush-pink", "mustard", "light-grey", "charcoal", "lavender", "terracotta", "mocha", "vitrified-tile", "ceramic-antiskid", "italian-marble", "indian-marble", "oak", "kota-stone", "concrete"])
      expect(MATERIAL_BY_ID.has(id), id).toBe(true);
  });
});

describe("several edits in one sentence = one result", () => {
  it("paint and floor with 'its'", () => {
    const r = ok("paint the living room sage green and make its floor walnut");
    expect(r.edits).toHaveLength(2);
    expect(room(r.plan, "living").wallColor).toBe("sage-green");
    expect(room(r.plan, "living").floor).toBe("walnut");
  });
  it("hinglish 'aur'", () => {
    const r = ok("kitchen ki deewar terracotta aur farsh granite");
    expect(room(r.plan, "kitchen").wallColor).toBe("terracotta");
    expect(room(r.plan, "kitchen").floor).toBe("granite");
  });
  it("clarifying the second part keeps the first", () => {
    const r = clarify("paint the kitchen mint and paint the bedroom navy");
    expect(r.done).toHaveLength(1);
    expect(r.options?.[0].command).toMatch(/^paint the kitchen mint and paint the Bedroom 2 navy$/);
  });
});

describe("room resizing keeps the plan tiled (no gaps, no overlaps)", () => {
  it("relative: 'make the living room smaller' asks by how much", () => {
    const r = clarify("make the living room smaller");
    expect(r.options?.map((o) => o.label)).toContain("1 foot");
  });
  it("relative with amount moves the shared wall; the neighbour grows by the same amount", () => {
    const res = run("make the living room 1 foot smaller in width");
    const r = res.ok ? res : (() => { const o = res.options![0]; return ok(o.command); })();
    const before = room(base, "living"), after = room(r.plan, "living");
    expect(after.w).toBe(before.w - 305);
    tiled(r.plan);
    const grew = r.plan.rooms.filter((x) => x.w > room(base, x.id).w);
    expect(grew.length).toBeGreaterThan(0);
    expect(grew.every((g) => g.w - room(base, g.id).w === 305)).toBe(true);
  });
  it("absolute: kitchen 12 ft wide, plan stays tiled", () => {
    const res = run("make the kitchen 12 feet wide");
    const r = res.ok ? res : ok(res.options![0].command);
    expect(room(r.plan, "kitchen").w).toBe(3658);
    tiled(r.plan);
  });
  it("move the wall between kitchen and dining? not neighbours vertically → explains", () => {
    const r = run("move the wall between living and dining 1 foot east");
    if (r.ok) { expect(room(r.plan, "living").w).toBe(room(base, "living").w + 305); tiled(r.plan); }
    else expect(r.clarify).toMatch(/minimum|share|wall/);
  });
  it("refuses to go below NBC minimum", () => expect(clarify("make the puja 2 feet wide from the east side").clarify).toMatch(/minimum|outer wall/));
  it("missing unit asks instead of guessing", () => expect(clarify("make the kitchen 12 wide").clarify).toMatch(/with a unit/));
  it("a bare number asks", () => expect(clarify("make the kitchen 12").clarify).toMatch(/unit/));
});

describe("furniture: move without overlapping anything", () => {
  it("'move wardrobe to corner' gives only the corners that are free", () => {
    const r = run("move wardrobe to corner");
    if (r.ok) { tiledFurniture(r.plan); }
    else { expect(r.options!.length).toBeGreaterThan(0); for (const o of r.options!) tiledFurniture(ok(o.command).plan); }
  });
  it("named corner", () => {
    const r = run("move the wardrobe to the north east corner");
    if (r.ok) tiledFurniture(r.plan); else expect(r.clarify).toMatch(/space/);
  });
  it("relative slide is capped by obstacles", () => {
    const r = run("move the sofa 20 feet left");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.clarify).toMatch(/free|can't move/);
  });
  it("relative slide needs a unit", () => expect(clarify("move the coffee table 2 left").clarify).toMatch(/unit/));
  it("several beds → asks which", () => expect(clarify("move the bed to the centre").options!.length).toBe(3));
  it("move to another room", () => {
    const r = ok("move the coffee table to the dining");
    expect(r.plan.furniture.find((f) => f.kind === "coffee-table")!.roomId).toBe("dining");
    tiledFurniture(r.plan);
  });
  it("rotate", () => { const r = run("rotate the coffee table"); if (r.ok) tiledFurniture(r.plan); });
  it("add furniture lands collision-free", () => { const r = ok("add an armchair to the living room"); tiledFurniture(r.plan); });
  it("add then move it in one sentence", () => {
    const r = ok("add a bookshelf to bedroom 3 and move it to the west wall");
    const b = r.plan.furniture.find((f) => f.kind === "bookshelf")!;
    expect(b.x).toBe(room(r.plan, "bed3").x);
    tiledFurniture(r.plan);
  });
});

describe("parametric furniture by voice (trade terms)", () => {
  const withChair = ok("add an armchair to the living room");
  const chairId = withChair.furniture[0];
  const p = withChair.plan;
  it("arms up 20 mm (relative, mm default)", () => {
    const r = ok("arms up 20 mm", { plan: p, lastFurnitureIds: [chairId] });
    expect(r.plan.furniture.find((f) => f.id === chairId)!.params!.armHeight).toBe(660);
  });
  it("several params in one sentence", () => {
    const r = ok("make the armchair legs cabriole and nailheads antique brass and piping contrast black", { plan: p });
    const prm = r.plan.furniture.find((f) => f.id === chairId)!.params!;
    expect(prm.legStyle).toBe("cabriole"); expect(prm.nailheadFinish).toBe("met-antique-brass"); expect(prm.piping).toBe("contrast-black");
  });
  it("hex socket bolt / 2 inch apart", () => {
    const r = ok("use hex socket bolts on the armchair and nailheads 2 inch apart", { plan: p });
    const prm = r.plan.furniture.find((f) => f.id === chairId)!.params!;
    expect(prm.legBolt).toBe("m8-hex"); expect(prm.nailheadSpacing).toBe("2-inch");
  });
  it("upholster in emerald velvet", () => expect(ok("upholster the armchair in emerald velvet", { plan: p }).plan.furniture.find((f) => f.id === chairId)!.params!.fabric).toBe("fab-velvet-emerald"));
  it("out of range asks", () => expect(clarify("set the armchair seat height to 700 mm", { plan: p }).clarify).toMatch(/between 380 and 500/));
  it("inspect opens the viewer", () => { const r = ok("show the armchair exploded", { plan: p }); expect(r.edits[0]).toMatchObject({ kind: "view", mode: "inspect" }); });
});

describe("plan, openings, lights, cost, views", () => {
  it("whole home by voice", () => { const r = ok("3BHK on a 30 by 40 feet plot, east facing, with car parking"); expect((r.edits[0] as Extract<Edit, { kind: "generate" }>).brief).toMatchObject({ bedrooms: 3, facing: "e", parking: "car", plotW: 9144 }); });
  it("missing plot unit asks", () => expect(clarify("2BHK on a 30 by 40 plot north facing").clarify).toMatch(/unit/));
  it("window on an inside wall is refused", () => expect(clarify("add a window to the living on the north wall").clarify).toMatch(/inside wall/));
  it("window asks which wall", () => expect(clarify("add a window to bedroom 2").options!.length).toBeGreaterThan(0));
  it("door between two rooms", () => { const r = run("add a door between living and dining"); if (r.ok) expect(r.plan.openings.length).toBe(base.openings.length + 1); });
  it("pendant light", () => expect(ok("add a pendant light to the dining").plan.lights.length).toBe(base.lights.length + 1));
  it("cost", () => expect(ok("what's the total cost?").edits[0].kind).toBe("cost"));
  it("cost delta", () => expect(ok("how much did that add").edits[0].kind).toBe("costDelta"));
  it("views", () => { expect(ok("show isometric").edits[0]).toMatchObject({ mode: "iso" }); expect(ok("show 3d").edits[0]).toMatchObject({ mode: "3d" }); });
  it("style", () => expect(ok("make it warm earthy").plan.style).toBe("warm-earthy"));
  it("fix issues leaves no errors it can fix", () => {
    const r = ok("fix all issues");
    expect(checkPlan(r.plan).filter((i) => i.level === "error" && i.fix).length).toBe(0);
  });
  it("undo", () => expect(ok("undo").edits[0].kind).toBe("undo"));
});

function tiledFurniture(p: Plan) {
  const errs = checkPlan(p).filter((i) => i.level === "error" && /overlaps|blocks the door|sticks out/.test(i.text));
  expect(errs.map((e) => e.text)).toEqual([]);
}

describe("voice: split and resize keep the plan tiled", () => {
  const plan = sampleImagePlan();
  const ok = (c: string, p = plan) => { const r = parseCommand(c, { plan: p }); if (!r.ok) throw new Error(r.clarify); return r; };
  it("split the living room in two", () => {
    const r = ok("split the living room in two");
    expect(r.plan.rooms.length).toBe(plan.rooms.length + 1);
    expect(findGaps(r.plan)).toEqual([]); expect(findOverlaps(r.plan)).toEqual([]);
  });
  it("asks which bedroom", () => { const r = parseCommand("split the bedroom in half", { plan }); expect(r.ok).toBe(false); });
  it("make living room narrower: neighbours absorb the space", () => {
    const r = ok("make the living room 2 feet narrower from the east side");
    expect(findGaps(r.plan)).toEqual([]); expect(findOverlaps(r.plan)).toEqual([]);
    expect(r.rooms.length).toBeGreaterThan(1);
  });
  it("move wardrobe to a corner stays inside and clear", () => {
    const r = ok("move the wardrobe in master bedroom to the north-west corner");
    const issues = checkPlan(r.plan).filter((i) => /overlaps|sticks out|blocks/.test(i.text));
    expect(issues).toEqual([]);
  });
});

describe("half commands never dead-end", () => {
  const sofa = base.furniture.find((f) => f.kind === "sofa")!.id;
  const bed2 = base.rooms.find((r) => r.name === "Bedroom 2")!.id;
  it("'corner' is never heard as 'counter'", () => {
    const r = clarify("move it to the corner", { lastFurnitureIds: [sofa] });
    expect(r.clarify).toMatch(/corner/i);
    expect(r.options!.every((o) => /sofa/.test(o.command))).toBe(true);
  });
  it("a place without a verb means move", () => { expect(clarify("sofa to corner").clarify).toMatch(/Which corner/); });
  it("a bare colour paints the selected room", () => { expect(ok("green", { selectedId: bed2 }).chips[0]).toMatch(/Bedroom 2\.walls/); });
  it("a bare colour with nothing selected asks which room", () => { const r = clarify("sage green"); expect(r.clarify).toMatch(/which room/i); expect(r.options!.length).toBeGreaterThan(2); });
  it("remove it / delete use the selection", () => {
    expect(ok("remove it", { lastFurnitureIds: [sofa] }).chips[0]).toMatch(/remove sofa/);
    expect(ok("delete", { selectedId: sofa }).chips[0]).toMatch(/remove sofa/);
  });
  it("filler words are ignored", () => { expect(clarify("uh move the sofa to the um corner").clarify).toMatch(/Which corner/); });
  it.each(["move the", "add a", "make it", "paint", "colour"])("'%s' offers options", (t) => {
    const r = clarify(t, { selectedId: bed2 }); expect(r.options?.length ?? 0).toBeGreaterThan(0);
  });
});

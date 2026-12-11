import { describe, expect, it } from "vitest";
import { generateHome } from "../src/lib/generator";
import { tableFor } from "../src/lib/furnish";
import { isOutdoor, type Plan, type Room } from "../src/lib/plan";
import { DEFAULT_REQUIREMENTS, syncFloorPlan, toBrief, type Requirements } from "../src/lib/requirements";

const B = (type: string, attached: boolean, dressing: boolean) => ({ type, attached, dressing });
const home = generateHome(toBrief(syncFloorPlan({
  ...DEFAULT_REQUIREMENTS,
  plotW: 12192, plotD: 18288, facing: "w", floors: 3, lift: true, right: "open", rear: "open",
  parking: "car", vastu: "balanced", kitchen: "open",
  bedSize: "king", diningSeats: 10, drawingSeats: 8, loungeSeats: 6,
  kitchenExtras: ["Chimney and hob", "Built-in oven", "Dishwasher", "Pantry", "Breakfast counter"],
  gymUse: ["Cardio machines", "Yoga and stretching"],
  members: [...DEFAULT_REQUIREMENTS.members, { id: "m-k2", kind: "child", label: "Second child", people: 1 }],
  floorPlan: [
    { beds: 1, baths: 2, spaces: ["living", "drawing", "parking"], rooms: [B("parents", true, true)] },
    { beds: 0, baths: 1, spaces: ["kitchen", "dining", "puja", "utility", "store"], rooms: [] },
    { beds: 2, baths: 2, spaces: ["gym"], rooms: [B("master", true, true), B("kids", true, false)] },
  ],
} as never as Requirements)));

const all = () => home.plans.flatMap((p: Plan) => p.rooms.map((r) => ({ p, r })));
const find = (re: RegExp) => all().find(({ r }) => re.test(r.name));
const inRoom = (p: Plan, r: Room) => p.furniture.filter((f) => f.roomId === r.id);
const kinds = (p: Plan, r: Room) => inRoom(p, r).map((f) => f.kind);

describe("every room comes furnished", () => {
  it("builds the house the brief asked for", () => {
    expect(home.plans.length).toBeGreaterThan(0);
    expect(home.report.errors).toEqual([]);
  });

  it("leaves no room inside the house empty", () => {
    const bare = all()
      .filter(({ r }) => !isOutdoor(r) && !r.site && !["passage", "stair"].includes(r.kind) && !/^lift$/i.test(r.name))
      .filter(({ p, r }) => inRoom(p, r).length === 0)
      .map(({ r }) => r.name);
    expect(bare).toEqual([]);
  });

  it("fits a kitchen out as a kitchen, with what the client asked for in it", () => {
    const k = find(/^Kitchen/)!;
    expect(k).toBeTruthy();
    const got = kinds(k.p, k.r);
    for (const want of ["kitchen-counter", "hob", "sink", "fridge", "tall-unit", "chimney"]) expect(got).toContain(want);
    expect(got).toContain("oven");
    expect(got).toContain("dishwasher");
  });

  it("gives a bedroom a bed of the size asked for, a wardrobe and bedside tables", () => {
    const m = find(/^Master Bedroom/)!;
    const got = kinds(m.p, m.r);
    expect(got).toContain("bed");
    expect(got).toContain("wardrobe");
    expect(got.filter((k) => k === "bedside-table").length).toBeGreaterThanOrEqual(2);
    const bed = inRoom(m.p, m.r).find((f) => f.kind === "bed")!;
    expect(bed.params?.mattress).toBe("king");
  });

  it("seats the dining table for the number the client gave", () => {
    const d = find(/^Dining/)!;
    const table = inRoom(d.p, d.r).find((f) => f.kind === "dining-table");
    expect(table).toBeTruthy();
    expect(Math.max(table!.w, table!.h)).toBe(tableFor(10)[0]);
    expect(kinds(d.p, d.r).filter((k) => k === "dining-chair").length).toBeGreaterThan(4);
  });

  it("furnishes the rooms that used to come out bare: dressing, mandir, gym, utility, store", () => {
    for (const re of [/^Dressing/, /^Puja/, /^Home gym/, /^Utility/, /^Store/]) {
      const hit = find(re);
      expect(hit, `${re} is in the plan`).toBeTruthy();
      expect(inRoom(hit!.p, hit!.r).length, `${hit!.r.name} is furnished`).toBeGreaterThan(0);
    }
    const gym = find(/^Home gym/)!;
    expect(kinds(gym.p, gym.r)).toContain("treadmill");
    expect(kinds(gym.p, gym.r)).toContain("yoga-mat");
    expect(kinds(find(/^Puja/)!.p, find(/^Puja/)!.r)).toContain("altar");
  });

  it("puts a WC, a basin, a mirror and somewhere to wash in every bathroom", () => {
    for (const { p, r } of all().filter((x) => x.r.kind === "toilet")) {
      const got = kinds(p, r);
      expect(got, r.name).toContain("toilet-wc");
      expect(got.some((k) => k === "basin" || k === "vanity"), `${r.name} has somewhere to wash`).toBe(true);
      expect(got, r.name).toContain("mirror");
    }
  });

  it("hangs curtains at the windows of the rooms people sit in", () => {
    const l = find(/^Living|^Family living/)!;
    const windows = l.p.openings.filter((o) => o.roomId === l.r.id && o.kind === "window").length;
    if (windows) expect(kinds(l.p, l.r).filter((k) => k === "curtain").length).toBe(windows);
  });
});

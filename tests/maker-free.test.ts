import { trimUnderTops } from "../src/lib/maker/spec";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../src/lib/maker/examples";
import { CUSTOM, alter, freeTemplate, paramsOf, specOf } from "../src/lib/maker/free";
import { make, qtyOf, type Params } from "../src/lib/maker/model";
import { check } from "../src/lib/maker/checks";
import { boq } from "../src/lib/maker/boq";
import { sheets } from "../src/lib/maker/sheets";
import { dxf } from "../src/lib/maker/cad";
import { dae } from "../src/lib/maker/model3d";
import { hear } from "../src/lib/maker/speak";
import { tidy } from "../src/lib/maker/spec";

const design = (p: Params) => make(freeTemplate(p)!, p), bad = (p: Params) => check(design(p)).filter((c) => c.state === "fail");
const bx = (id: string, w: number, h: number, d: number, at: number[][], o = {}) => ({ id, name: id, shape: "box", material: "plywood", finish: "f", w, h, d, at, ...o });
const CABINET = { kind: "cabinet", name: "Open cabinet", finishes: [{ id: "f", name: "Oak", look: "wood", colour: "#C49A66" }], parts: [bx("side", 18, 700, 400, [[-591, 0, 0]], { mirror: "x" }), bx("top", 1200, 18, 400, [[0, 700, 0]]), bx("shelf", 1164, 18, 380, [[0, 40, 0], [0, 350, 0]]), bx("divider", 18, 292, 380, [[0, 58, 0]])], joints: [{ a: "side", b: "top", how: "dowel" }, { a: "shelf", b: "side", how: "screw" }] };

describe("a piece described part by part", () => {
  it.each(EXAMPLES)("%s builds, prices and draws", (_, s) => {
    const p = paramsOf(s)!, d = design(p), c = check(d); expect(c.filter((q) => q.state === "fail")).toEqual([]); expect(c.find((q) => q.id === "joined")!.state).toBe("ok"); expect(d.parts.length).toBeGreaterThan(3); expect(d.drawn!.length).toBeGreaterThan(2);
    const b = boq(d, 10), one = boq(d, 1); expect(b.total).toBeGreaterThan(one.total); expect(b.total).toBeLessThan(one.total * 10 + 1); expect(b.rows.every((r) => r.amount >= 0 && Number.isFinite(r.amount) && r.item.trim())).toBe(true);
    const sh = sheets(d, { date: "", checks: c }, one), file = dxf(sh); expect(file).toContain("LWPOLYLINE"); expect(file + JSON.stringify(sh)).not.toMatch(/NaN|undefined|Infinity/); expect(dae(d)).not.toMatch(/NaN|undefined/);
  }, 20000);
  it("copies the brief's own sizes", () => { const d = design(paramsOf(EXAMPLES[0][1])!); expect([d.W, d.D, d.H]).toEqual([500, 500, 600]); expect(d.parts.find((q) => q.id === "feet")!.at).toHaveLength(3); });
  it("keeps board thickness when the piece is resized, and stays joined", () => { const p = paramsOf(CABINET)!; for (const [width, height, depth] of [[1800, 718, 400], [800, 1100, 300], [2000, 500, 600]]) { const q = { ...p, width, height, depth }, d = design(q); expect([d.W, d.H, d.D].map(Math.round)).toEqual([width, height, depth]); expect(d.parts.find((x) => x.id === "side")!.size[0]).toBe(18); expect(check(d).filter((c) => c.state === "fail" || ["joined", "clash"].includes(c.id) && c.state !== "ok")).toEqual([]); } });
  it("buys boards as sheets", () => { const b = boq(design(paramsOf(CABINET)!), 1); expect(b.rows.find((r) => r.id === "ply18")!.buy).toBe(1); expect(b.layouts[0].sheets.flat().length).toBe(6); });
  it("lists legs that face different ways as one part", () => { const d = design(paramsOf(EXAMPLES[2][1])!), leg = d.parts.find((q) => q.id === "leg-in")!; expect(qtyOf(leg)).toBe(6); expect(leg.copies).toHaveLength(6); expect(dae(d).match(/<node id="n\d+-0" name="\d+ Leg, inner strip \d"/g)).toHaveLength(6); });
  it("survives nonsense from an AI", () => {
    for (const v of [null, 5, "x", [], {}, { parts: [] }, { parts: [null, 3, {}] }, { parts: [{ shape: "turned", points: [[1]] }] }, { parts: [{ shape: "cut-top", h: 10, points: [[0, 0], [1, 0], ["a", null]] }] }]) { const s = tidy(v); if (s) expect(s.parts.length).toBeGreaterThan(0); }
    const wild = paramsOf({ kind: "??", name: "<b>x</b>", finishes: [{ id: "a", colour: "red" }], parts: [{ id: "A b", name: "One", shape: "box", w: 1e9, h: "40", d: 200, at: [["x", 0, 0]], finish: "zz", mirror: "q", around: 9999 }, { id: "A b", shape: "tube", r: 8, points: [[0, 0, 0], [0, 0, 0], [0, 300, 0]] }, { shape: "cut-front", d: 20, points: [[0, 0], [100, 0], [0, 100], [100, 100]] }], joints: [{ a: "a-b", b: "nope" }] })!;
    expect(wild).toBeTruthy(); expect(JSON.stringify(specOf(wild))).not.toContain("<b>"); const d = design(wild); expect(() => sheets(d, { date: "", checks: check(d) }, boq(d, 1))).not.toThrow();
  });
});
describe("changing a described piece", () => {
  const p = paramsOf(EXAMPLES[0][1])!, say = (text: string, from = p) => hear(freeTemplate(from)!, from, text);
  it.each<[string, Partial<Params>]>([["make it 700 mm high", { height: 700 }], ["olive green base", { "f-red": "#6B7A3A" }], ["make it blue", { "f-red": "#35567D" }], ["60 cm wide and black base", { width: 600, "f-red": "#1D1C1B" }]])("%s", (text, want) => { const h = say(text); expect(h.problems).toEqual([]); expect(h.params).toMatchObject(want); expect(bad(h.params)).toEqual([]); });
  it("swaps a part's material", () => { const h = say("marble top"), top = design(h.params).parts.find((q) => q.id === "top")!; expect(top.look!.look).toBe("veins"); expect(boq(design(say("walnut top").params), 1).rows.some((r) => r.item.startsWith("Walnut"))).toBe(true); });
  it("renames a finish with its colour", () => expect(design(say("blue base").params).parts.find((q) => q.name === "Bell base")!.look!.name).toBe("Ink blue lacquer"));
  it.each(["please add a small lower shelf between the legs", "make the legs lower and add a rail", "taller legs"])("leaves the size alone for: %s", (t) => { const h = say(t); expect(h.params.height ?? p.height).toBe(p.height); expect(h.params.width).toBe(p.width); });
  it("takes a part away", () => { const h = say("remove the feet"); expect(h.params).toBe(h.params); const q = say("remove the foot"); expect(design(q.params).parts.some((x) => x.id === "feet")).toBe(false); });
  it("understands commands", () => { expect(say("undo").action).toBe("undo"); expect(say("make 12 pieces").pieces).toBe(12); });
  it("adds a part the AI sends and keeps the size and colours already chosen", () => { const now = { ...p, height: 650, "f-red": "#35567D" }, a = alter(now, { put: [{ id: "ring", name: "Lower shelf", shape: "cylinder", material: "brass", finish: "steel", w: 330, h: 6, wall: 12, at: [[0, 150, 0, 0]] }] }); expect(a.changed).toBe(true); expect(a.params).toMatchObject({ height: 650, "f-red": "#35567D" }); expect(design(a.params).parts.some((q) => q.name === "Lower shelf")).toBe(true); });
  it("grows when a part is added on top, and never empties the piece", () => { const a = alter(p, { put: [{ id: "jar", name: "Jar", shape: "cylinder", material: "glass", finish: "stone", w: 100, h: 200, at: [[0, 600, 0, 0]] }] }); expect(a.params.height).toBe(800); const n = alter(p, { remove: specOf(p)!.parts.map((q) => q.id) }); expect(n.changed).toBe(false); expect(n.params).toBe(p); });
  it("opens as its own product", () => { expect(freeTemplate(p)!.id).toBe(CUSTOM); expect(freeTemplate({ spec: "{" })).toBeNull(); });
});

describe("tidying what the AI describes", () => {
  it("trims a column that pokes through its top, and leaves posts that pass a shelf alone", () => {
    const spec = structuredClone(Object.fromEntries(EXAMPLES).brass), base = { ...spec.parts[0], profile: [], path: [], holes: [], wall: 0, shape: "cylinder" as const }, part = (id: string, w: number, h: number, y: number) => ({ ...base, id, name: id, w, d: w, h, at: [[0, y, 0, 0]] as typeof base.at });
    const h = (parts: (typeof base)[]) => trimUnderTops({ ...spec, parts } as unknown as Parameters<typeof trimUnderTops>[0]).parts[0].h;
    expect(h([part("column", 200, 720, 0), part("top", 320, 10, 690)])).toBe(690); expect(h([part("column", 200, 690, 0), part("top", 320, 10, 690)])).toBe(690); expect(h([part("post", 40, 1500, 0), part("shelf", 320, 20, 690)])).toBe(1500);
  });
});

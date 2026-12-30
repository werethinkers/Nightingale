import { describe, expect, it } from "vitest";
import { adopt, adoptPhoto, askSchema, lookSchema } from "../src/lib/maker/ai";
import { boq } from "../src/lib/maker/boq";
import { dxf } from "../src/lib/maker/cad";
import { check } from "../src/lib/maker/checks";
import { envelope, make, type Params } from "../src/lib/maker/model";
import { meshVolume } from "../src/lib/maker/mesh";
import { finishes } from "../src/lib/maker/photo";
import { svg } from "../src/lib/maker/render";
import { sheets } from "../src/lib/maker/sheets";
import { hear } from "../src/lib/maker/speak";
import { SOFA_START, TEMPLATES, templateById } from "../src/lib/maker/templates";

const t = templateById("sofa")!, shapes = ["rounded", "angled", "curved"], base = make(t).params, sofa = (p: Params) => make(t, { ...p }), fails = (p: Params) => check(sofa(p)).filter((c) => c.state === "fail").map((c) => `${c.id}: ${c.detail}`);
describe("curved sofas", () => {
  const cases: [string, Params][] = [...shapes.map((s): [string, Params] => [s, { ...SOFA_START[s], piping: "yes" }]), ...shapes.map((s): [string, Params] => [`${s} asked for by voice from the standard sofa`, { shape: s }]),
    ["angled right", { ...SOFA_START.angled, side: "right" }], ["angled, sharp", { ...SOFA_START.angled, bend: 45, split: 35 }], ["angled, slight", { ...SOFA_START.angled, bend: 10 }], ["curved deep bend", { ...SOFA_START.curved, bend: 55 }],
    ...["plinth", "round", "straight", "tapered"].map((l): [string, Params] => [`rounded on ${l} legs`, { ...SOFA_START.rounded, legs: l }]), ["armchair", { ...SOFA_START.rounded, width: 1000, seats: 1, scatter: 1 }]];
  it.each(cases)("%s can be built at its exact width", (_, p) => {
    const d = sofa(p); expect(fails(p)).toEqual([]); const e = envelope(d.parts.filter((q) => !q.outside && !q.loose)); expect(e.x1 - e.x0).toBeCloseTo(d.W, 0); expect(d.W).toBeCloseTo(Number({ ...base, ...p }.width), 0);
    for (const q of d.parts) if (q.mesh) expect(meshVolume(q.mesh), q.id).toBeGreaterThan(0);
  });
  it("turns the end that was asked for", () => { const x = (side: string) => { const d = sofa({ ...SOFA_START.angled, side }), m = d.parts.find((q) => q.id === "shell-cover")!, v = m.mesh!.v.map((q) => [q[0] + m.at[0][0], q[2] + m.at[0][2]]), front = v.sort((a, b) => b[1] - a[1])[0]; return front[0]; }; expect(x("left")).toBeLessThan(0); expect(x("right")).toBeGreaterThan(0); });
  it("costs more than nothing and buys piping", () => { const b = boq(sofa({ ...SOFA_START.angled, piping: "yes" }), 1); expect(JSON.stringify(b)).toMatch(/[Pp]iping/); expect(b.total).toBeGreaterThan(20000); });
});
describe("one-page design sheet", () => {
  it.each(TEMPLATES.map((q) => q.id))("%s has one", (id) => { const d = make(templateById(id)!), all = sheets(d, { date: "1 Jan 2027", checks: check(d) }), s = svg(all[0]); expect(all[0].title).toBe("Design sheet"); for (const w of ["Front elevation", "Section A-A", "Parts schedule", "Materials and finishes"]) expect(s).toContain(w); expect(s).not.toMatch(/NaN|undefined/); expect(all[0].scale).toBe(all[1].scale); expect(all.map((q) => q.title)).toEqual(expect.arrayContaining(["3D views", "Carpenter cut list", "Making guide"])); expect(all.map(svg).join()).not.toMatch(/NaN|undefined|Infinity/); });
  it("uses the picture on paper and lines in CAD", () => { const d = sofa(SOFA_START.angled), all = sheets(d, { date: "", checks: [], shot: { src: "data:image/png;base64,AAAA", box: { x0: -2000, x1: 2000, y0: -1500, y1: 2500 } } }); expect(svg(all[0])).toContain("<image"); expect(dxf(all)).not.toContain("base64"); });
});
describe("talking about sofas", () => {
  const say = (text: string, from: Params = base) => hear(t, from, text);
  it.each<[string, Params]>([["make it curved", { shape: "curved" }], ["add cobalt piping", { piping: "yes", accent: "cobalt" }], ["add three cushions", { scatter: 3 }], ["olive green fabric with cobalt piping", { color: "olive", accent: "cobalt", piping: "yes" }], ["boucle fabric", { cloth: "boucle" }], ["bend it 30", { shape: "angled", bend: 30 }]])("%s", (text, want) => { const h = say(text); expect(h.problems).toEqual([]); expect(h.params).toMatchObject(want); });
  it("leaves the fabric alone when only the piping is recoloured", () => expect(say("piping olive").params.color).toBe(base.color));
});
describe("AI answers", () => {
  it("only offers real settings", () => { for (const s of [askSchema(t), lookSchema()]) expect(JSON.stringify(s)).toContain('"additionalProperties":false'); });
  it("applies good values and reports bad ones", () => { const r = adopt(t, base, [{ key: "width", value: "2400" }, { key: "color", value: "#d8cdbc" }, { key: "depth", value: "9000" }, { key: "nonsense", value: "1" }, { key: "height", value: "" }]); expect(r.params).toMatchObject({ width: 2400, color: "#D8CDBC", depth: base.depth, height: base.height }); expect(r.problems).toHaveLength(2); });
  it("refuses a design that cannot be built", () => { const r = adopt(t, base, [{ key: "width", value: "1000" }, { key: "seats", value: "4" }]); if (r.changed.length) expect(fails(r.params)).toEqual([]); else expect(r.params).toEqual(base); });
  it("makes the sofa in the photo", () => { const r = adoptPhoto(t, base, { settings: Object.entries({ shape: "angled", side: "left", bend: 28, split: 40, width: 2700, seats: 2, height: 760, seatHeight: 430, armHeight: 560, armWidth: 115, legs: "plinth", wood: "wenge", piping: "yes", accent: "#1F3FA8", scatter: 3, print: "brush", cloth: "boucle", color: "#DCD3C4" }).map(([key, value]) => ({ key, value: String(value) })) }); expect(r.params).toMatchObject({ shape: "angled", width: 2700, piping: "yes", color: "#DCD3C4" }); expect(fails(r.params)).toEqual([]); });
});
it("reads fabric, trim and base from a photo", () => { const n = 100, px = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = x > 15 && x < 85 && y > 30 && y < 34 ? [30, 60, 170] : x > 15 && x < 85 && y > 33 && y < 75 ? [215, 200, 178] : x > 20 && x < 40 && y >= 75 && y < 82 ? [45, 30, 24] : [245, 246, 248]; px.set([...c, 255], (y * n + x) * 4); } const f = finishes(px, n); expect(f.fabric).toBe("#D7C8B2"); expect(f.accent).toBe("#1E3CAA"); expect(f.darkWood).toBe(true); });

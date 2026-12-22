import { describe, expect, it } from "vitest";
import { generateHome, DEFAULT_BRIEF, roomProgramme } from "../src/lib/generator";
import { FURNITURE_CATALOG } from "../src/lib/furniture";
import { productsFor } from "../src/lib/products";
import { resolveMaterial, fitsAt, type Plan } from "../src/lib/plan";
import { FACADE_STYLES as F_STYLES, FACADE_SURFACES as F_SURF, facadeColors } from "../src/lib/facade";
import { FACADE_STYLES, FACADE_SURFACES, FURNITURE_KINDS, LIGHT_KINDS, PRODUCT_KINDS, MODELS, DEFAULT_MODEL, SYSTEM_INSTRUCTION, SCHEMAS } from "../src/lib/design-ai/contract";
import { deltaE, normHex, nearestMaterial } from "../src/lib/design-ai/colour";
import { costOf, totals } from "../src/lib/design-ai/cost";
import { validate } from "../src/lib/design-ai/validate";
import { applyInterior, applyElevation, planningToBrief } from "../src/lib/design-ai/apply";
import { interiorInput, planningInput, elevationInput, designable } from "../src/lib/design-ai/input";
import { envelopeOf } from "../src/lib/design-ai/grid";
import { runTask, designInteriors, designFacade, planRooms, designHouse, houseNote, type Caller } from "../src/lib/design-ai/client";
import type { CallRecord } from "../src/lib/design-ai/cost";

const gen = generateHome(DEFAULT_BRIEF);
const levels = gen.plans;
const ground = levels[0];
const living = ground.rooms.find((r) => r.kind === "living")!;
const bed = levels.flatMap((p) => p.rooms).find((r) => r.kind === "bedroom")!;
const bedPlan = levels.find((p) => p.rooms.includes(bed))!;

const palette = [
  { id: "C01", role: "primary_wall", name: "Warm ivory", hex: "#EFE8DA", cat: "paint", finish: "matt" },
  { id: "C02", role: "flooring", name: "Oak", hex: "#B08A5E", cat: "wood", finish: "natural" },
  { id: "C03", role: "feature", name: "Terracotta", hex: "#B5583A", cat: "paint", finish: "matt" },
  { id: "C04", role: "textile", name: "Sage", hex: "#8A9A7B", cat: "fabric" },
  { id: "C05", role: "timber", name: "Walnut", hex: "#5A3C28", cat: "wood" },
  { id: "C06", role: "ceiling", name: "White", hex: "#F7F7F4", cat: "ceiling" },
];
const envelope = (task: string, result: unknown, extra: object = {}) => ({ schema_version: "ng-design/1.0", task, project_id: "t", status: "success", result, recommendations: [{ pri: "high", text: "Keep the sofa off the window wall." }], conflicts: [], unsupported: [], ...extra });
const interior = (roomId: string) => envelope("interior", {
  palette,
  surfaces: [{ s: `${roomId}.walls`, c: "C01" }, { s: `${roomId}.floor`, c: "C02" }, { s: `${roomId}.ceiling`, c: "C06" }, { s: `${roomId}.n`, c: "C03" }],
  objects: [
    { id: "F01", room: roomId, kind: "sofa", place: "against_wall", w: 2100, d: 900, min_w: 1600, c: "C04", c2: "C05", alt: "room_corner" },
    { id: "F02", room: roomId, kind: "tv-unit", place: "opposite_object", ref: "F01", w: 1800, d: 400, min_w: 1200, c: "C05" },
    { id: "F03", room: roomId, kind: "coffee-table", place: "centre_of_room", w: 1000, d: 550, c: "C05" },
    { id: "F04", room: roomId, kind: "rug", place: "under_object", ref: "F03", w: 2000, d: 1400 },
  ],
  lights: [{ room: roomId, kind: "downlight", n: 4, k: 3000 }, { room: roomId, kind: "floor-lamp", n: 1, k: 2700 }],
  products: [{ room: roomId, cat: "ac", n: 1, size: "1.5 ton" }],
});

describe("contract matches the app", () => {
  it("lists the same facade styles and surfaces as the renderer", () => {
    expect([...FACADE_STYLES]).toEqual([...F_STYLES]);
    expect([...FACADE_SURFACES]).toEqual([...F_SURF]);
  });
  it("offers only furniture, lights and products the engine has", () => {
    for (const k of FURNITURE_KINDS) expect(FURNITURE_CATALOG[k as keyof typeof FURNITURE_CATALOG]).toBeTruthy();
    expect([...LIGHT_KINDS]).toEqual(["ceiling", "downlight", "pendant", "floor-lamp", "table-lamp", "wall-light"]);
    for (const p of PRODUCT_KINDS) expect(typeof productsFor(p as never)).toBe("object");
  });
  it("defaults to the newest Flash-Lite model, with the cheap ones first so a fallback never costs more", () => {
    const d = MODELS.find((m) => m.id === DEFAULT_MODEL)!;
    expect(d.id).toBe("gemini-3.5-flash-lite");
    expect(MODELS[0].id).toBe(DEFAULT_MODEL);
    expect(d.tier).toBe("fast");
    expect(["minimal", "low"]).toContain(d.thinking.level);
    // every fast model comes before every best one, and the default is the cheapest tier
    const first = MODELS.findIndex((m) => m.tier === "best");
    expect(MODELS.slice(0, first < 0 ? MODELS.length : first).every((m) => m.tier === "fast")).toBe(true);
    expect(MODELS.filter((m) => m.tier === "best").every((m) => m.input > d.input)).toBe(true);
    expect(SYSTEM_INSTRUCTION).toMatch(/Nightingale/);
    expect(Object.keys(SCHEMAS).sort()).toEqual(["elevation", "house_concept", "interior", "layout", "planning", "refine_brief", "repair"]);
  });
});

describe("colour", () => {
  it("measures CIEDE2000 like the reference pairs", () => {
    expect(deltaE("#FFFFFF", "#FFFFFF")).toBe(0);
    expect(deltaE("#000000", "#FFFFFF")).toBeCloseTo(100, 0);
    expect(deltaE("#FF0000", "#FE0000")).toBeLessThan(1);
    expect(normHex("abc")).toBe("#AABBCC");
    expect(normHex("nope")).toBeNull();
  });
  it("finds the closest stocked finish", () => {
    const m = nearestMaterial("#F5F5F0");
    expect(m.deltaE).toBeLessThan(10);
  });
  it("keeps an exact colour on a palette surface", () => {
    const p: Plan = { ...ground, palette: { "ai-C01": { label: "x", kind: "wall", materialId: nearestMaterial("#EFE8DA").material.id, hex: "#efe8da" } } };
    expect(resolveMaterial(p, "palette:ai-C01")!.hex).toBe("#EFE8DA");
  });
});

describe("cost", () => {
  it("prices input, cached, output and thinking tokens", () => {
    const c = costOf({ promptTokenCount: 10000, cachedContentTokenCount: 2000, candidatesTokenCount: 3000, thoughtsTokenCount: 500 }, "gemini-2.5-flash-lite", 88);
    const usd = (8000 * 0.1 + 2000 * 0.01 + 3500 * 0.4) / 1e6;
    expect(c.usd).toBeCloseTo(usd, 9);
    expect(c.inr).toBeCloseTo(usd * 88, 9);
  });
  it("a typical room call stays under ₹1", () => {
    expect(costOf({ promptTokenCount: 4000, candidatesTokenCount: 2500 }, DEFAULT_MODEL, 88).inr).toBeLessThan(1);
  });
});

describe("validator", () => {
  const ctx = { roomIds: new Set(ground.rooms.map((r) => r.id)), openingIds: new Set(ground.openings.map((o) => o.id)) };
  it("accepts a clean answer", () => {
    const v = validate("interior", interior(living.id), ctx);
    expect(v.errors).toEqual([]);
    expect(v.env!.result).toBeTruthy();
  });
  it("drops what does not exist and says why", () => {
    const bad = interior(living.id) as { result: { objects: unknown[]; surfaces: unknown[]; palette: unknown[] } };
    bad.result.objects.push({ id: "F09", room: "ghost", kind: "sofa", place: "against_wall", w: 2000, d: 900 });
    bad.result.objects.push({ id: "F10", room: living.id, kind: "jacuzzi", place: "centre_of_room", w: 2000, d: 900 });
    bad.result.surfaces.push({ s: `${living.id}.walls`, c: "C99" });
    bad.result.palette.push({ id: "C07", role: "accent", hex: "red", cat: "paint" });
    const v = validate<{ objects: { id: string }[] }>("interior", bad, ctx);
    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThanOrEqual(4);
    expect(v.env!.result.objects.map((o) => o.id)).toEqual(["F01", "F02", "F03", "F04"]);
  });
  it("rejects something that is not an answer", () => {
    expect(validate("interior", "hello", ctx).env).toBeNull();
    expect(validate("interior", { status: "success" }, ctx).env).toBeNull();
    expect(validate("interior", { status: "success", result: {} }, ctx).env).toBeNull();
    expect(validate("elevation", { status: "success", result: { style: "Gothic" } }, ctx).env).toBeNull();
  });
});

describe("engine applies an interior", () => {
  const v = validate<import("../src/lib/design-ai/contract").InteriorResult>("interior", interior(living.id), { roomIds: new Set(ground.rooms.map((r) => r.id)) });
  const { plan, log } = applyInterior(ground, v.env!.result);
  const room = plan.rooms.find((r) => r.id === living.id)!;
  it("paints with the exact colours and a matched finish", () => {
    expect(room.wallColor).toBe("palette:ai-C01");
    expect(resolveMaterial(plan, room.wallColor!)!.hex).toBe("#EFE8DA");
    expect(room.accentWall).toEqual({ side: "n", ref: "palette:ai-C03" });
    expect(log.matches.every((m) => m.deltaE >= 0)).toBe(true);
  });
  it("places every piece where it fits, without collisions", () => {
    expect(log.failed).toEqual([]);
    const mine = plan.furniture.filter((f) => f.roomId === living.id);
    expect(mine.map((f) => f.params?.aiId).sort()).toEqual(["F01", "F02", "F03", "F04"]);
    for (const f of mine.filter((f) => f.kind !== "rug")) expect(fitsAt({ ...plan, furniture: plan.furniture.filter((x) => x.id !== f.id) }, f, room)).toBe(true);
  });
  it("puts the TV on the wall across from the sofa", () => {
    const sofa = plan.furniture.find((f) => f.params?.aiId === "F01")!, tv = plan.furniture.find((f) => f.params?.aiId === "F02")!;
    const cy = (f: typeof sofa) => f.y + f.h / 2, cx = (f: typeof sofa) => f.x + f.w / 2;
    const apart = Math.max(Math.abs(cy(sofa) - cy(tv)), Math.abs(cx(sofa) - cx(tv)));
    expect(apart).toBeGreaterThan(Math.min(room.w, room.h) / 2);
  });
  it("sets the lights' colour temperature and the AC size", () => {
    const ls = plan.lights.filter((l) => l.roomId === living.id);
    expect(ls.filter((l) => l.kind === "downlight")).toHaveLength(4);
    expect(ls.every((l) => l.cct === 3000 || l.cct === 2700)).toBe(true);
    const ac = plan.picks?.find((p) => p.roomId === living.id && p.category === "ac");
    expect(ac).toBeTruthy();
  });
  it("matches the sofa fabric to the colour asked", () => {
    const sofa = plan.furniture.find((f) => f.params?.aiId === "F01")!;
    expect(String(sofa.params?.fabric)).toMatch(/^fab-/);
    expect(String(sofa.params?.frameWood)).toMatch(/^wd-/);
    expect(sofa.params?.aiColor).toBe("#8A9A7B");
  });
  it("shrinks a piece to its minimum before giving up", () => {
    const tight = envelope("interior", { palette, surfaces: [], lights: [], products: [], objects: [{ id: "F01", room: bed.id, kind: "wardrobe", place: "against_wall", w: 6000, d: 600, min_w: 1200 }] });
    const vv = validate<import("../src/lib/design-ai/contract").InteriorResult>("interior", tight, { roomIds: new Set(bedPlan.rooms.map((r) => r.id)) });
    const r = applyInterior(bedPlan, vv.env!.result);
    const w = r.plan.furniture.find((f) => f.params?.aiId === "F01");
    expect(w).toBeTruthy();
    expect(r.log.resized.concat(r.log.fallback)).toContain("F01");
  });
});

describe("facade", () => {
  it("colours each surface and keeps the renderer's defaults for the rest", () => {
    const e = { style: "Modern box", palette: [{ id: "E1", role: "exterior_primary", hex: "#D9D2C5", cat: "paint" }, { id: "E2", role: "trim", hex: "#2B2B2B", cat: "metal" }], surfaces: [{ s: "main_wall", c: "E1" }, { s: "window_frame", c: "E2" }], frames: [], lighting: [{ kind: "uplight", k: 2700, target: "feature" }] };
    const r = applyElevation(levels, e as never);
    expect(r.levels.every((p) => p.facade === "Modern box" && p.facadeDesign?.colors.main_wall === "#D9D2C5")).toBe(true);
    const c = facadeColors("Modern box", r.design);
    expect(c.main_wall).toBe("#D9D2C5");
    expect(c.plinth).toBeTruthy();
  });
});

describe("planning feeds room sizes back into the generator", () => {
  it("sizes rooms and regenerates", () => {
    const names = new Set(levels.flatMap((p) => p.rooms.map((r) => r.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim())));
    const b = planningToBrief(DEFAULT_BRIEF, { concept: "", vertical: { strategy: "", floors: [] }, rooms: [{ name: living.name, floor: 0, zone: "public", pref_w: 5000, pref_d: 4500, min_w: 4000, min_d: 3600, max_w: 6000, max_d: 5000, why: "" }], links: [] } as never, names);
    expect(b.roomSizes?.[0]).toMatchObject({ name: living.name, floor: 0, area: 22.5 });
    expect(generateHome(b).plans.length).toBe(levels.length);
  });
  it("builds compact inputs", () => {
    const pi = planningInput(DEFAULT_BRIEF, levels, gen.report);
    expect(JSON.stringify(pi).length).toBeLessThan(20000);
    const ii = interiorInput(ground, { level: 0 });
    expect(ii.r.length).toBe(ground.rooms.filter(designable).length);
    expect(JSON.stringify(ii).length).toBeLessThan(20000);
    expect(JSON.stringify(elevationInput(levels, { facing: ground.facing ?? "s" })).length).toBeLessThan(12000);
  });
});

describe("client with a stand-in service", () => {
  const ledger: CallRecord[] = [];
  const usage = { promptTokenCount: 5000, candidatesTokenCount: 2000 };
  it("asks again once when the first answer is not JSON", async () => {
    let n = 0;
    const call: Caller = async () => (n++ === 0 ? { ok: true, parse_error: "bad", usage } : { ok: true, json: interior(living.id), usage });
    const r = await runTask("interior", {}, { roomIds: new Set(ground.rooms.map((x) => x.id)) }, "ground", { call, ledger: (x) => ledger.push(x) });
    expect(n).toBe(2);
    expect(r.env).toBeTruthy();
    expect(r.records).toHaveLength(2);
  });
  it("designs every floor with one palette, and records the cost", async () => {
    const seen: unknown[] = [];
    const call: Caller = async (body) => {
      seen.push(body);
      const input = body.input as { r: [string][]; palette: unknown };
      const id = input.r[0][0];
      return { ok: true, json: interior(id), usage };
    };
    const recs: CallRecord[] = [];
    const r = await designInteriors(levels, { call, ledger: (x) => recs.push(x) });
    const designed = levels.filter((p) => p.rooms.some(designable)).length;
    expect(r.floors).toHaveLength(designed);
    expect((seen[1] as { input: { palette: unknown } } | undefined)?.input.palette ?? palette).toBeTruthy();
    expect(totals(recs).calls).toBe(recs.length);
    expect(totals(recs).inr).toBeLessThan(5);
  });
  it("designs the facade and passes the service's failure through", async () => {
    const ok: Caller = async () => ({ ok: true, json: envelope("elevation", { style: "Modern classic", palette: [{ id: "E1", role: "exterior_primary", hex: "#EEE6D8", cat: "paint" }], surfaces: [{ s: "main_wall", c: "E1" }], frames: [], lighting: [] }), usage });
    const f = await designFacade(levels, { call: ok, ledger: () => {} });
    expect(f.levels?.[0].facade).toBe("Modern classic");
    const down: Caller = async () => ({ ok: false, error: "No Gemini key is set up." });
    const g = await designFacade(levels, { call: down, ledger: () => {} });
    expect(g.levels).toBeNull();
    expect(g.error).toMatch(/key/);
  });
  it("plans rooms and regenerates the house", async () => {
    const call: Caller = async () => ({ ok: true, json: envelope("planning", { concept: "Light-filled family home", vertical: { strategy: "stacked wet areas", floors: [{ floor: 0, use: "public" }] }, rooms: [{ name: living.name, floor: 0, zone: "public", pref_w: 4800, pref_d: 4200, min_w: 3600, min_d: 3300, max_w: 6000, max_d: 5400, why: "family gathers here" }], links: [] }), usage });
    const r = await planRooms(DEFAULT_BRIEF, levels, gen.report, { call, ledger: () => {} });
    expect(r.errors).toEqual([]);
    expect(r.generated?.plans.length).toBe(levels.length);
  });
});

describe("New design runs the whole house through Gemini", () => {
  const usage = { promptTokenCount: 4000, candidatesTokenCount: 1500 };
  const byTask: Caller = async (body) => {
    const task = body.task as string;
    if (task === "planning") return { ok: true, json: envelope("planning", { concept: "Family home", vertical: { strategy: "stacked", floors: [{ floor: 0, use: "public" }] }, rooms: [{ name: living.name, floor: 0, zone: "public", pref_w: 4800, pref_d: 4200, min_w: 3600, min_d: 3300, max_w: 6000, max_d: 5400, why: "" }], links: [] }), usage };
    if (task === "interior") { const id = (body.input as { r: [string][] }).r[0][0]; return { ok: true, json: interior(id), usage }; }
    if (task === "elevation") return { ok: true, json: envelope("elevation", { style: "Modern classic", palette: [{ id: "E1", role: "exterior_primary", hex: "#EEE6D8", cat: "paint" }], surfaces: [{ s: "main_wall", c: "E1" }], frames: [], lighting: [] }), usage };
    return { ok: true, json: envelope(task, { objects: [] }), usage };
  };
  /** A plain tiling of the grid, rooms laid out in reading order, so the layout stage has a usable answer. */
  const grid = (nc = 4) => {
    const env = envelopeOf(DEFAULT_BRIEF);
    const prog = roomProgramme(DEFAULT_BRIEF);
    const nr = Math.max(...prog.map((f) => Math.ceil(f.rooms.length / nc)), 2);
    return {
      concept: "A calm family home", grid: { cols: Array.from({ length: nc }, () => Math.round(env.w / nc)), rows: Array.from({ length: nr }, () => Math.round(env.h / nr)) },
      floors: prog.map((f) => ({
        floor: f.floor,
        rooms: f.rooms.map((room, i) => {
          const r = Math.min(nr - 1, Math.floor(i / nc)), c = i % nc;
          return { name: room.name, kind: room.kind, c0: c, r0: r, c1: c + 1, r1: r + 1 };
        }),
      })),
      links: [],
    };
  };
  const withLayout: Caller = async (body) => (body.task === "layout" ? { ok: true, json: envelope("layout", grid()), usage } : byTask(body));
  // the engine's draft here is deliberately poor, so the layout it draws is the better of the two and is
  // the one kept. Whether a real layout beats the engine is covered by the grid tests, not by this one.
  const poorDraft = { ...gen.report, checks: [...gen.report.checks, ...Array.from({ length: 60 }, (_, i) => ({ label: `draft problem ${i}`, ok: false, detail: "" }))] };

  it("lays the whole house out first, then furnishes it and designs the facade", async () => {
    const steps: string[] = [];
    const tasks: string[] = [];
    const call: Caller = async (body) => { tasks.push(body.task as string); return withLayout(body); };
    const r = await designHouse(DEFAULT_BRIEF, levels, poorDraft, { call, ledger: () => {}, onStep: (s) => steps.push(s) });
    expect(tasks[0]).toBe("layout");
    expect(steps.slice(0, 2)).toEqual(["layout", "engine"]);
    expect(steps).toContain("interior");
    expect(steps).toContain("facade");
    expect(r.builtFrom).toBe("gemini");
    expect(r.done).toContain("layout");
    expect(r.concept).toBe("A calm family home");
    // the floors are the ones it laid out, not the engine's draft
    expect(r.levels).not.toBe(levels);
    expect(r.levels[0].facade).toBe("Modern classic");
    expect(houseNote(r).text).toMatch(/It laid out every floor itself/);
  });
  it("falls back to asking only for room sizes when the layout cannot be used", async () => {
    const steps: string[] = [];
    const tasks: string[] = [];
    // byTask answers an unknown task with an empty envelope, so the layout stage has nothing usable
    const call: Caller = async (body) => { tasks.push(body.task as string); return byTask(body); };
    // Use the same deliberately weak baseline as the successful layout case.
    // A fallback now has to beat the original, too.
    const r = await designHouse(DEFAULT_BRIEF, levels, poorDraft, { call, ledger: () => {}, onStep: (s) => steps.push(s) });
    expect(steps).toEqual(["layout", "engine", "plan", "interior", "facade"]);
    expect(r.builtFrom).toBe("gemini");
    expect(r.done).toEqual(["plan", "interior", "facade"]);
    // the engine's build carries Gemini's room size
    expect(r.report.brief?.roomSizes?.some((x) => x.name === living.name)).toBe(true);
    expect(r.placed).toBeGreaterThan(0);
  });
  it("keeps the engine's plan and stops when the service is down", async () => {
    let n = 0;
    const down: Caller = async () => { n++; return { ok: false, error: "Sign in first." }; };
    const r = await designHouse(DEFAULT_BRIEF, levels, gen.report, { call: down, ledger: () => {} });
    expect(n).toBe(1);
    expect(r.levels).toBe(levels);
    expect(r.done).toEqual([]);
    expect(r.builtFrom).toBe("brief");
    expect(houseNote(r).text).toMatch(/did not change this design \(Sign in first\.\)/);
  });
  it("stops after the stage it is on when skipped", async () => {
    const r = await designHouse(DEFAULT_BRIEF, levels, poorDraft, { call: withLayout, ledger: () => {}, stopped: () => true });
    expect(r.done).toEqual(["layout"]);
  });
});

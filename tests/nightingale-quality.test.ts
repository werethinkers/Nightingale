// Regression cases from the design review. Run with Vitest.
// Uses the real TypeScript paths with an injected offline caller. No keys or paid requests.
import { it } from "vitest";
import assert from "node:assert/strict";
import { DEFAULT_BRIEF, generateHome, reportFor, type HomeBrief } from "../src/lib/generator";
import { designFacade, designHouse, type Caller } from "../src/lib/design-ai/client";
import { openingGeom, type Plan } from "../src/lib/plan";
import { elevationInput } from "../src/lib/design-ai/input";
import { SCHEMA_VERSION } from "../src/lib/design-ai/contract";

const env = (task: string, result: unknown) => ({
  schema_version: SCHEMA_VERSION, task, status: "success", project_id: "fixture",
  result, conflicts: [], recommendations: []
});
const opts = { ledger: () => {}, project: "fixture" };
const south: HomeBrief = { ...DEFAULT_BRIEF, facing: "s", city: "Indore", attachedMaster: false };

it("persists a safe custom screen and resolves its palette reference through designFacade", async () => {
  const source = generateHome(south).plans;
  // Use a solid wall fixture so the test element covers no glass or entrance.
  const floor: Plan = { ...source[0], level: 0, facing: "w", openings: [],
    rooms: [{ ...source[0].rooms.find(r => r.kind === "living")!, x: 0, y: 0, w: source[0].width, h: source[0].height }],
    furniture: [], lights: [], footprint: { x: 0, y: 0, w: source[0].width, h: source[0].height } };
  const call: Caller = async () => ({ ok: true, json: env("elevation", {
    style: "Modern box", palette: [{ id: "E1", role: "exterior_primary", hex: "#EEE6D8", cat: "paint" }],
    surfaces: [{ s: "main_wall", c: "E1" }], frames: [], lighting: [], language: "Test fins",
    elements: [{ t: "screen", kind: "fin", x0: 0.23, x1: 0.46, from: 0, to: 0, framed: true, spacing: 0.17, colour: "E1" }]
  }) });
  const r = await designFacade([floor], { ...opts, call });
  const c = JSON.parse(JSON.stringify(r.levels?.[0]?.facadeDesign ?? {})).concept;
  assert.equal(c?.language, "Test fins");
  assert.equal(c.elements[0].kind, "fin");
  assert.equal(c.elements[0].x0, 0.23);
  assert.equal(c.elements[0].colour.toUpperCase(), "#EEE6D8");
});

it("never substitutes a one-room answer for a complete two-bedroom draft", async () => {
  const brief: HomeBrief = {...DEFAULT_BRIEF, floors: 1, plotW: 10668, plotD: 15240, city: "Indore", vastu: false};
  const g = generateHome(brief);
  const bad = { concept: "Single room test", grid: { cols: [5200, 5468], rows: [7500, 7740] },
    floors: [{ floor: 0, rooms: [{ name: "Living", kind: "living", c0: 0, c1: 2, r0: 0, r1: 2 }] }], links: [] };
  let layouts = 0;
  const call: Caller = async body => {
    if (body.task === "layout") { layouts++; return {ok: true, json: env("layout", bad)}; }
    return {ok: false, error: "offline fixture"};
  };
  const run = await designHouse(brief, g.plans, g.report, { ...opts, call });
  assert.ok(layouts > 0, "Exercise the opt-in AI path if its interface changes");
  const rooms = run.levels.flatMap(p => p.rooms);
  assert.equal(rooms.filter(r => r.kind === "bedroom").length, 2);
  assert.ok(rooms.some(r => r.kind === "kitchen"));
});

it("uses one fit decision for the original design and recheck", () => {
  for (const facing of ["n","e","s","w"] as const) {
    const brief = { ...DEFAULT_BRIEF, facing };
    const g = generateHome(brief);
    assert.equal(g.report.ok, reportFor(g.plans, brief).ok, facing);
  }
});

it("does not put a window over a door or double-book a shared wall", () => {
  for (const p of generateHome(south).plans) {
    const holes = p.openings.map(o => ({ o, g: openingGeom(p, o)! }));
    for (let i=0;i<holes.length;i++) for (const b of holes.slice(i+1)) {
      const a = holes[i], h = a.g.horiz;
      if (h !== b.g.horiz || (h ? a.g.y1 !== b.g.y1 : a.g.x1 !== b.g.x1)) continue;
      const overlap = h ? Math.min(a.g.x2,b.g.x2)-Math.max(a.g.x1,b.g.x1)
                        : Math.min(a.g.y2,b.g.y2)-Math.max(a.g.y1,b.g.y1);
      const vertical = Math.min(a.o.sill+a.o.height,b.o.sill+b.o.height)-Math.max(a.o.sill,b.o.sill);
      assert.ok(overlap <= 0 || vertical <= 0, [p.level, a.g.room.name, a.o.kind, b.o.kind, overlap+"mm"].join(" "));
    }
  }
});

it("exposes a horizontal move of a road window to the facade designer", () => {
  const p = generateHome(south).plans[0];
  const r = {...p.rooms.find(x => x.kind === "living")!, x: 0, y: 0, w: p.width, h: p.height};
  const input = (offset: number) => elevationInput([{ ...p, rooms: [r], furniture: [], lights: [],
    openings: [{id:"fixedId",roomId:r.id,side:"s",kind:"window",offset,width:1200,height:1400,sill:800}]
  }],{facing:"s"});
  assert.notDeepEqual(input(500), input(3800));
});

// Regression cases from the design review. Run with Vitest.
import { it } from "vitest"
import assert from "node:assert/strict"
import type { Plan, Room } from "../src/lib/plan"
import { furnishRoom } from "../src/lib/furnish"
import { validate } from "../src/lib/design-ai/validate"
import { canStand } from "../src/lib/walk"
import { applyInterior, applyRepair } from "../src/lib/design-ai/apply"
import { designable, interiorInput } from "../src/lib/design-ai/input"
import type { InteriorResult } from "../src/lib/design-ai/contract"

function home(): Plan {
  const a: Room = { id: "A", name: "Family lounge", kind: "living",
    x: 0, y: 0, w: 4800, h: 4200, wallColor: "cream", floor: "oak" }
  const b: Room = { ...a, id: "B", name: "Study", kind: "study",
    x: 4800, wallColor: "palette:ai-existing" }
  return {
    version: 2, name: "Two rooms", city: "Indore", level: 1, revision: "r1",
    width: 9600, height: 4200, wallHeight: 3000, rooms: [a, b],
    openings: [{id: "D1", roomId: "A", side: "e", kind: "door", offset: 450,
      width: 1000, height: 2100, sill: 0, swing: "out", hinge: "start"}],
    furniture: [{id: "kept", roomId: "A", kind: "sofa", locked: true, rot: 0,
      x: 1300, y: 2400, w: 2100, h: 900},
      {id: "desk-B", roomId: "B", kind: "desk", rot: 0,
      x: 7300, y: 2300, w: 1400, h: 600, params: { aiId: "F01" }}],
    lights: [], palette: {"ai-existing": {label: "Study paint", kind: "wall", materialId: "cream"}}
  }
}
const lightsOnly: InteriorResult = {
  palette: [], surfaces: [], objects: [],
  lights: [{room: "A", kind: "downlight", n: 2, k: 3000, lm: 600}]
}
it("changes lights without deleting the locked sofa", () => {
  const p = home(), before = structuredClone(p)
  const out = applyInterior(p, lightsOnly).plan
  assert.deepEqual(p, before)
  assert.equal(out.lights.length, 2)
  assert.deepEqual(out.furniture, before.furniture)
})
it("retains a different room's AI palette entry on a lighting edit", () => {
  const p = home(), out = applyInterior(p, lightsOnly).plan
  assert.deepEqual(out.palette["ai-existing"], p.palette["ai-existing"])
})
it("preserves the locked sofa when requesting a new coffee table", () => {
  const p = home()
  const out = applyInterior(p, {palette: [], surfaces: [], lights: [],
    objects: [{ id: "F02", room: "A", kind: "coffee-table",
      place: "centre_of_room", w: 900, d: 500 }]}).plan
  assert.deepEqual(out.furniture.find(f => f.id === "kept"), p.furniture[0])
})
it("repair in A cannot erase a desk with the same local AI ID in B", () => {
  const p = home()
  const out = applyRepair(p, [{id: "F01", room: "A", kind: "coffee-table",
    place: "centre_of_room", w: 900, d: 500}], []).plan
  assert.deepEqual(out.furniture.find(f => f.id === "desk-B"), p.furniture[1])
})
it("excludes unbuilt site strips from interior design", () => {
  assert.equal(designable({...home().rooms[0], site: true}), false)
})
it("excludes voids from interior design", () => {
  assert.equal(designable({...home().rooms[1], voidSpace: true}), false)
})
it("sends only the selected room to the interior task", () => {
  const packet = interiorInput(home(), {level: 1, roomIds: ["A"]})
  assert.deepEqual(packet.r.map(r => r[0]), ["A"])
})
it("blocks the middle of the solid sofa", () => {
  assert.equal(canStand(home(), 2300, 2850), false)
})
it("blocks an upper-level void even far from its edges", () => {
  const p = home()
  p.rooms[1].voidSpace = true
  assert.equal(canStand(p, 6000, 1900), false)
})
it("keeps flush rugs walkable", () => {
  const p = home()
  p.furniture.push({id:"rug-1",roomId:"A",kind:"rug",x:2200,y:800,w:1600,h:1200,rot:0})
  assert.equal(canStand(p,3000,1400), true)
})
it("distinguishes an open portal from a shut door", () => {
  const p = home()
  assert.equal(canStand(p, 4800, 950), true)
  assert.equal(canStand(p, 4800, 950, new Set(["D1"])), false)
})
it("documents the wall crossing in a direct two-room camera interpolation", () => {
  const p = home()
  // Recreate only the 20%/80% waypoint rule. This is a negative control.
  // Test the new production route separately with a swept path validator.
  const [a,b] = p.rooms.map(r => ({x:r.x + .2*r.w, y:r.y + .8*r.h}))
  const f = (4800 - a.x)/(b.x - a.x)
  assert.equal(canStand(p,a.x,a.y),true)
  assert.equal(canStand(p,b.x,b.y),true)
  assert.equal(canStand(p,4800,a.y + (b.y-a.y)*f),false)
})

it("provides six seats in a spacious lounge when six are requested", () => {
  const p = home()
  p.rooms = [{ ...p.rooms[0], w: 8400, h: 6800 }]
  p.width = 8400
  p.height = 6800
  p.openings = [{...p.openings[0], swing: "in", entrance: true}]
  p.furniture = []
  p.level = 0
  furnishRoom(p, p.rooms[0], { loungeSeats: 6 })
  const seats = p.furniture.reduce((sum,f) => sum + (f.kind === "sofa" ? Number(f.params?.seats ?? 3) :
    ["armchair","lounge-chair"].includes(f.kind) ? 1 : 0), 0)
  assert.ok(seats >= 6, `Found ${seats} usable sofa or chair seats for six requested`)
})
it("the sample interior response passes the shared vocabulary validator", () => {
  const mock = {
    "schema_version": "ng-design/1.0",
    "task": "interior",
    "status": "success",
    "result": {
      "palette": [
        {
          "id": "C01",
          "role": "accent",
          "name": "Muted olive",
          "hex": "#777955",
          "cat": "paint",
          "finish": "matt"
        }
      ],
      "surfaces": [
        {
          "s": "A.n",
          "c": "C01"
        }
      ],
      "objects": [
        {
          "id": "F02",
          "room": "A",
          "kind": "coffee-table",
          "place": "centre_of_room",
          "w": 900,
          "d": 500,
          "min_w": 700,
          "why": "Serve the existing sofa"
        }
      ],
      "lights": [
        {
          "room": "A",
          "kind": "downlight",
          "n": 2,
          "k": 3000,
          "lm": 700,
          "why": "Layered ambient light"
        }
      ],
      "products": []
    }
  }
  const checked = validate<InteriorResult>("interior", mock, {roomIds:new Set(["A"]), openingIds:new Set(["D1"])})
  assert.equal(checked.ok,true,checked.errors.join(", "))
})

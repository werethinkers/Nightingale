import { describe, it, expect } from "vitest";
import { T02 } from "./test02";
import { toBrief, syncFloorPlan } from "../src/lib/requirements";
import { generateHome } from "../src/lib/generator";
import { canStand, nearestDoor, doorCentre } from "../src/lib/walk";
import { doorClearRects, doorSwingRect, isMounted, overlapRect, type Plan } from "../src/lib/plan";

const home = generateHome(toBrief(syncFloorPlan({ ...T02, plotW: 40 * 304.8, plotD: 60 * 304.8 })));

/** Walk in 20 mm steps straight through a door, from 800 mm on one side to 800 mm on the other. */
function through(plan: Plan, o: Plan["openings"][number], shut: Set<string>) {
  const c = doorCentre(plan, o), n = o.side === "n" || o.side === "s" ? { x: 0, y: 1 } : { x: 1, y: 0 };
  for (let t = -800; t <= 800; t += 20) if (!canStand(plan, c.x + n.x * t, c.y + n.y * t, shut)) return false;
  return true;
}

describe("walk view", () => {
  it("lets you walk through every open door on every floor", () => {
    for (const p of home.plans)
      for (const o of p.openings.filter((x) => x.kind === "door")) expect(through(p, o, new Set()), `${p.level} ${o.id}`).toBe(true);
  });

  it("a shut door stops you", () => {
    const p = home.plans[0], o = p.openings.find((x) => x.kind === "door")!;
    expect(through(p, o, new Set([o.id]))).toBe(false);
  });

  it("you can step outside the house on the ground floor, not off an upper floor", () => {
    const g = home.plans[0], up = home.plans[1];
    const fp = (p: Plan) => p.footprint ?? { x: 0, y: 0, w: p.width, h: p.height };
    expect(canStand(g, fp(g).x + fp(g).w / 2, fp(g).y + fp(g).h + 2000)).toBe(true);
    expect(canStand(up, fp(up).x + fp(up).w / 2, fp(up).y + fp(up).h + 2000)).toBe(false);
  });

  it("F reaches the nearest door", () => {
    const p = home.plans[0], o = p.openings.find((x) => x.kind === "door")!, c = doorCentre(p, o);
    expect(nearestDoor(p, c.x + 300, c.y, 1800)?.id).toBe(o.id);
    expect(nearestDoor(p, c.x + 1e6, c.y, 1800)).toBeNull();
  });

  it("keeps furniture out of both sides of every door", () => {
    for (const p of home.plans)
      for (const f of p.furniture.filter((x) => x.kind !== "rug" && !isMounted(x.kind)))
        for (const o of p.openings) for (const r of doorClearRects(p, o)) expect(overlapRect(r, f), `${f.kind} by ${o.id}`).toBeNull();
  });

  it("keeps a door leaf from swinging into anything hung on the wall", () => {
    for (const p of home.plans)
      for (const f of p.furniture.filter((x) => isMounted(x.kind)))
        for (const o of p.openings) { const s = doorSwingRect(p, o); if (s) expect(overlapRect(s, f), `${f.kind} by ${o.id}`).toBeNull(); }
  });
});

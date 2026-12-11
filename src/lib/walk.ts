// Walking through a floor in first person: where you can stand, and the doors you can reach.
import { footprintOf, type Plan } from "./plan";

/** Inside some room and at least 150 mm from its walls, unless crossing through an open doorway.
 *  On the ground floor you can also step outside and walk round the house. */
export function canStand(plan: Plan, x: number, y: number, shut: ReadonlySet<string> = new Set()) {
  const m = 150;
  const inDoorway = plan.openings.some((o) => (o.kind === "opening" || (o.kind === "door" && !shut.has(o.id)))
    && Math.hypot(x - doorCentre(plan, o).x, y - doorCentre(plan, o).y) < Math.max(o.width / 2, 450));
  // on a shared wall (a doorway's centre line) you are in both rooms
  const e = 2;
  const inside = plan.rooms.filter((r) => x > r.x - e && x < r.x + r.w + e && y > r.y - e && y < r.y + r.h + e);
  if (!inside.length) {
    if ((plan.level ?? 0) !== 0 || !plan.rooms.length) return false;
    const fp = footprintOf(plan), out = 6000;
    if (x < fp.x - out || x > fp.x + fp.w + out || y < fp.y - out || y > fp.y + fp.h + out) return false;
    const clear = plan.rooms.every((r) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) >= 250);
    return clear || inDoorway;
  }
  return inside.some((r) => x > r.x + m && x < r.x + r.w - m && y > r.y + m && y < r.y + r.h - m) || inDoorway;
}

/** The door (with a leaf) nearest to a point, within reach. */
export function nearestDoor(plan: Plan, x: number, y: number, reach: number) {
  let best: Plan["openings"][number] | null = null, bd = reach;
  for (const o of plan.openings) {
    if (o.kind !== "door") continue;
    const c = doorCentre(plan, o), d = Math.hypot(x - c.x, y - c.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
export function doorCentre(plan: Plan, o: Plan["openings"][number]) {
  const r = plan.rooms.find((q) => q.id === o.roomId);
  if (!r) return { x: -1e9, y: -1e9 };
  if (o.side === "n") return { x: r.x + o.offset + o.width / 2, y: r.y };
  if (o.side === "s") return { x: r.x + o.offset + o.width / 2, y: r.y + r.h };
  if (o.side === "w") return { x: r.x, y: r.y + o.offset + o.width / 2 };
  return { x: r.x + r.w, y: r.y + o.offset + o.width / 2 };
}


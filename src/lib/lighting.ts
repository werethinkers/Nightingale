// Lighting simulation (blueprint Phase 7): illuminance on a 25 cm grid at work-plane height,
// point-source inverse-square with cosine law, plus a simple inter-reflection allowance.
// Targets follow SP 72 / NBC lighting guidance for Indian homes (indicative).
import { type Plan, type Room, type Light, isOutdoor } from "./plan";

export const GRID = 250;          // mm
export const WORK_PLANE = 750;    // mm above floor
export const LUX_TARGET: Partial<Record<Room["kind"], number>> = {
  living: 150, bedroom: 100, kitchen: 300, dining: 200, study: 400, office: 400, toilet: 150, wash: 150,
  utility: 200, puja: 150, passage: 100, stair: 100, store: 50,
};

/** Luminous intensity (cd) of a light towards angle θ from its axis (rad). */
function intensity(l: Light, theta: number) {
  const half = (l.beam * Math.PI) / 360;
  if (l.kind === "wall-light" || l.kind === "floor-lamp" || l.kind === "table-lamp") {
    // roughly diffuse in all directions
    return l.lumens / (4 * Math.PI);
  }
  if (theta > half) return 0;
  const solid = 2 * Math.PI * (1 - Math.cos(half));
  return l.lumens / solid;
}

export function luxAt(plan: Plan, x: number, y: number, room?: Room) {
  let e = 0;
  for (const l of plan.lights) {
    if (room && l.roomId && l.roomId !== room.id) continue; // walls block other rooms' light
    const h = Math.max(100, l.mountH - WORK_PLANE);
    const d2 = (x - l.x) ** 2 + (y - l.y) ** 2 + h * h;
    const cos = h / Math.sqrt(d2);
    const I = intensity(l, Math.acos(cos));
    e += (I * cos) / (d2 / 1e6);
  }
  return e * 1.25; // inter-reflection allowance for light walls and ceiling
}

export type RoomLux = { roomId: string; name: string; avg: number; min: number; uniformity: number; target: number; ok: boolean; cells: { x: number; y: number; lux: number }[] };

export function luxGrid(plan: Plan): RoomLux[] {
  return plan.rooms.filter((r) => !isOutdoor(r)).map((r) => {
    const cells: RoomLux["cells"] = [];
    for (let y = r.y + GRID / 2; y < r.y + r.h; y += GRID)
      for (let x = r.x + GRID / 2; x < r.x + r.w; x += GRID) cells.push({ x, y, lux: luxAt(plan, x, y, r) });
    const vals = cells.map((c) => c.lux);
    const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    const min = vals.length ? Math.min(...vals) : 0;
    const target = LUX_TARGET[r.kind] ?? 100;
    return { roomId: r.id, name: r.name, avg: Math.round(avg), min: Math.round(min), uniformity: avg ? min / avg : 0, target, ok: avg >= target * 0.9, cells };
  });
}

/** Heatmap colour for a lux value relative to the target: blue (dark) → green (on target) → yellow/red (glare). */
export function luxColor(lux: number, target: number) {
  const r = lux / target;
  if (r < 0.5) return "hsl(220 80% 45%)";
  if (r < 0.9) return "hsl(190 80% 45%)";
  if (r < 1.6) return "hsl(140 65% 45%)";
  if (r < 2.5) return "hsl(48 95% 55%)";
  return "hsl(12 90% 55%)";
}

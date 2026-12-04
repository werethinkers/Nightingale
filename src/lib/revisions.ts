// Revisions A/B/C and what changed between two of them.
import { type Plan } from "./plan";
import { costPlan } from "./cost";
import { FURNITURE_CATALOG } from "./furniture";
import { formatFtIn } from "./units";

export const nextRev = (r: string) => {
  // A → B … Z → AA
  const s = r.toUpperCase().replace(/[^A-Z]/g, "") || "A";
  const chars = s.split("");
  let i = chars.length - 1;
  while (i >= 0) { if (chars[i] !== "Z") { chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1); return chars.join(""); } chars[i] = "A"; i--; }
  return "A" + chars.join("");
};

export type Diff = { kind: "added" | "removed" | "changed"; what: string }[];
export function diffPlans(a: Plan, b: Plan): { items: Diff; costA: number; costB: number } {
  const items: Diff = [];
  for (const r of b.rooms) {
    const o = a.rooms.find((x) => x.id === r.id);
    if (!o) { items.push({ kind: "added", what: `Room ${r.name} (${formatFtIn(r.w)} × ${formatFtIn(r.h)})` }); continue; }
    if (Math.round(o.w) !== Math.round(r.w) || Math.round(o.h) !== Math.round(r.h)) items.push({ kind: "changed", what: `${r.name}: ${formatFtIn(o.w)} × ${formatFtIn(o.h)} → ${formatFtIn(r.w)} × ${formatFtIn(r.h)}` });
    if (o.name !== r.name) items.push({ kind: "changed", what: `Renamed ${o.name} → ${r.name}` });
    if (o.wallColor !== r.wallColor) items.push({ kind: "changed", what: `${r.name} walls: ${o.wallColor} → ${r.wallColor}` });
    if (o.floor !== r.floor) items.push({ kind: "changed", what: `${r.name} floor: ${o.floor} → ${r.floor}` });
  }
  for (const o of a.rooms) if (!b.rooms.some((x) => x.id === o.id)) items.push({ kind: "removed", what: `Room ${o.name}` });
  const nm = (k: keyof typeof FURNITURE_CATALOG) => FURNITURE_CATALOG[k]?.name ?? k;
  for (const f of b.furniture) {
    const o = a.furniture.find((x) => x.id === f.id);
    if (!o) { items.push({ kind: "added", what: nm(f.kind) }); continue; }
    if (o.x !== f.x || o.y !== f.y || o.rot !== f.rot) items.push({ kind: "changed", what: `${nm(f.kind)} moved` });
    const keys = new Set([...Object.keys(o.params ?? {}), ...Object.keys(f.params ?? {})]);
    for (const k of keys) if (String(o.params?.[k]) !== String(f.params?.[k])) items.push({ kind: "changed", what: `${nm(f.kind)} ${k}: ${o.params?.[k] ?? "—"} → ${f.params?.[k] ?? "—"}` });
  }
  for (const o of a.furniture) if (!b.furniture.some((x) => x.id === o.id)) items.push({ kind: "removed", what: nm(o.kind) });
  if (a.openings.length !== b.openings.length) items.push({ kind: "changed", what: `Doors/windows ${a.openings.length} → ${b.openings.length}` });
  if (a.lights.length !== b.lights.length) items.push({ kind: "changed", what: `Lights ${a.lights.length} → ${b.lights.length}` });
  return { items, costA: costPlan(a).total, costB: costPlan(b).total };
}

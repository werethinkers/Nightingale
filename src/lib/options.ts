// Options flow: pick a room → a category (furniture, paint, tiles, AC, fan, lights, geyser…) →
// a real product. Every category knows which rooms need it and how many/how much from the
// plan's own sizes, so the estimate is quantity × listed price, room by room.
import type { Plan, Room } from "./plan";
import { isOutdoor, isWet, roomAreaSqm, roomAreaSqft } from "./plan";
import { FURNITURE_CATALOG, type FurnitureKind } from "./furniture";
import { PRODUCTS, fansFor, type Product, type ProductCategory } from "./products";

export type Group = "Furniture" | "Surfaces" | "Cooling & air" | "Lighting & electrical" | "Bath & kitchen" | "Soft furnishing";

export type OptionCategory = {
  id: ProductCategory;
  label: string;
  group: Group;
  /** which rooms need it */
  applies: (r: Room) => boolean;
  /** how many (or how much) this room needs, with the reasoning */
  qty: (r: Room, plan: Plan) => { qty: number; unit: string; why: string };
  /** narrow products to the ones that suit this room (e.g. AC tonnage) */
  suits?: (p: Product, r: Room) => boolean;
};

const living = (r: Room) => ["living", "dining", "bedroom", "study", "office"].includes(r.kind);
const sleeping = (r: Room) => r.kind === "bedroom";
const one = (unit = "pc", why = "one per room") => () => ({ qty: 1, unit, why });

/** Wall area to paint: perimeter × wall height, less doors and windows (m²). */
export function wallAreaSqm(r: Room, plan: Plan) {
  const H = (plan.wallHeight ?? 2700) / 1000;
  const gross = (2 * (r.w + r.h)) / 1000 * H;
  const holes = plan.openings.filter((o) => o.roomId === r.id).reduce((s, o) => s + (o.width / 1000) * (o.height / 1000), 0);
  return Math.max(0, gross - holes);
}

/** AC size (rule of thumb for Indian rooms): up to 120 sq ft → 1 ton, up to 250 → 1.5 ton,
 *  bigger rooms → several 1.5 ton units (one per ~220 sq ft). */
export function acTons(r: Room) { return roomAreaSqft(r) <= 120 ? 1 : 1.5; }
export function acCount(r: Room) { const a = roomAreaSqft(r); return a <= 250 ? 1 : Math.ceil(a / 220); }
export function lightsNeeded(r: Room, plan: Plan) {
  const placed = plan.lights.filter((l) => l.roomId === r.id).length;
  return placed || Math.max(1, Math.round(roomAreaSqm(r) / 3.2));
}

const FURN: { kind: FurnitureKind; applies: (r: Room) => boolean }[] = [
  { kind: "sofa", applies: (r) => r.kind === "living" },
  { kind: "coffee-table", applies: (r) => r.kind === "living" },
  { kind: "dining-table", applies: (r) => r.kind === "dining" || r.kind === "living" },
  { kind: "bed", applies: sleeping },
  { kind: "wardrobe", applies: sleeping },
  { kind: "desk", applies: (r) => ["bedroom", "study", "office"].includes(r.kind) },
];

export const OPTION_CATEGORIES: OptionCategory[] = [
  ...FURN.map(({ kind, applies }): OptionCategory => ({
    id: kind, label: FURNITURE_CATALOG[kind].name.replace(/ \(.*\)/, ""), group: "Furniture", applies,
    qty: (r, plan) => { const n = plan.furniture.filter((f) => f.roomId === r.id && f.kind === kind).length; return { qty: Math.max(1, n), unit: "pc", why: n ? `${n} in the plan` : "one for this room" }; },
  })),
  { id: "mattress", label: "Mattress", group: "Furniture", applies: sleeping,
    qty: (r, plan) => { const n = plan.furniture.filter((f) => f.roomId === r.id && (f.kind === "bed" || f.kind === "single-bed")).length || 1; return { qty: n, unit: "pc", why: `one per bed` }; } },
  { id: "paint", label: "Wall paint", group: "Surfaces", applies: (r) => !isOutdoor(r),
    qty: (r, plan) => { const a = wallAreaSqm(r, plan); return { qty: Math.ceil((a * 2) / 10), unit: "L", why: `${a.toFixed(1)} m² of wall, 2 coats at 10 m² per litre` }; } },
  { id: "tile", label: "Floor tiles", group: "Surfaces", applies: (r) => r.kind !== "garden",
    qty: (r) => { const a = roomAreaSqft(r); return { qty: Math.ceil(a * 1.1), unit: "sq ft", why: `${a.toFixed(0)} sq ft + 10% for cutting and breakage` }; } },
  { id: "ac", label: "Air conditioner", group: "Cooling & air", applies: living,
    qty: (r) => ({ qty: acCount(r), unit: "pc", why: `${roomAreaSqft(r).toFixed(0)} sq ft → ${acCount(r) > 1 ? `${acCount(r)} × ` : ""}${acTons(r)} ton` }),
    suits: (p, r) => p.tons === acTons(r) },
  { id: "fan", label: "Ceiling fan", group: "Cooling & air", applies: (r) => !isOutdoor(r) && !isWet(r) && !["store", "puja", "passage", "stair"].includes(r.kind),
    qty: (r) => { const n = Math.max(1, fansFor(roomAreaSqm(r))); return { qty: n, unit: "pc", why: `one 1200 mm fan per ~150 sq ft (${roomAreaSqft(r).toFixed(0)} sq ft)` }; } },
  { id: "exhaust", label: "Exhaust fan", group: "Cooling & air", applies: (r) => isWet(r) || r.kind === "kitchen", qty: one("pc", "one per bathroom or kitchen") },
  { id: "light", label: "Ceiling lights", group: "Lighting & electrical", applies: (r) => r.kind !== "garden",
    qty: (r, plan) => { const placed = plan.lights.filter((l) => l.roomId === r.id).length; const n = lightsNeeded(r, plan); return { qty: n, unit: "pc", why: placed ? `${placed} placed on the plan` : `about one per 3.2 m² (${roomAreaSqm(r).toFixed(1)} m²)` }; } },
  { id: "switch", label: "Switches", group: "Lighting & electrical", applies: (r) => r.kind !== "garden",
    qty: (r, plan) => { const n = lightsNeeded(r, plan) + (isWet(r) ? 2 : Math.max(1, fansFor(roomAreaSqm(r))) + 3); return { qty: n, unit: "pc", why: "one per light and fan, plus sockets and spares" }; } },
  { id: "geyser", label: "Water heater", group: "Bath & kitchen", applies: (r) => r.kind === "toilet", qty: one("pc", "one 15 L heater per bathroom") },
  { id: "chimney", label: "Kitchen chimney", group: "Bath & kitchen", applies: (r) => r.kind === "kitchen", qty: one("pc", "one 60 cm chimney over the hob") },
  { id: "curtain", label: "Curtains", group: "Soft furnishing", applies: (r) => living(r),
    qty: (r, plan) => { const n = plan.openings.filter((o) => o.roomId === r.id && o.kind === "window").length; return { qty: Math.max(1, n), unit: "pair", why: n ? `one pair per window (${n})` : "no window drawn yet; assumes one" }; } },
];

export const categoryById = (id: string) => OPTION_CATEGORIES.find((c) => c.id === id);
export const categoriesFor = (r: Room) => OPTION_CATEGORIES.filter((c) => c.applies(r));
export function optionsFor(cat: OptionCategory, r: Room): Product[] {
  return PRODUCTS.filter((p) => p.category === cat.id && (!cat.suits || cat.suits(p, r))).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

export type Pick = { roomId: string; category: ProductCategory; productId: string; qty?: number };
export type EstimateLine = { room: Room; cat: OptionCategory; product: Product; qty: number; unit: string; why: string; total: number };

/** Quantity × listed price for every pick (qty from the plan unless overridden). */
export function estimate(plan: Plan): { lines: EstimateLine[]; byRoom: { room: Room; total: number; lines: EstimateLine[] }[]; total: number; unpriced: number } {
  const lines: EstimateLine[] = [];
  let unpriced = 0;
  for (const pk of plan.picks ?? []) {
    const room = plan.rooms.find((r) => r.id === pk.roomId), cat = categoryById(pk.category), product = PRODUCTS.find((p) => p.id === pk.productId);
    if (!room || !cat || !product) continue;
    const q = cat.qty(room, plan);
    const qty = pk.qty ?? q.qty;
    if (product.price == null) unpriced++;
    lines.push({ room, cat, product, qty, unit: q.unit, why: q.why, total: (product.price ?? 0) * qty });
  }
  const byRoom = plan.rooms.map((room) => { const ls = lines.filter((l) => l.room.id === room.id); return { room, lines: ls, total: ls.reduce((s, l) => s + l.total, 0) }; }).filter((x) => x.lines.length);
  return { lines, byRoom, total: lines.reduce((s, l) => s + l.total, 0), unpriced };
}

/** The cheapest priced option for every category every room needs: a quick full-home budget. */
export function budgetEstimate(plan: Plan) {
  let total = 0; const missing: string[] = [];
  for (const r of plan.rooms) for (const c of categoriesFor(r)) {
    const p = optionsFor(c, r).find((x) => x.price != null);
    if (!p) { missing.push(`${c.label} · ${r.name}`); continue; }
    total += p.price! * c.qty(r, plan).qty;
  }
  return { total, missing };
}

// Live costing engine (blueprint Phase 7, P0). Pure TypeScript so the client, the share page
// and any server route compute the same numbers.
//   room surfaces: quantity × library rate (split into material and labour), city-adjusted
//   furniture: every BOM line × unit price, labour = template hours × city trade rate
//   then GST (18 %) and the firm margin (shown to the firm, folded into client prices).
import { MATERIAL_BY_ID, RATE_CARDS, GST_RATE, RATES_UPDATED, rateCard, rugById, type Trade } from "./library";
import { buildComponents, FURNITURE_CATALOG } from "./furniture";
import { type Plan, type Room, roomAreaSqm, isOutdoor, wallMat, floorMat, resolveMaterial, openingGeom, isUnbuilt} from "./plan";

export type CostLine = {
  id: string; scope: "room" | "furniture" | "lighting" | "openings";
  roomId?: string; refId?: string; room: string; item: string;
  qty: number; unit: string; material: number; labour: number; gst: number; total: number;
  rateNote: string;
};
export type CostSummary = {
  lines: CostLine[]; material: number; labour: number; gst: number; total: number;
  margin: number; marginRate: number; clientTotal: number; city: string; updated: string; source: string;
  quantities: { paintLitres: number; floorSqm: number; skirtingM: number; wallSqm: number };
};

/** Share of an installed rate that is labour, by category. */
const LABOUR_SHARE: Record<string, number> = { paint: 0.45, floor: 0.25, stone: 0.3, ceiling: 0.4, india: 0.35, wood: 0.3, fabric: 0.2, metal: 0.25 };
const TRADE_FOR: Record<string, Trade> = { paint: "painting", floor: "flooring", stone: "flooring", ceiling: "civil", india: "civil", wood: "carpentry", fabric: "upholstery", metal: "carpentry" };
const BASE_LABOUR: Record<Trade, number> = { painting: 110, flooring: 140, carpentry: 180, upholstery: 170, polish: 150, electrical: 160, civil: 120 };

/** Non-library consumables used by furniture BOMs (₹ per unit, indicative). */
const CONSUMABLE: Record<string, { rate: number; per: "m²" | "m³" | "pcs" | "m" }> = {
  foam: { rate: 52000, per: "m³" }, dacron: { rate: 180, per: "m²" }, "spring-steel": { rate: 2600, per: "m²" }, "elastic-webbing": { rate: 45, per: "pcs" },
  pvc: { rate: 28, per: "m" }, felt: { rate: 12, per: "pcs" }, laminate: { rate: 1400, per: "m²" }, generic: { rate: 0, per: "pcs" }, rug: { rate: 0, per: "pcs" },
};
const HARDWARE_UNIT: Record<string, number> = { nailheads: 6, bolts: 85, glides: 35, collars: 650, hinges: 240, handles: 450, runners: 1100, screws: 6 };
const LIGHT_PRICE: Record<string, number> = { ceiling: 1800, downlight: 950, pendant: 4500, "floor-lamp": 6500, "table-lamp": 3200, "wall-light": 2400 };

const r0 = (v: number) => Math.round(v);

export function costPlan(plan: Plan, opts: { marginRate?: number } = {}): CostSummary {
  const card = rateCard(plan.city);
  const lf = (t: Trade) => card.labourPerHour[t] / BASE_LABOUR[t];
  const marginRate = opts.marginRate ?? 0.25;
  const lines: CostLine[] = [];
  const q = { paintLitres: 0, floorSqm: 0, skirtingM: 0, wallSqm: 0 };
  const add = (l: Omit<CostLine, "gst" | "total">) => {
    const gst = (l.material + l.labour) * GST_RATE;
    lines.push({ ...l, material: r0(l.material), labour: r0(l.labour), gst: r0(gst), total: r0(l.material + l.labour + gst) });
  };
  const split = (category: string, installedPerUnit: number, qty: number) => {
    const ls = LABOUR_SHARE[category] ?? 0.3;
    const trade = TRADE_FOR[category] ?? "civil";
    return { material: installedPerUnit * qty * (1 - ls) * card.materialFactor, labour: installedPerUnit * qty * ls * lf(trade) };
  };
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;

  for (const r of plan.rooms) {
    // open ground inside the setbacks is not built: it gets no finishes and no cost
    if (isUnbuilt(r)) continue;
    const area = roomAreaSqm(r);
    const f = floorMat(plan, r);
    if (f.pricePerSqm[1] > 0) {
      const qty = area * (1 + f.wastage);
      q.floorSqm += qty;
      add({ id: `floor-${r.id}`, scope: "room", roomId: r.id, room: r.name, item: `Floor · ${f.name} (+${Math.round(f.wastage * 100)}% wastage)`, qty, unit: "m²", ...split(f.category, mid(f.pricePerSqm), qty), rateNote: `₹${r0(mid(f.pricePerSqm))}/m² installed` });
    }
    if (!isOutdoor(r) && r.kind !== "stair") {
      const wallArea = netWallArea(plan, r);
      const m = wallMat(plan, r);
      q.wallSqm += wallArea;
      q.paintLitres += m.category === "paint" ? (wallArea * 2) / 10 : 0; // 2 coats, 10 m²/L per coat
      add({ id: `wall-${r.id}`, scope: "room", roomId: r.id, room: r.name, item: m.category === "paint" ? `Walls · ${m.name} (putty, primer, 2 coats)` : `Walls · ${m.name}`, qty: wallArea, unit: "m²", ...split(m.category, mid(m.pricePerSqm), wallArea), rateNote: `${wallArea.toFixed(1)} m² net of doors & windows` });
      const doorW = plan.openings.filter((o) => o.roomId === r.id && o.kind !== "window").reduce((s, o) => s + o.width, 0);
      const skirt = Math.max(0, (2 * (r.w + r.h) - doorW) / 1000);
      if (!["toilet", "wash", "utility"].includes(r.kind)) {
        q.skirtingM += skirt;
        add({ id: `skirt-${r.id}`, scope: "room", roomId: r.id, room: r.name, item: `Skirting · ${f.name}`, qty: skirt, unit: "m", ...split("floor", 320, skirt), rateNote: "₹320/m installed" });
      }
      if (r.ceiling) {
        const c = resolveMaterial(plan, r.ceiling);
        if (c) add({ id: `ceil-${r.id}`, scope: "room", roomId: r.id, room: r.name, item: `Ceiling · ${c.name}`, qty: area, unit: "m²", ...split("ceiling", mid(c.pricePerSqm), area), rateNote: `₹${r0(mid(c.pricePerSqm))}/m²` });
      }
    }
  }

  for (const o of plan.openings) {
    const r = plan.rooms.find((x) => x.id === o.roomId);
    if (!r || o.kind === "opening") continue;
    const price = o.kind === "door" ? 14000 + (o.width - 750) * 12 : (o.width * o.height) / 1e6 * 6500;
    add({ id: `op-${o.id}`, scope: "openings", roomId: r.id, room: r.name, item: o.kind === "door" ? `Door ${o.width} mm (frame, shutter, hardware)` : `Window ${o.width} × ${o.height} mm (uPVC, glass)`, qty: 1, unit: "pcs",
      material: price * 0.75 * card.materialFactor, labour: price * 0.25 * lf("carpentry"), rateNote: "indicative" });
  }

  for (const f of plan.furniture) {
    const r = plan.rooms.find((x) => x.id === f.roomId);
    const c = FURNITURE_CATALOG[f.kind];
    if (!c || f.kind === "car" || f.kind === "plant") continue;
    if (f.sku) { add({ id: `f-${f.id}`, scope: "furniture", roomId: r?.id, refId: f.id, room: r?.name ?? "—", item: `${c.name} · ${f.sku.brand} ${f.sku.code}`, qty: 1, unit: "pcs", material: f.sku.price / (1 + GST_RATE), labour: 0, rateNote: `catalogue price, ${f.sku.leadDays} days` }); continue; }
    if (f.kind === "rug") {
      const rug = rugById(f.rug?.patternId);
      const sqft = (f.w * f.h) / 1e6 * 10.7639;
      add({ id: `f-${f.id}`, scope: "furniture", roomId: r?.id, refId: f.id, room: r?.name ?? "—", item: `Rug · ${rug.name} (${rug.style})`, qty: sqft, unit: "sqft", material: mid(rug.pricePerSqft) * sqft * card.materialFactor, labour: 0, rateNote: `₹${mid(rug.pricePerSqft)}/sqft` });
      continue;
    }
    const { material, labour } = furnitureCost(f.kind, f.params ?? {}, plan.city, f.w, f.h);
    add({ id: `f-${f.id}`, scope: "furniture", roomId: r?.id, refId: f.id, room: r?.name ?? "—", item: `${c.name}${c.code ? ` · ${c.code}` : ""}`, qty: 1, unit: "pcs", material, labour, rateNote: "BOM × unit rates + template hours" });
  }

  for (const l of plan.lights) {
    const r = plan.rooms.find((x) => x.id === l.roomId);
    const price = LIGHT_PRICE[l.kind] ?? 1500;
    add({ id: `l-${l.id}`, scope: "lighting", roomId: r?.id, refId: l.id, room: r?.name ?? "—", item: `Light · ${l.kind} ${l.lumens} lm ${l.cct} K`, qty: 1, unit: "pcs", material: price * card.materialFactor, labour: 1.2 * card.labourPerHour.electrical, rateNote: "fixture + 1.2 h electrician" });
  }

  const sum = (k: "material" | "labour" | "gst" | "total") => lines.reduce((s, l) => s + l[k], 0);
  const total = sum("total");
  return { lines, material: sum("material"), labour: sum("labour"), gst: sum("gst"), total, marginRate, margin: r0(total * marginRate), clientTotal: r0(total * (1 + marginRate)),
    city: card.city, updated: card.updated, source: card.source, quantities: { paintLitres: Math.ceil(q.paintLitres), floorSqm: +q.floorSqm.toFixed(2), skirtingM: +q.skirtingM.toFixed(2), wallSqm: +q.wallSqm.toFixed(2) } };
}

/** Wall area of a room net of its doors and windows (and those of neighbours on shared walls). */
export function netWallArea(plan: Plan, r: Room) {
  const gross = (2 * (r.w + r.h) * plan.wallHeight) / 1e6;
  let openings = 0;
  for (const o of plan.openings) {
    const g = openingGeom(plan, o);
    if (!g) continue;
    const onEdge = g.horiz
      ? (Math.abs(g.y1 - r.y) < 1 || Math.abs(g.y1 - (r.y + r.h)) < 1) && g.x1 >= r.x - 1 && g.x2 <= r.x + r.w + 1
      : (Math.abs(g.x1 - r.x) < 1 || Math.abs(g.x1 - (r.x + r.w)) < 1) && g.y1 >= r.y - 1 && g.y2 <= r.y + r.h + 1;
    if (onEdge) openings += (o.width * o.height) / 1e6;
  }
  return Math.max(0, gross - openings);
}

/** Furniture cost from its own parts list. */
export function furnitureCost(kind: Parameters<typeof buildComponents>[0], params: Record<string, number | string>, city?: string, w?: number, d?: number) {
  const card = rateCard(city);
  const comps = buildComponents(kind, params, w, d);
  let material = 0;
  for (const c of comps) {
    const n = c.qty ?? Math.max(1, c.at.length);
    const [sw, sh, sd] = c.size;
    if (c.group === "hardware") {
      const base = Object.entries(HARDWARE_UNIT).find(([k]) => c.id.includes(k))?.[1] ?? 60;
      const metal = MATERIAL_BY_ID.get(c.material);
      material += n * base * (metal && /brass|gold|copper/.test(metal.id) ? 1.6 : 1);
      continue;
    }
    if (c.unit === "m") { material += n * (CONSUMABLE[c.material]?.rate ?? 120); continue; }
    const lib = MATERIAL_BY_ID.get(c.material);
    if (lib) {
      if (lib.category === "fabric") {
        // upholstery: wrap the visible faces of the component, +10 % pattern repeat
        const sqm = (2 * (sw * sd + sw * sh + sd * sh)) / 1e6 * 1.1 * Math.max(1, c.at.length);
        material += sqm * ((lib.pricePerSqm[0] + lib.pricePerSqm[1]) / 2);
      } else if (lib.category === "wood" || lib.category === "stone") {
        // sheet/board goods priced per m² of the largest face; solid sections by volume
        const face = Math.max(sw * sd, sw * sh, sd * sh) / 1e6;
        const vol = (sw * sh * sd) / 1e9;
        const per = (lib.pricePerSqm[0] + lib.pricePerSqm[1]) / 2;
        material += Math.max(face * per * 0.4, vol * per * 25) * Math.max(1, c.at.length) * (1 + lib.wastage);
      } else {
        material += ((sw * sd) / 1e6) * ((lib.pricePerSqm[0] + lib.pricePerSqm[1]) / 2) * Math.max(1, c.at.length);
      }
      continue;
    }
    const cons = CONSUMABLE[c.material];
    if (cons) material += cons.per === "m³" ? ((sw * sh * sd) / 1e9) * cons.rate * Math.max(1, c.at.length) : cons.per === "m²" ? ((sw * sd) / 1e6) * cons.rate : n * cons.rate;
  }
  const hours = FURNITURE_CATALOG[kind].labourHours ?? {};
  const labour = Object.entries(hours).reduce((s, [t, h]) => s + (h ?? 0) * card.labourPerHour[t as Trade], 0);
  return { material: material * card.materialFactor, labour };
}

export const formatINR = (v: number) => "₹" + Math.round(v).toLocaleString("en-IN");
export { RATE_CARDS, RATES_UPDATED };

// The adapter: turns validated design answers into changes the existing engine already understands. Room sizes
// go into the brief and the generator lays the floors out again; furniture goes in through the engine's
// anchors and collision checks; colours become palette entries with the exact hex and the closest finish we
// stock; the facade gets a colour per surface. Ordinary misfits are solved here without another call.
import { FURNITURE_CATALOG, paramDef, defaultParams, FABRICS, WOOD_SPECIES, METAL_FINISHES, type FurnitureKind } from "../furniture";
import { LUX_TARGET } from "../lighting";
import { MATERIALS, MATERIAL_BY_ID, FLOOR_FINISHES, WALL_FINISHES, CEILINGS, type Material } from "../library";
import {
  anchorPos, fitsAt, orientFor, placeFurniture, uid, isOutdoor, roomAreaSqm,
  type Anchor, type Furniture, type Light, type PaletteEntry, type Plan, type Room, type Side,
} from "../plan";
import { productsFor } from "../products";
import { composeFront, readElements } from "../road";
import { facadeOf, type FacadeDesign, type FacadeSurface } from "../facade";
import type { HomeBrief, RoomSize } from "../generator";
import { nearestMaterial } from "./colour";
import { roomOpenings } from "./input";
import type { ElevationResult, InteriorResult, ObjectItem, PaletteItem, PlanningResult, Placement } from "./contract";

// ---------------------------------------------------------------------------
// Palette: exact colour kept, nearest stocked finish matched by CIEDE2000
// ---------------------------------------------------------------------------
const POOL: Record<string, Material[]> = {
  paint: WALL_FINISHES, floor: FLOOR_FINISHES, ceiling: CEILINGS,
  fabric: MATERIALS.filter((m) => m.category === "fabric"), metal: MATERIALS.filter((m) => m.category === "metal"),
  stone: MATERIALS.filter((m) => m.category === "stone"), wood: MATERIALS.filter((m) => m.category === "wood"), india: MATERIALS.filter((m) => m.category === "india"),
};
const entryKind = (role: string): PaletteEntry["kind"] => (/floor/.test(role) ? "floor" : /textile/.test(role) ? "fabric" : /accent|feature/.test(role) ? "accent" : "wall");
const label = (c: PaletteItem) => c.name ? `${c.name} (${c.role.replace(/_/g, " ")})` : c.role.replace(/_/g, " ");

export type Match = { id: string; hex: string; material: string; materialName: string; deltaE: number };
export function paletteEntries(palette: PaletteItem[], surfaceOf: (c: PaletteItem) => "wall" | "floor" | "ceiling" | "other" = () => "other"): { entries: Record<string, PaletteEntry>; matches: Match[] } {
  const entries: Record<string, PaletteEntry> = {}, matches: Match[] = [];
  for (const c of palette) {
    const use = surfaceOf(c);
    const pool = use === "floor" ? FLOOR_FINISHES : use === "ceiling" ? CEILINGS : use === "wall" && c.cat !== "stone" && c.cat !== "wood" ? WALL_FINISHES : POOL[c.cat] ?? MATERIALS;
    const { material, deltaE } = nearestMaterial(c.hex, pool);
    entries[`ai-${c.id}`] = { label: label(c), kind: entryKind(c.role), materialId: material.id, hex: c.hex, role: c.role, finish: c.finish, deltaE };
    matches.push({ id: c.id, hex: c.hex, material: material.id, materialName: material.name, deltaE });
  }
  return { entries, matches };
}

// ---------------------------------------------------------------------------
// Stage 1: room sizes into the brief
// ---------------------------------------------------------------------------
export function planningToBrief(b: HomeBrief, r: PlanningResult, existing: Set<string>): HomeBrief {
  const roomSizes: RoomSize[] = r.rooms.map((x) => ({ name: x.name, floor: x.floor, area: Math.round((x.pref_w * x.pref_d) / 1e5) / 10, minW: Math.min(x.min_w, x.min_d), minD: Math.max(x.min_w, x.min_d) }));
  const key = (a: string, c: string) => [a, c].map((s) => s.toLowerCase()).sort().join("|");
  const have = new Set((b.connections ?? []).map((c) => key(c.a, c.b)));
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const extra = (r.links ?? []).filter((l) => existing.has(norm(l.a)) && existing.has(norm(l.b)) && !have.has(key(l.a, l.b))).map((l) => ({ a: l.a, b: l.b, how: l.how }));
  return { ...b, roomSizes, connections: [...(b.connections ?? []), ...extra] };
}

// ---------------------------------------------------------------------------
// Stage 2: furniture through the engine's own anchors
// ---------------------------------------------------------------------------
const OPP: Record<Side, Side> = { n: "s", s: "n", e: "w", w: "e" };
const CORNERS: Record<Side, Anchor[]> = { n: ["nw", "ne"], s: ["sw", "se"], e: ["ne", "se"], w: ["nw", "sw"] };
const wallOf = (wall?: string): Side | undefined => (wall && /\.[nsew]$/.test(wall) ? (wall.slice(-1) as Side) : undefined);
type Spot = { x: number; y: number; w: number; h: number; rot: Furniture["rot"] };

function nearestSide(room: Room, f: { x: number; y: number; w: number; h: number }): Side {
  const d: [Side, number][] = [["n", f.y - room.y], ["s", room.y + room.h - f.y - f.h], ["w", f.x - room.x], ["e", room.x + room.w - f.x - f.w]];
  return d.sort((a, b) => a[1] - b[1])[0][0];
}
function atAnchor(kind: FurnitureKind, w: number, h: number, room: Room, a: Anchor): Spot {
  const o = orientFor(kind, w, h, a);
  const [x, y] = anchorPos(room, o.w, o.h, a);
  return { x, y, ...o };
}
/** Against wall `side`, its centre at `along` (mm from the room's west or north edge). */
function onWallAt(kind: FurnitureKind, w: number, h: number, room: Room, side: Side, along: number): Spot {
  const s = atAnchor(kind, w, h, room, side);
  if (side === "n" || side === "s") s.x = Math.round(Math.min(Math.max(room.x + along - s.w / 2, room.x), room.x + room.w - s.w));
  else s.y = Math.round(Math.min(Math.max(room.y + along - s.h / 2, room.y), room.y + room.h - s.h));
  return s;
}
/** Tall pieces may not stand in front of a window. */
function blocksWindow(plan: Plan, kind: FurnitureKind, s: Spot, room: Room) {
  if ((FURNITURE_CATALOG[kind]?.height ?? 0) <= 1100) return false;
  return roomOpenings(plan, room).some(({ o, side, offset }) => {
    if (o.kind !== "window") return false;
    const along = side === "n" || side === "s" ? [s.x - room.x, s.x - room.x + s.w] : [s.y - room.y, s.y - room.y + s.h];
    const touches = side === "n" ? s.y - room.y < 50 : side === "s" ? room.y + room.h - s.y - s.h < 50 : side === "w" ? s.x - room.x < 50 : room.x + room.w - s.x - s.w < 50;
    return touches && along[0] < offset + o.width && along[1] > offset;
  });
}

function candidates(plan: Plan, o: ObjectItem, place: Placement, kind: FurnitureKind, w: number, h: number, room: Room, placed: Map<string, Furniture>): Spot[] {
  const side = wallOf(o.wall);
  const ref = o.ref ? placed.get(o.ref) ?? plan.furniture.find((f) => f.id === o.ref || f.params?.aiId === o.ref) : undefined;
  const sides: Side[] = side ? [side] : ["n", "w", "e", "s"];
  switch (place) {
    case "against_wall": case "centred_on_wall": case "headboard_against_wall":
      return sides.flatMap((s) => [atAnchor(kind, w, h, room, s), ...CORNERS[s].map((a) => atAnchor(kind, w, h, room, a))]);
    case "along_wall_segment":
      return sides.flatMap((s) => [...CORNERS[s].map((a) => atAnchor(kind, w, h, room, a)), atAnchor(kind, w, h, room, s)]);
    case "room_corner":
      return (side ? CORNERS[side] : (["nw", "ne", "sw", "se"] as Anchor[])).map((a) => atAnchor(kind, w, h, room, a));
    case "centre_of_room":
      return [atAnchor(kind, w, h, room, "centre")];
    case "opposite_object": case "facing_object": {
      if (!ref) return [];
      const rs = nearestSide(room, ref);
      const centred = Math.abs(ref.x + ref.w / 2 - (room.x + room.w / 2)) < 300 && Math.abs(ref.y + ref.h / 2 - (room.y + room.h / 2)) < 300;
      if (centred) return (["n", "s", "w", "e"] as Side[]).map((s) => atAnchor(kind, w, h, room, s));
      const along = rs === "n" || rs === "s" ? ref.x + ref.w / 2 - room.x : ref.y + ref.h / 2 - room.y;
      return [onWallAt(kind, w, h, room, OPP[rs], along), atAnchor(kind, w, h, room, OPP[rs])];
    }
    case "beside_object": case "parallel_to_object": {
      if (!ref) return [];
      const rs = nearestSide(room, ref);
      const base = atAnchor(kind, w, h, room, rs);
      const gap = 30;
      return rs === "n" || rs === "s"
        ? [{ ...base, x: ref.x - base.w - gap }, { ...base, x: ref.x + ref.w + gap }]
        : [{ ...base, y: ref.y - base.h - gap }, { ...base, y: ref.y + ref.h + gap }];
    }
    case "under_object": {
      if (!ref) return [atAnchor(kind, w, h, room, "centre")];
      return [{ x: Math.round(ref.x + ref.w / 2 - w / 2), y: Math.round(ref.y + ref.h / 2 - h / 2), w, h, rot: 0 }];
    }
    case "below_window": case "near_window": case "adjacent_to_opening": case "near_entrance": {
      const ops = roomOpenings(plan, room).filter(({ o: op }) =>
        o.ref ? op.id === o.ref : place === "near_entrance" ? op.kind === "door" : op.kind === "window");
      return ops.flatMap(({ o: op, side: s, offset }) => {
        const mid = offset + op.width / 2;
        const len = s === "n" || s === "s" ? room.w : room.h;
        const size = (sp: Spot) => (s === "n" || s === "s" ? sp.w : sp.h);
        const probe = atAnchor(kind, w, h, room, s);
        const beside = [offset - size(probe) / 2 - 150, offset + op.width + size(probe) / 2 + 150].filter((v) => v > 0 && v < len);
        return place === "below_window" ? [onWallAt(kind, w, h, room, s, mid)] : beside.map((v) => onWallAt(kind, w, h, room, s, v));
      });
    }
  }
  return [];
}

/** Sizes to try, from the preferred width down to the smallest acceptable one (the engine's own fallback). */
function widths(o: ObjectItem, kind: FurnitureKind): number[] {
  const def = paramDef(kind, "width");
  const lo = Math.max(def && def.type === "number" ? def.min : 200, o.min_w ?? Math.round(o.w * 0.85));
  const hi = def && def.type === "number" ? def.max : 6000;
  const w0 = Math.min(Math.max(o.w, lo), hi);
  const out = [w0];
  for (let v = w0 - 100; v >= lo; v -= 100) out.push(v);
  return out;
}
const clampDepth = (kind: FurnitureKind, d: number) => {
  const def = paramDef(kind, "depth");
  return def && def.type === "number" ? Math.min(Math.max(d, def.min), def.max) : d;
};

const optionPool = (opts: { value: string }[]) => opts.map((x) => MATERIAL_BY_ID.get(x.value)).filter((m): m is Material => !!m);
function dress(kind: FurnitureKind, params: Record<string, number | string>, main?: PaletteItem, second?: PaletteItem) {
  const p = { ...params };
  if (main && "fabric" in p) p.fabric = nearestMaterial(main.hex, optionPool(FABRICS)).material.id;
  const timber = [main, second].find((c) => c && (c.role === "timber" || c.cat === "wood"));
  if (timber && "frameWood" in p) p.frameWood = nearestMaterial(timber.hex, optionPool(WOOD_SPECIES)).material.id;
  const metal = [main, second].find((c) => c && (c.role === "metal" || c.cat === "metal"));
  if (metal && "handle" in p) p.handle = nearestMaterial(metal.hex, optionPool(METAL_FINISHES.filter((m) => m.value !== "none"))).material.id;
  if (main) p.aiColor = main.hex;
  return p;
}

export type PlaceLog = { placed: string[]; resized: string[]; fallback: string[]; failed: { id: string; kind: string; room: string; w: number; d: number; reason: string }[] };

/** Place one object: its placement, then its fallback placement, at the preferred size and then smaller, then the engine's default spot. */
export function placeObject(plan: Plan, o: ObjectItem, palette: Map<string, PaletteItem>, placed: Map<string, Furniture>, log: PlaceLog): Furniture | null {
  const room = plan.rooms.find((r) => r.id === o.room);
  const kind = o.kind as FurnitureKind;
  if (!room) return null;
  const d = clampDepth(kind, o.d);
  const params = dress(kind, { ...defaultParams(kind), aiId: o.id }, o.c ? palette.get(o.c) : undefined, o.c2 ? palette.get(o.c2) : undefined);
  for (const place of [o.place, ...(o.alt && o.alt !== o.place ? [o.alt] : [])]) {
    for (const w of widths(o, kind)) {
      const spots = candidates(plan, { ...o, ...(place !== o.place ? { wall: undefined } : {}) }, place, kind, w, d, room, placed);
      for (const s of spots) {
        if (kind !== "rug" && blocksWindow(plan, kind, s, room)) continue;
        const f: Furniture = { id: uid("f"), kind, roomId: room.id, ...s, params: { ...params, ...(paramDef(kind, "width") ? { width: w } : {}), ...(paramDef(kind, "depth") ? { depth: d } : {}) } };
        if (fitsAt(plan, f, room)) {
          (place === o.place ? (w === o.w ? log.placed : log.resized) : log.fallback).push(o.id);
          return f;
        }
      }
    }
  }
  const def = placeFurniture(plan, kind, room);
  if (def) { log.fallback.push(o.id); return { ...def, params: { ...def.params, ...params } }; }
  log.failed.push({ id: o.id, kind, room: room.id, w: o.w, d: o.d, reason: `no spot keeps doors and the 600 mm walkway clear in a ${Math.round(room.w)} × ${Math.round(room.h)} room` });
  return null;
}

/** Lights spread over the room: ceiling fittings on a grid, lamps by the walls, at the colour temperature asked. */
function lightsFor(plan: Plan, room: Room, kind: Light["kind"], n: number, k: number, lm?: number): Light[] {
  const target = LUX_TARGET[room.kind] ?? 150;
  const lumens = Math.round(Math.min(Math.max(lm ?? (target * roomAreaSqm(room)) / Math.max(n, 1) / 0.5, 150), 6000));
  const mountH = kind === "floor-lamp" ? 1600 : kind === "table-lamp" ? 700 : kind === "wall-light" ? 1900 : kind === "pendant" ? plan.wallHeight - 700 : plan.wallHeight;
  const beam = kind === "downlight" ? 60 : 120;
  const pts: [number, number][] = [];
  if (kind === "floor-lamp" || kind === "table-lamp" || kind === "wall-light") {
    const inset = 300, spots: [number, number][] = [[room.x + inset, room.y + inset], [room.x + room.w - inset, room.y + inset], [room.x + inset, room.y + room.h - inset], [room.x + room.w - inset, room.y + room.h - inset]];
    for (let i = 0; i < n; i++) pts.push(spots[i % spots.length]);
  } else {
    const cols = Math.max(1, Math.round(Math.sqrt((n * room.w) / room.h))), rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) pts.push([room.x + (room.w * ((i % cols) + 0.5)) / cols, room.y + (room.h * (Math.floor(i / cols) + 0.5)) / rows]);
  }
  return pts.map(([x, y]) => ({ id: uid("l"), roomId: room.id, x: Math.round(x), y: Math.round(y), kind, lumens, beam, cct: Math.round(k), mountH }));
}

function pickProduct(cat: string, size?: string) {
  const list = productsFor(cat as never);
  if (!list.length) return null;
  const n = size ? parseFloat(size.replace(/[^0-9.]/g, "")) : NaN;
  if (cat === "ac" && Number.isFinite(n)) return list.filter((p) => p.tons).sort((a, b) => Math.abs((a.tons ?? 0) - n) - Math.abs((b.tons ?? 0) - n))[0] ?? list[0];
  const priced = list.filter((p) => p.price).sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
  return priced[Math.floor(priced.length / 2)] ?? list[0];
}

export type InteriorLog = PlaceLog & { matches: Match[]; surfaces: number; lights: number; products: number; toppedUp?: number };

/** Apply an interior answer to one floor. Furniture and lights in the rooms it covers are replaced; cars stay. */
export function applyInterior(plan0: Plan, r: InteriorResult): { plan: Plan; log: InteriorLog } {
  const plan: Plan = structuredClone(plan0);
  const use = new Map<string, "wall" | "floor" | "ceiling" | "other">();
  for (const s of r.surfaces) { const part = s.s.split(".").pop()!; use.set(s.c, part === "floor" ? "floor" : part === "ceiling" ? "ceiling" : use.get(s.c) ?? "wall"); }
  const { entries, matches } = paletteEntries(r.palette, (c) => use.get(c.id) ?? (/floor/.test(c.role) ? "floor" : c.role === "ceiling" ? "ceiling" : "other"));
  const keys = new Map<string,string>();
  for (const [id, value] of Object.entries(entries)) {
    let key = id, n = 1;
    while (plan.palette[key] && JSON.stringify(plan.palette[key]) !== JSON.stringify(value)) key = id + "-" + n++;
    keys.set(id, key);
    plan.palette[key] = value;
  }
  for (const s of r.surfaces) {
    const i = s.s.lastIndexOf("."), roomId = s.s.slice(0, i), part = s.s.slice(i + 1);
    const room = plan.rooms.find((x) => x.id === roomId);
    if (!room) continue;
    const key = keys.get("ai-" + s.c);
    if (!key) continue;
    const ref = "palette:" + key;
    if (part === "walls") room.wallColor = ref;
    else if (part === "floor") room.floor = ref;
    else if (part === "ceiling") room.ceiling = ref;
    else room.accentWall = { side: part as Side, ref };
  }
  const covered = new Set(r.objects.map(o => o.room));
  const replace = (f: Furniture) => !!f.roomId && covered.has(f.roomId) && !f.locked && !f.sku && f.kind !== "car" && (f.generated || !!f.params?.aiId);
  const previous = plan.furniture.filter(replace);
  plan.furniture = plan.furniture.filter(f => !replace(f));
  const pal = new Map(r.palette.map((c) => [c.id, c]));
  const placedMap = new Map<string, Furniture>();
  const log: InteriorLog = { placed: [], resized: [], fallback: [], failed: [], matches, surfaces: r.surfaces.length, lights: 0, products: 0 };
  // wall pieces first, then what refers to them, then rugs and loose pieces
  const order = (o: ObjectItem) => (o.ref ? 2 : o.kind === "rug" ? 3 : FURNITURE_CATALOG[o.kind as FurnitureKind]?.placement === "wall" ? 0 : 1);
  for (const o of [...r.objects].sort((a, b) => order(a) - order(b))) {
    const f = placeObject(plan, o, pal, placedMap, log);
    if (f) { f.generated = true; plan.furniture.push(f); placedMap.set(o.id, f); }
  }
  for (const id of covered) {
    if (!plan.furniture.some(f => f.roomId === id && [...placedMap.values()].includes(f))) {
      plan.furniture.push(...previous.filter(f => f.roomId === id));
    }
  }
  const lit = new Set(r.lights.map((l) => l.room));
  plan.lights = plan.lights.filter((l) => !(l.roomId && lit.has(l.roomId)));
  for (const l of r.lights) {
    const room = plan.rooms.find((x) => x.id === l.room);
    if (!room || isOutdoor(room) && l.kind !== "wall-light") continue;
    const add = lightsFor(plan, room, l.kind as Light["kind"], l.n, l.k, l.lm);
    plan.lights.push(...add); log.lights += add.length;
  }
  for (const p of r.products ?? []) {
    const prod = pickProduct(p.cat, p.size);
    if (!prod) continue;
    plan.picks = [...(plan.picks ?? []).filter((x) => !(x.roomId === p.room && x.category === prod.category)), { roomId: p.room, category: prod.category, productId: prod.id, qty: p.n }];
    log.products++;
  }
  return { plan, log };
}

/** A repair answer: replace only the objects it names. */
export function applyRepair(plan0: Plan, objects: ObjectItem[], palette: PaletteItem[]): { plan: Plan; log: PlaceLog } {
  const plan: Plan = structuredClone(plan0);
  const pal = new Map(palette.map((c) => [c.id, c]));
  const placed = new Map<string, Furniture>();
  const log: PlaceLog = { placed: [], resized: [], fallback: [], failed: [] };
  for (const o of objects) {
    const index = plan.furniture.findIndex(f => f.roomId === o.room && f.params?.aiId === o.id);
    const original = plan.furniture[index];
    if (original?.locked || original?.sku) continue;
    if (original) plan.furniture.splice(index, 1);
    const f = placeObject(plan, o, pal, placed, log);
    if (f) {
      f.generated = true;
      if (original) f.id = original.id;
      plan.furniture.push(f);
      placed.set(o.id, f);
    } else if (original) plan.furniture.splice(index, 0, original);
  }
  return { plan, log };
}

// ---------------------------------------------------------------------------
// Stage 3: the facade, the same on every floor's record
// ---------------------------------------------------------------------------
export function applyElevation(levels: Plan[], r: ElevationResult): { levels: Plan[]; design: FacadeDesign; matches: Match[] } {
  const pal = new Map(r.palette.map((c) => [c.id, c]));
  const colors: Partial<Record<FacadeSurface, string>> = {}, materials: Partial<Record<FacadeSurface, string>> = {};
  const matches: Match[] = [];
  for (const s of r.surfaces) {
    const c = pal.get(s.c); if (!c) continue;
    const surface = s.s as FacadeSurface;
    colors[surface] = c.hex;
    if (surface !== "glazing") {
      const pool = c.cat === "paint" ? WALL_FINISHES : POOL[c.cat] ?? MATERIALS;
      const m = nearestMaterial(c.hex, pool);
      materials[surface] = m.material.id;
      matches.push({ id: `${surface}:${c.id}`, hex: c.hex, material: m.material.id, materialName: m.material.name, deltaE: m.deltaE });
    }
  }
  const frames = Object.fromEntries((r.frames ?? []).flatMap((f) => (pal.get(f.c) ? [[f.o, pal.get(f.c)!.hex]] : [])));
  const elements = readElements(r.elements ?? [], new Map(r.palette.map(c => [c.id,c.hex])));
  const design: FacadeDesign = {
    concept: elements.length ? composeFront(levels, r.style, { language: r.language ?? "", elements }) : undefined,
    style: facadeOf(r.style), colors, materials, frames,
    lighting: (r.lighting ?? []).map((l) => ({ kind: l.kind, kelvin: Math.round(l.k), target: l.target })),
  };
  return { levels: levels.map((p) => ({ ...p, facade: design.style, facadeDesign: design })), design, matches };
}

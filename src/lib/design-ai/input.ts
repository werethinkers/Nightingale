// Compact inputs for each design task, built from the app's own data. Stable ids, short keys and a legend,
// so Gemini sees only what the task needs.
import { FURNITURE_CATALOG } from "../furniture";
import { LUX_TARGET } from "../lighting";
import { openingGeom, isOutdoor, type Plan, type Room, type Side } from "../plan";
import { MIN_ROOM } from "../plan";
import { PRODUCTS } from "../products";
import { FURNITURE_KINDS, type PaletteItem } from "./contract";
import { hasBasement, type HomeBrief, type GenReport } from "../generator";
import { DESIGN_GOALS } from "./client-brief";

const levelOf = (p: Plan, i: number) => p.level ?? i;
const mm = (v: number) => Math.round(v);

/** What the engine can build, generated from the app so it never drifts: furniture with its usual size and
 *  how it sits, and the appliance sizes we stock. */
export function capabilityCatalog() {
  const acTons = [...new Set(PRODUCTS.filter((p) => p.category === "ac" && p.tons).map((p) => p.tons!))].sort((a, b) => a - b);
  return {
    furniture: FURNITURE_KINDS.map((k) => { const c = FURNITURE_CATALOG[k]; return `${k}:${c.w}x${c.h}:${c.placement}`; }),
    ac_tons: acTons,
  };
}

/** Rooms the interior stage designs: everything but circulation, cores and parking. */
export const designable = (r: Room) => !["stair", "passage"].includes(r.kind) && !/lift|parking|drive-in|car lift/i.test(r.name);

// ---------------------------------------------------------------------------
// Stage 1: planning
// ---------------------------------------------------------------------------
export function planningInput(b: HomeBrief, plans: Plan[], report?: GenReport | null) {
  const nbc = Object.fromEntries(Object.entries(MIN_ROOM).map(([k, v]) => [k, [v!.area, v!.side]]));
  return {
    legend: {
      rooms: "[floor, name, kind, w, d] the rooms the brief needs, with draft sizes; plan each one's size and links, then the engine builds the floors from your plan. Floor -1 is the basement",
      nbc: "kind: [min m², min side mm] (legal minimum, never go below)",
      must: "confirmed requirements, keep all",
      links: "connections the client asked for",
      open: "problems the engine found",
      client: "everything the client told us: design for this family",
      goals: "how to design: follow these",
    },
    client: b.client ?? null,
    goals: DESIGN_GOALS.planning,
    units: "mm",
    property: {
      plot_w: b.plotW, plot_d: b.plotD, road: b.facing, city: b.city, floors: b.floors, use: b.floorUse,
      setbacks: { side: b.sideSetback, rear: b.rearSetback, front: b.frontSetback ?? null }, envelope: "unverified",
    },
    household: { adults: b.adults, kids: b.kids, elderly: b.elderly, elderly_ground: b.elderlyGround, wheelchair: b.wheelchair },
    must: {
      bedrooms: b.bedrooms, bathrooms: b.bathrooms, attached_master: b.attachedMaster, kitchen: b.kitchen, dining: b.dining, dining_seats: b.diningSeats ?? null,
      drawing_room: b.drawingRoom, mandir: b.puja, mandir_clear_above: !!b.pujaClear, study: b.study, utility: b.utility, store: b.store, lift: b.lift,
      parking: b.parking, parking_at: b.parkingAt ?? "ground", sitout: b.sitout, garden: b.garden, staff_below: !!b.staffBelow,
      basement: hasBasement(b), basement_has: hasBasement(b) ? ["stair", ...(b.lift ? ["lift"] : []), "underground water tank", "pump and electrical room", ...(b.staffBelow ? ["staff room", "staff toilet"] : [])] : [],
    },
    prefs: { interior_style: b.style, exterior_style: b.facade ?? null, vastu: b.vastu },
    links: (b.connections ?? []).map((c) => [c.a, c.b, c.how]),
    nbc,
    rooms: plans.flatMap((p, i) => p.rooms.filter((r) => r.kind !== "stair" && r.kind !== "passage").map((r) => [levelOf(p, i), r.name, r.kind, mm(r.w), mm(r.h)])),
    open: [...(report?.warnings ?? []).slice(0, 6), ...(report?.connections ?? []).filter((c) => !c.ok).map((c) => `${c.a} ${c.how} ${c.b}: ${c.detail}`)],
  };
}

// ---------------------------------------------------------------------------
// Stage 2: interiors, one floor per call
// ---------------------------------------------------------------------------
/** The side of `room` that an opening sits on, if it is on one of its walls (a door may be stored on the other room). */
export function openingSide(plan: Plan, oid: string, room: Room): Side | null {
  const o = plan.openings.find((x) => x.id === oid);
  if (!o) return null;
  if (o.roomId === room.id) return o.side;
  const g = openingGeom(plan, o);
  if (!g) return null;
  if (g.horiz) {
    if (g.x2 <= room.x || g.x1 >= room.x + room.w) return null;
    return Math.abs(g.y1 - room.y) < 2 ? "n" : Math.abs(g.y1 - room.y - room.h) < 2 ? "s" : null;
  }
  if (g.y2 <= room.y || g.y1 >= room.y + room.h) return null;
  return Math.abs(g.x1 - room.x) < 2 ? "w" : Math.abs(g.x1 - room.x - room.w) < 2 ? "e" : null;
}
/** Every opening on a room's walls with its offset along that wall, from the room's side. */
export function roomOpenings(plan: Plan, room: Room) {
  return plan.openings.flatMap((o) => {
    const side = openingSide(plan, o.id, room);
    if (!side) return [];
    const g = openingGeom(plan, o)!;
    const offset = side === "n" || side === "s" ? g.x1 - room.x : g.y1 - room.y;
    return [{ o, side, offset: Math.round(offset) }];
  });
}

export function interiorInput(plan: Plan, opts: { level: number; style?: string; city?: string; palette?: PaletteItem[]; brief?: Partial<HomeBrief> | null; roomIds?: string[] }) {
  const rooms = plan.rooms.filter((r) => designable(r) && (!opts.roomIds || opts.roomIds.includes(r.id)));
  const ops = rooms.flatMap((r) => roomOpenings(plan, r).map(({ o, side, offset }) => [o.id, `${r.id}.${side}`, o.kind, offset, mm(o.width), o.sill]));
  const seen = new Set<string>();
  return {
    legend: {
      r: "rooms [id, name, kind, w (along n/s walls), d (along e/w walls), outdoor]",
      o: "openings [id, wall id, door|window|opening, offset from the wall's west or north end, width, sill]",
      lux: "target lux by room kind",
      catalog: "kind:usual w x d:how it sits",
      palette: opts.palette ? "fixed whole-house palette: reuse these ids, add a colour only for a role it lacks" : "create the whole-house palette first",
      client: "everything the client told us: design for this family",
      goals: "how to design: follow these",
    },
    client: opts.brief?.client ?? null,
    goals: DESIGN_GOALS.interior,
    level: opts.level, style: opts.style ?? plan.style ?? null, city: opts.city ?? plan.city, wall_h: plan.wallHeight,
    household: opts.brief ? { adults: opts.brief.adults, kids: opts.brief.kids, elderly: opts.brief.elderly, wheelchair: opts.brief.wheelchair } : null,
    r: rooms.map((r) => [r.id, r.name, r.kind, mm(r.w), mm(r.h), isOutdoor(r) ? 1 : 0]),
    o: ops.filter((x) => (seen.has(x[0] as string + x[1]) ? false : (seen.add(x[0] as string + x[1]), true))),
    lux: Object.fromEntries(Object.entries(LUX_TARGET).filter(([k]) => rooms.some((r) => r.kind === k))),
    catalog: capabilityCatalog(),
    palette: opts.palette ?? null,
  };
}

// ---------------------------------------------------------------------------
// Stage 3: the road-facing elevation
// ---------------------------------------------------------------------------
export function frontEdge(fp: { x: number; y: number; w: number; h: number }, facing: Side) {
  return facing === "s" ? fp.y + fp.h : facing === "n" ? fp.y : facing === "e" ? fp.x + fp.w : fp.x;
}
const footprintOf = (p: Plan) => p.footprint ?? (p.rooms.length ? {
  x: Math.min(...p.rooms.map((r) => r.x)), y: Math.min(...p.rooms.map((r) => r.y)),
  w: Math.max(...p.rooms.map((r) => r.x + r.w)) - Math.min(...p.rooms.map((r) => r.x)), h: Math.max(...p.rooms.map((r) => r.y + r.h)) - Math.min(...p.rooms.map((r) => r.y)),
} : { x: 0, y: 0, w: p.width, h: p.height });

/** Windows, doors and balconies on the road-facing face of every floor. */
export function frontOpenings(levels: Plan[], facing: Side) {
  return levels.flatMap((p, i) => {
    const edge = frontEdge(footprintOf(p), facing);
    return p.openings.flatMap((o) => {
      const r = p.rooms.find((x) => x.id === o.roomId);
      if (!r || o.side !== facing) return [];
      const at = facing === "s" ? r.y + r.h : facing === "n" ? r.y : facing === "e" ? r.x + r.w : r.x;
      return Math.abs(at - edge) < 5 ? [{ id: o.id, level: levelOf(p, i), room: r.name, kind: o.kind, width: mm(o.width), height: mm(o.height), sill: o.sill }] : [];
    });
  });
}

export function elevationInput(levels: Plan[], opts: { facing?: Side; style?: string; palette?: PaletteItem[]; brief?: Partial<HomeBrief> | null }) {
  const facing = opts.facing ?? levels[0]?.facing ?? "s";
  const fp = footprintOf(levels[0]);
  const front = facing === "e" || facing === "w" ? fp.h : fp.w;
  const balconies = levels.flatMap((p, i) => {
    const edge = frontEdge(footprintOf(p), facing);
    return p.rooms.filter((r) => (r.kind === "balcony" || r.kind === "porch" || r.kind === "sitout") && Math.abs((facing === "s" ? r.y + r.h : facing === "n" ? r.y : facing === "e" ? r.x + r.w : r.x) - edge) < 5)
      .map((r) => [levelOf(p, i), r.name, mm(facing === "e" || facing === "w" ? r.h : r.w)]);
  });
  return {
    legend: {
      floors: "[level, storey height]",
      front: "openings on the road face [id, level, room, kind, width, height, sill]",
      open_spaces: "balconies, porches and sit-outs on the road face [level, name, width]",
      surfaces: "the facade surfaces the engine colours",
      palette: "the interior palette, for coherence: the exterior may add its own colours",
      client: "everything the client told us: design for this family",
      goals: "how to design: follow these",
    },
    city: levels[0]?.city ?? null,
    client: opts.brief?.client ?? null,
    goals: DESIGN_GOALS.elevation,
    road: facing, frontage: mm(front), depth: mm(facing === "e" || facing === "w" ? fp.w : fp.h),
    floors: levels.map((p, i) => [levelOf(p, i), p.wallHeight]),
    front: frontOpenings(levels, facing).map((o) => [o.id, o.level, o.room, o.kind, o.width, o.height, o.sill]),
    open_spaces: balconies,
    current_style: opts.style ?? levels[0]?.facade ?? null,
    surfaces: ["main_wall", "plinth", "parapet", "coping", "slab_band", "sunshade", "feature", "feature_frame", "cladding", "glazing", "window_frame"],
    palette: opts.palette?.filter((c) => /wall|neutral|timber|metal|accent|feature|stone/.test(c.role)).map((c) => [c.id, c.role, c.hex]) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Targeted repair: only the room that failed and what failed in it
// ---------------------------------------------------------------------------
export function repairInput(plan: Plan, room: Room, failed: { id: string; kind: string; w: number; d: number; reason: string }[], palette: PaletteItem[]) {
  return {
    legend: { r: "[id, name, kind, w, d]", o: "openings [id, wall id, kind, offset, width]", placed: "[kind, x from west wall, y from north wall, w, d]", failed: "objects the engine could not place" },
    task: "targeted_repair",
    r: [room.id, room.name, room.kind, mm(room.w), mm(room.h)],
    o: roomOpenings(plan, room).map(({ o, side, offset }) => [o.id, `${room.id}.${side}`, o.kind, offset, mm(o.width)]),
    placed: plan.furniture.filter((f) => f.roomId === room.id).map((f) => [f.kind, mm(f.x - room.x), mm(f.y - room.y), mm(f.w), mm(f.h)]),
    failed,
    preserve: ["door_swings_clear", "600mm_walkway", "window_access"],
    request: "Return only replacement objects for the failed ones (same ids), smaller or placed differently, or leave one out and say why in note.",
    palette: palette.map((c) => c.id),
  };
}

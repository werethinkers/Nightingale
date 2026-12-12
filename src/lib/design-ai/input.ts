// Compact inputs for each design task, built from the app's own data. Stable ids, short keys and a legend,
// so Gemini sees only what the task needs.
import { FURNITURE_CATALOG } from "../furniture";
import { LUX_TARGET } from "../lighting";
import { openingGeom, isOutdoor, type Plan, type Room, type Side } from "../plan";
import { MIN_ROOM } from "../plan";
import { PRODUCTS } from "../products";
import { FURNITURE_KINDS, type PaletteItem } from "./contract";
import { hasBasement, levelName, roomProgramme, type HomeBrief, type GenReport } from "../generator";
import { envelopeOf } from "./grid";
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
// Stage 0: the layout — the whole building on one structural grid
// ---------------------------------------------------------------------------
const SIDE_NAME: Record<Side, string> = { n: "north", s: "south", e: "east", w: "west" };

/** Everything the design layer needs to lay the whole house out itself. */
export function layoutInput(b: HomeBrief, opts: { retry?: string[] } = {}) {
  const env = envelopeOf(b);
  const prog = roomProgramme(b);
  // No NBC table and no room areas are sent any more. The client says what they want on each floor;
  // how big it is, is the design decision, and sending our own engine's numbers only anchored the
  // answer to our own mediocre sizing. The legal floor is still enforced afterwards by meetMinimums,
  // which grows anything that falls short, so nothing can ship under it.
  // spaciousness, worked out from this plot rather than asserted. A floor plate carries about one room
  // per 22 sqm before it starts to feel subdivided, and its biggest room should be about a seventh of it.
  const envArea = env.w * env.h;
  const roomCap = Math.max(4, Math.round(envArea / 22e6));
  const bigRoom = Math.max(20, Math.round((envArea / 1e6) * 0.18));
  const deepPlan = env.h >= 12000 && env.w >= 9000;
  // the engine reads the compass in thirds, so give the same lines the checker uses
  const third = { north_to_y: Math.round(env.H / 3), south_from_y: Math.round((2 * env.H) / 3), west_to_x: Math.round(env.W / 3), east_from_x: Math.round((2 * env.W) / 3) };
  // the rules the engine actually checks come first, so following them shows up in the score
  const core = [
    "mandir in the north-east, and never under a toilet or a bedroom on the floor above",
    "kitchen in the south-east; the cook faces east at the hob",
    "master bedroom in the south-west, and the heaviest storage on the south and west walls",
    "no toilet in the north-east",
    "no toilet in the middle of the plan: the brahmasthan stays open, as circulation or a light well",
    "staircase in the south or west, turning clockwise",
  ];
  const more = [
    "water (sump, overhead tank, borewell) to the north-east",
    "dining to the west of the kitchen, living to the north or east",
    "children's and guest bedrooms north-west; the heaviest walls south and west",
    "the main door in the auspicious part of the road-facing side, never in the corner",
  ];
  const vastu = !b.vastu ? null : {
    level: b.vastuLevel ?? "balanced",
    rules: b.vastuLevel === "basic" ? core.slice(0, 3) : b.vastuLevel === "strict" ? [...core, ...more] : core,
    how: b.vastuLevel === "strict"
      ? "The family asked for Vastu strictly. Treat every rule as a requirement; if one cannot be met, return a conflict and say which rule and why."
      : b.vastuLevel === "basic"
      ? "The family wants Vastu for the main rooms only. Follow these three; plan the rest for light and flow."
      : "The family wants Vastu with flexibility. Follow these where they do not cost daylight or a sensible plan, and say in a conflict where you traded one off.",
  };
  return {
    legend: {
      must: "the rooms this floor must hold: [name, kind]. Place every one of them, with these exact names. How big each one is, and what shape, is your decision and the main thing you are here to get right — the client said what they want, not how large it should be",
      grid: "you invent one grid for the whole building: cols west→east, rows north→south, in mm",
      cells: "each room takes a block of cells [c0, r0, c1, r1), c1 and r1 one past the last",
      compass: "the plot in mm with north at row 0; the thirds are the lines the Vastu check uses",
      client: "everything the client told us: design for this family",
      goals: "how to design: follow these",
      links: "pairs the client wants together or apart",
    },
    client: b.client ?? null,
    goals: DESIGN_GOALS.layout,
    units: "mm",
    property: {
      plot: [env.W, env.H], plot_ft: [Math.round(b.plotW / 304.8), Math.round(b.plotD / 304.8)],
      road_on: SIDE_NAME[b.facing], city: b.city, floors: b.floors, use: b.floorUse,
      buildable: { x: env.x, y: env.y, w: env.w, h: env.h },
      setbacks: { front: env.front, rear: env.rear, side: env.side, status: b.frontSetback ? "given by the client" : "planning default, unverified" },
    },
    // what makes a plan feel big, as numbers the drawing can be measured against. A plan feels generous
    // because a few rooms are large and the circulation is shared with a room, not because the square
    // footage is high: the same area cut into more rooms, with a corridor down the middle, feels small.
    spaciousness: {
      floor_area_sqm: Math.round(envArea / 1e6),
      max_rooms_per_floor: roomCap,
      // the one number that separates a plan that feels generous from one that does not
      main_room_min_sqm: bigRoom,
      main_room_share: "about a fifth of the floor, in one room, near square (not more than 2 to 1). Every floor gets one",
      spend_unevenly: "a floor feels big because the area is spent unevenly, not fairly. Give one room a fifth of the plate and take it back from the rest: bedrooms at 3.0 to 3.3 m clear depth are correct and do not need widening, a dressing and its toilet are a 3.0 x 1.5 m module, and the small service rooms are a strip 1.2 m deep. Dividing the floor evenly is what makes every room mediocre",
      balconies: "where there is a balcony, run it the full width of the rooms behind it and make it 2.4 m deep, so it is a place to sit rather than a ledge",
      aspect: "no room's long side more than 3 times its short side. This applies to passages too: a 17 m strip 1 m wide is not a passage, it is a mistake",
      circulation: `all passages on a floor together under ${Math.round(envArea / 1e7)} sqm, about a tenth of the floor`,
      no_corridor: "do not draw a corridor. Make the circulation an open bay at least 2.4 m wide that doubles as a family lounge, and let the rooms open off it. A space you only walk through is wasted; a space you walk through and sit in is not",
      service_gang: "put the small service rooms (store, utility, wash, mandir) together in one strip 1.2 m deep against one wall. At that depth they read as 4 to 1 and that is correct: a 1.2 m strip is what pays for the main room. Do not give any of them a share of the plate",
      court: deepPlan
        ? `this floor plate is ${Math.round(env.h / 100) / 10} m deep, so the middle cannot be lit from the outside walls: put an open-to-sky court of at least 6 sqm (kind "void") in it, on every floor, in the same cells, and open the rooms around it onto it`
        : "the plate is shallow enough to light from the outside walls, so a court is optional",
      double_height: b.floors > 1 ? 'over the living or the entrance, a void (kind "void") in the floor above makes that room double height. It costs nothing to build and it is the cheapest openness in the house' : "single storey, so no voids",
      void_note: 'a room of kind "void" has no floor slab: it is a court or a double-height void. Give it no furniture and no window. It still takes cells, so it is drawn and dimensioned like any other room',
    },
    grid_rules: {
      cols: `between 4 and 14 numbers adding up to exactly ${env.w}`,
      rows: `between 4 and 14 numbers adding up to exactly ${env.h}`,
      shared: "the same grid serves every floor, so walls, the stair and the wet shafts stack",
      cover: "on every floor, every cell belongs to exactly one room: no gap, no overlap, nothing left over",
      core: "the stair (and the lift when there is one) take the same cells on every floor",
      passage: "add your own passage rooms for circulation; keep them under about an eighth of the floor and give them daylight at one end",
      origin: `cell (0,0) is the north-west corner of the buildable rectangle, at x ${env.x}, y ${env.y}`,
    },
    compass: { ...third, note: `north is at y 0, south at y ${env.H}, west at x 0, east at x ${env.W}; the road is on the ${SIDE_NAME[b.facing]}` },
    vastu,
    household: { adults: b.adults, kids: b.kids, elderly: b.elderly, elderly_ground: b.elderlyGround, wheelchair: b.wheelchair },
    floors: prog.map((f) => ({
      floor: f.floor, name: levelName(f.floor),
      must: f.rooms.map((r) => [r.name, r.kind]),
    })),
    links: (b.connections ?? []).map((c) => [c.a, c.b, c.how]),
    ...(opts.retry?.length ? { previous_answer_problems: opts.retry.slice(0, 10) } : {}),
  };
}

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

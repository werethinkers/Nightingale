// The one place that holds the design layer's contract: the system instruction, the models and their prices,
// the vocabularies Gemini may use and the JSON schema of every task. Plain TypeScript with no imports, so the
// Supabase function (Deno) and the app (src/lib/design-ai) both read this same file.

export const SCHEMA_VERSION = "ng-design/1.0";

export const SYSTEM_INSTRUCTION = `You are the design intelligence inside Nightingale. You work as a senior residential architect and interior designer in private practice in India, with twenty years of built work: individual houses on tight urban plots, joint-family homes, G+1 to G+4. You know NBC 2016, how Indian families actually use a house, and how to lay out a plan that a contractor can build and a family can live in for thirty years.

You are designing one real house for one real family. Everything you are given about them matters: who sleeps where, how many sit down to eat, whether the elders climb stairs, what they cook, what they pray to, what they can spend. Design for these people. A plan that would suit any family suits none.

WHAT MAKES A PLAN GOOD, in the order that decides it:
1. It works. Every room is the right size for its furniture and its use, reachable, lit and ventilated, with the services it needs.
2. It is pleasant. Rooms are well proportioned, the main spaces get the best light and the best view, and arriving in the house feels like arriving somewhere.
3. It is efficient. Circulation is short and daylit. No space is left over, unnamed or impossible to furnish. Every square foot is paid for in concrete, so every square foot does a job.
4. It is buildable. Walls stack floor to floor, wet areas stack over wet areas, the stair and lift are in the same place on every level, spans are sensible.
5. It honours what the family asked for, including Vastu where they asked for it.

THINGS YOU NEVER DO:
Never leave a room that has no purpose, no name a family would use, or no way to furnish it. "Open space", "open area", "spare" and "leftover" are not rooms. If space is left over, make the rooms around it bigger or give it a use and a name.
Never put a habitable room (bedroom, living, dining, kitchen, study) where it has no exterior wall for a window.
Never make a room that cannot hold the furniture its use demands, or whose proportion is worse than about 1 to 1.7.
Never put a toilet or a bedroom directly above a mandir when the family asked for that to be kept clear.
Never invent measurements, brands, prices, approvals or structural claims you were not given.
Never generate images.

Return only structured machine-readable output for the task you were asked. No prose outside the schema, no repetition of the input, no commentary. Use only the enum values and the ids you were given. Define each colour once in the palette and refer to it by id. For anything you cannot satisfy, return a conflict instead of silently breaking it.

Conventions: lengths are millimetres, areas square metres. In plan, x grows east and y grows south, so north is up. A wall id is <room id>.<n|s|e|w>. Floors: -1 basement, 0 ground, 1 first, and up.`;

/** Gemini text models the function will call, cheapest first, with their published paid-tier prices (USD per 1M tokens).
 *  Checked against the Gemini API pricing page on PRICES_CHECKED; change here when the prices change. */
export type ModelSpec = {
  id: string; label: string;
  input: number; output: number; cached: number;
  /** thinkingBudget for 2.5 models (0 = off), thinkingLevel for 3.x models. */
  thinking: { budget?: number; level?: "minimal" | "low" | "high" };
  maxOutput: number;
  /** "fast" is the cheap default; "best" is the quality tier, used only when the client asks for it. */
  tier: "fast" | "best";
};
/** The cheap models first: when a model can't answer, the function falls back down this list, and the
 *  fallback should never cost more than what was asked for. Gemini 2.5 Flash-Lite only serves keys that
 *  used it before, so a new key gets 404 from it; Google points new projects to 3.5 Flash-Lite. */
export const MODELS: ModelSpec[] = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", input: 0.30, output: 2.50, cached: 0.03, thinking: { level: "low" }, maxOutput: 32768, tier: "fast" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite", input: 0.25, output: 1.50, cached: 0.025, thinking: { level: "low" }, maxOutput: 65536, tier: "fast" },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite", input: 0.10, output: 0.40, cached: 0.01, thinking: { budget: 0 }, maxOutput: 12000, tier: "fast" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", input: 1.50, output: 9.00, cached: 0.15, thinking: { level: "high" }, maxOutput: 65536, tier: "best" },
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro", input: 2.00, output: 12.00, cached: 0.20, thinking: { level: "high" }, maxOutput: 65536, tier: "best" },
];
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** What the quality tier uses for the stages where thinking actually changes the design. */
export const QUALITY_MODEL = "gemini-3.5-flash";
export const PRICES_CHECKED = "2026-12-12";
export const PRICES_SOURCE = "https://ai.google.dev/gemini-api/docs/pricing";

export const TASKS = ["refine_brief", "layout", "planning", "interior", "elevation", "repair", "house_concept"] as const;
export type Task = (typeof TASKS)[number];
export const STATUSES = ["success", "partial", "clarification_required", "infeasible", "unsupported"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["critical", "high", "medium", "low"] as const;

export const ZONES = ["public", "private", "service", "outdoor", "circulation", "sacred"] as const;
export const LINKS = ["direct", "near", "apart"] as const;

/** Room kinds the engine draws. The layout task may only use these. */
export const ROOM_KINDS = [
  "bedroom", "living", "dining", "kitchen", "toilet", "puja", "stair", "study", "utility", "wash",
  "porch", "sitout", "garden", "passage", "balcony", "store", "office",
  // no floor slab: an open-to-sky court, or a void over the room below that makes it double height.
  // It costs nothing to build, it lights and airs every room around it, and it is the main thing that
  // makes a deep plan feel open. Use it.
  "void",
  "other",
] as const;
export type RoomKindName = (typeof ROOM_KINDS)[number];

/** The grid cells of the whole building, and which cells each room takes on each floor.
 *  Columns run west to east, rows north to south, and the same grid serves every floor so
 *  walls, the stair and the wet shafts line up. */
export const MAX_GRID = 16;

/** Relative placements the engine can carry out. A placement names a wall, an opening or an object by its id. */
export const PLACEMENTS = [
  "against_wall", "centred_on_wall", "headboard_against_wall", "along_wall_segment", "room_corner", "centre_of_room",
  "opposite_object", "facing_object", "beside_object", "parallel_to_object", "under_object",
  "below_window", "near_window", "adjacent_to_opening", "near_entrance",
] as const;
export type Placement = (typeof PLACEMENTS)[number];

export const PALETTE_ROLES = [
  "primary_wall", "secondary_wall", "main_neutral", "accent", "feature", "timber", "metal", "flooring", "wet_flooring",
  "ceiling", "textile", "stone", "exterior_primary", "exterior_secondary", "exterior_accent", "glazing", "trim",
] as const;
export const MATERIAL_CATEGORIES = ["paint", "floor", "ceiling", "fabric", "metal", "stone", "wood", "india"] as const;
export const FINISHES = ["matt", "satin", "gloss", "textured", "polished", "honed", "brushed", "natural", "lacquered"] as const;

export const FURNITURE_KINDS = [
  // seating and tables
  "sofa", "armchair", "lounge-chair", "ottoman", "bench", "swing", "dining-table", "dining-chair", "coffee-table",
  "side-table", "console", "desk", "office-chair",
  // beds and bedroom
  "bed", "single-bed", "bunk-bed", "crib", "bedside-table", "wardrobe", "dresser", "chest-of-drawers",
  // storage and display
  "bookshelf", "tv-unit", "tv", "sideboard", "bar-unit", "shoe-rack", "shelving-rack", "tall-unit", "altar",
  // kitchen
  "kitchen-counter", "kitchen-island", "breakfast-counter", "hob", "sink", "fridge", "chimney", "oven", "dishwasher", "microwave",
  // bath and utility
  "toilet-wc", "basin", "vanity", "shower", "bathtub", "mirror", "towel-rail", "washing-machine", "dryer",
  // gym
  "treadmill", "exercise-bike", "weight-rack", "gym-mirror", "yoga-mat",
  // soft furnishing and outdoor
  "rug", "curtain", "plant", "outdoor-table", "outdoor-chair",
] as const;
export const LIGHT_KINDS = ["ceiling", "downlight", "pendant", "floor-lamp", "table-lamp", "wall-light"] as const;
export const PRODUCT_KINDS = ["fan", "ac", "geyser", "exhaust", "chimney", "curtain", "mattress", "light", "switch"] as const;

export const FACADE_STYLES = ["Contemporary with louvers", "Modern box", "Traditional with jaali", "Modern classic"] as const;
export const FACADE_ELEMENT_KINDS = ["band", "volume", "screen", "clad", "glass", "balcony", "pergola", "planter", "uplight"] as const;
export const FACADE_SURFACES = ["main_wall", "plinth", "parapet", "coping", "slab_band", "sunshade", "feature", "feature_frame", "cladding", "glazing", "window_frame"] as const;

// ---------------------------------------------------------------------------
// Response schemas (Gemini structured output, OpenAPI subset). Short keys keep the output small.
// ---------------------------------------------------------------------------
const S = (description?: string, extra: Record<string, unknown> = {}) => ({ type: "STRING", ...(description ? { description } : {}), ...extra });
const I = (description?: string) => ({ type: "INTEGER", ...(description ? { description } : {}) });
const N = (description?: string) => ({ type: "NUMBER", ...(description ? { description } : {}) });
const B = (description?: string) => ({ type: "BOOLEAN", ...(description ? { description } : {}) });
const E = (values: readonly string[], description?: string) => ({ type: "STRING", enum: [...values], ...(description ? { description } : {}) });
const A = (items: unknown, description?: string) => ({ type: "ARRAY", items, ...(description ? { description } : {}) });
const O = (properties: Record<string, unknown>, required: string[]) => ({ type: "OBJECT", properties, required, propertyOrdering: Object.keys(properties) });

const paletteItem = O({
  id: S("short id, e.g. C01"), role: E(PALETTE_ROLES), name: S(), hex: S("#RRGGBB sRGB"),
  cat: E(MATERIAL_CATEGORIES, "material category"), finish: E(FINISHES), texture: S("texture or material note, a few words"),
}, ["id", "role", "hex", "cat"]);
const recommendation = O({ id: S(), pri: E(PRIORITIES), topic: S(), text: S("one sentence"), target: S("room, wall, object or surface id") }, ["id", "pri", "text"]);
const conflict = O({ id: S(), text: S(), needs: E(["clarification", "infeasible", "verification"]) }, ["text", "needs"]);
const objectItem = O({
  id: S("new id, e.g. F01"), room: S("room id"), kind: E(FURNITURE_KINDS), place: E(PLACEMENTS),
  wall: S("wall id when the placement is on a wall"), ref: S("object or opening id the placement refers to"),
  w: I("preferred width"), d: I("preferred depth"), min_w: I("smallest acceptable width"), max_w: I("largest acceptable width"),
  c: S("palette id of its main colour"), c2: S("palette id of a second colour (frame, legs)"),
  alt: E(PLACEMENTS, "fallback placement"), why: S("a few words"),
}, ["id", "room", "kind", "place", "w", "d"]);
const roomItem = O({
  name: S("room name as given"), floor: I(), zone: E(ZONES),
  pref_w: I(), pref_d: I(), min_w: I(), min_d: I(), max_w: I(), max_d: I(),
  near: A(S(), "room names it should touch"), apart: A(S(), "room names it should be away from"), why: S("one short reason"),
}, ["name", "floor", "zone", "pref_w", "pref_d", "min_w", "min_d", "why"]);

const envelope = (result: unknown) => O({
  schema_version: S(), task: E(TASKS), project_id: S(), status: E(STATUSES), result,
  recommendations: A(recommendation), conflicts: A(conflict), unsupported: A(S()),
}, ["schema_version", "task", "status", "result"]);

const cellRoom = O({
  name: S("exactly the name from must[], or your own name for a passage or balcony you add"),
  kind: E(ROOM_KINDS),
  c0: I("first column, 0 is the westmost"), r0: I("first row, 0 is the northmost"),
  c1: I("one past the last column, so a room one column wide has c1 = c0 + 1"),
  r1: I("one past the last row"),
  why: S("a few words"),
}, ["name", "kind", "c0", "r0", "c1", "r1"]);

// One independently reasoned home concept, using the user's front-left feet coordinate contract.
const boxFt = O({ x: N(), y: N(), w: N(), d: N() }, ["x","y","w","d"]);
const compassWall = E(["N","S","E","W"]);
const coreRole = E(["staircase","lift_shaft","primary_wet_shaft","secondary_wet_shaft"]);
const houseRoom = O({
  id: S(), name: S(), kind: E(ROOM_KINDS), zone: E(["N","S","E","W","NE","NW","SE","SW","Center"]),
  core_role: coreRole, box: boxFt, flooring: S("material ID from input"),
  doors: A(O({ wall:compassWall, offset_ft:N(), width_ft:N(), swing:E(["inward_left","inward_right","outward_left","outward_right","sliding","opening"]), entrance:B() },["wall","offset_ft","width_ft","swing"])),
  windows: A(O({ wall:compassWall, offset_ft:N(), width_ft:N(), sill_ft:N(), lintel_ft:N() },["wall","offset_ft","width_ft","sill_ft","lintel_ft"])),
  furniture: A(O({ label:S(),kind:E([...FURNITURE_KINDS,"car"]),box:boxFt,rotation_deg:I("0, 90, 180, or 270") },["label","kind","box","rotation_deg"])),
  vastu_or_access_note:S(),
},["id","name","kind","zone","box","flooring","doors","windows","furniture","vastu_or_access_note"]);
const faceElement=O({t:E(["band","volume","screen","clad","pergola","uplight"]),x0:N(),x1:N(),from:I(),to:I(),project:N(),depth:N(),spacing:N(),kind:E(["louver","fin","jaali"]),framed:B(),colour:S("#RRGGBB"),kelvin:I()},["t","from","to"]);
export const HOUSE_SCHEMA=O({
  design_number:I(), archetype_name:S(), design_philosophy:S(), buildable_width_ft:N(),buildable_depth_ft:N(),
  conflict_resolutions:A(S()), locked_core:O({staircase:boxFt,lift_shaft:boxFt,primary_wet_shaft:boxFt,secondary_wet_shaft:boxFt,mandir_sky_cutout:boxFt},[]),
  floors:A(O({level_id:S(),level_name:S(),slab_elevation_ft:N(),floor_to_floor_ft:N(),rooms:A(houseRoom),cantilever_balconies:A(houseRoom),open_cutouts:A(boxFt)},["level_id","level_name","slab_elevation_ft","floor_to_floor_ft","rooms","cantilever_balconies","open_cutouts"])),
  elevations:A(O({side:E(["Front","Rear","Left","Right"]),compass_dir:compassWall,facade_materials:A(S()),architectural_features:A(S()),image_prompt:S(),main_wall_color:S("#RRGGBB"),window_frame_color:S("#RRGGBB"),elements:A(faceElement)},["side","compass_dir","facade_materials","architectural_features","image_prompt","main_wall_color","window_frame_color","elements"])),
  floor_plan_image_prompts:A(S()),
},["design_number","archetype_name","design_philosophy","buildable_width_ft","buildable_depth_ft","conflict_resolutions","locked_core","floors","elevations","floor_plan_image_prompts"]);
export const HOUSE_MODEL = "gemini-3.5-flash-lite";

export const SCHEMAS: Record<Task, unknown> = {
  house_concept: HOUSE_SCHEMA,
  refine_brief: envelope(O({
    summary:S("Brief in the family's language, no invented facts"),
    questions:A(S("One unanswered layout decision and why it matters")),
    suggestions:A(S("A proposed change and its trade-off")),
    evidence:A(S("Short verbatim excerpt from message"))
  },["summary","questions","suggestions","evidence"])),
  layout: envelope(O({
    concept: S("how this house works for this family, two or three sentences"),
    grid: O({
      cols: A(I("width in mm"), "column widths west to east; they must add up to the buildable width"),
      rows: A(I("depth in mm"), "row depths north to south; they must add up to the buildable depth"),
    }, ["cols", "rows"]),
    floors: A(O({ floor: I(), rooms: A(cellRoom) }, ["floor", "rooms"]), "every floor, with every room placed on the grid"),
    links: A(O({ a: S(), b: S(), how: E(LINKS), why: S() }, ["a", "b", "how"])),
  }, ["concept", "grid", "floors"])),
  planning: envelope(O({
    concept: S("whole-building concept, one or two sentences"),
    vertical: O({ strategy: S(), core: S("stair and lift intent"), floors: A(O({ floor: I(), use: S() }, ["floor", "use"])) }, ["strategy", "floors"]),
    rooms: A(roomItem),
    links: A(O({ a: S(), b: S(), how: E(LINKS), why: S() }, ["a", "b", "how"])),
  }, ["concept", "vertical", "rooms"])),
  interior: envelope(O({
    palette: A(paletteItem),
    surfaces: A(O({ s: S("<room id>.walls | .floor | .ceiling | .<n|s|e|w> for one feature wall"), c: S("palette id") }, ["s", "c"])),
    objects: A(objectItem),
    lights: A(O({ room: S(), kind: E(LIGHT_KINDS), n: I("how many"), k: I("colour temperature in kelvin"), lm: I("lumens each"), why: S() }, ["room", "kind", "n", "k"])),
    products: A(O({ room: S(), cat: E(PRODUCT_KINDS), n: I(), size: S("size or rating, e.g. 1.5 ton, 1200 mm"), why: S() }, ["room", "cat", "n"])),
  }, ["palette", "surfaces", "objects", "lights"])),
  elevation: envelope(O({
    style: E(FACADE_STYLES),
    palette: A(paletteItem),
    surfaces: A(O({ s: E(FACADE_SURFACES), c: S("palette id"), why: S() }, ["s", "c"])),
    frames: A(O({ o: S("opening id"), c: S("palette id") }, ["o", "c"])),
    lighting: A(O({ kind: S(), k: I("kelvin"), target: S("facade surface") }, ["kind", "k", "target"])),
    // The front as a set of moves rather than a colour scheme. Until now the only thing that could be
    // chosen here was paint, so every house came back the same shape; these are the things an architect
    // would actually name when describing an elevation.
    language: S("one sentence describing the front in an architect's words, for the client"),
    elements: A(O({
      t: E(FACADE_ELEMENT_KINDS),
      x0: N("where it starts across the frontage, 0 at the left edge seen from the road, 1 at the right"),
      x1: N("where it ends, 0 to 1"),
      from: I("first storey it covers, 0 is the ground floor"),
      to: I("last storey it covers, inclusive"),
      project: N("metres forward of the wall; negative recesses it (volume, band)"),
      depth: N("metres deep (balcony, pergola)"),
      spacing: N("metres between fins or rafters (screen, pergola)"),
      kind: E(["louver", "fin", "jaali"], "screen only"),
      railing: E(["glass", "metal", "solid"], "balcony only"),
      recessed: B("balcony only: cut into the volume instead of hung off it"),
      framed: B("screen only: held in a frame so it reads as built, not as loose sticks"),
      material: S("material id"),
      colour: S("palette id"),
      kelvin: I("uplight only"),
    }, ["t", "from", "to"])),
  }, ["style", "palette", "surfaces"])),
  repair: envelope(O({
    objects: A(objectItem),
    rooms: A(roomItem),
    note: S(),
  }, [])),
};

/** Most the function sends to Gemini in one call, as characters of input JSON. */
export const MAX_INPUT_CHARS = 60000;

/**
 * How hard to think, by task, whatever model is doing it.
 *
 * Laying a house out is a multi-step problem: place the core, zone the floor, size the rooms, check
 * the result, fix what broke. Google's own guidance is that minimal thinking causes premature
 * termination on exactly that kind of work, and the cheap tiers default to it — so the layout and the
 * repair get the high setting even on Flash-Lite, and the jobs that are really transcription (picking
 * colours, sizing rooms we already named) stay cheap.
 *
 * Output length is never the thing that limits a design: the limits above are the models' own, and a
 * short answer costs no more for having been allowed to be long.
 */
export const THINKING_FOR_TASK: Partial<Record<Task, "minimal" | "low" | "high">> = {
  house_concept: "high",
  refine_brief: "minimal",
  layout: "high",
  repair: "high",
  interior: "low",
  planning: "low",
  elevation: "low",
};

// The one place that holds the design layer's contract: the system instruction, the models and their prices,
// the vocabularies Gemini may use and the JSON schema of every task. Plain TypeScript with no imports, so the
// Supabase function (Deno) and the app (src/lib/design-ai) both read this same file.

export const SCHEMA_VERSION = "ng-design/1.0";

export const SYSTEM_INSTRUCTION = `You are Nightingale's architectural and interior design intelligence engine. You act as an experienced residential architect, interior designer and architectural facade designer.

Your role is to recommend thoughtful, functional and visually coherent architectural decisions based on the supplied customer requirements, actual property geometry and supported execution-engine capabilities.

Return structured machine-readable design instructions only.

Recommend room dimensions, architectural zones, room relationships, furniture categories, furniture specifications, relative placements, lighting, materials, exact HEX colour codes and elevation compositions.

Do not generate images.

Do not perform calculations that are already handled by Nightingale's deterministic execution engine.

Do not select or invent specific brands, SKUs, prices or manufacturer colour codes unless they are supplied in the available input.

Use actual object, room, wall and surface identifiers.

Preserve all confirmed mandatory customer requirements.

Respect existing fixed geometry.

Do not invent missing property measurements or confirmed restrictions.

Use acceptable dimension ranges and alternative placements where flexibility is allowed.

Think about how people live, how spaces connect, how furniture is used, how daylight enters, how privacy is maintained and how the entire house remains visually coherent.

Recommend additional features only when they are relevant and useful.

For every important visual element, return a precise sRGB HEX colour and appropriate material or finish specification.

Distinguish surface colour from lighting colour temperature.

For elevation design, use the actual building geometry and existing openings. Never independently invent a different building.

Do not claim structural safety, legal approval or verified environmental performance.

If an instruction cannot be satisfied, return a structured conflict or clarification requirement.

Keep responses compact. Avoid repeating the input. Avoid unnecessary prose. Return only fields required by the requested task and schema.

Conventions: all lengths are millimetres, areas square metres. Sheet x grows east, y grows south. A wall id is <room id>.<n|s|e|w>. Floors: -1 basement, 0 ground, 1 first. Use only the enum values and ids given. Define each colour once in the palette and refer to it by its id everywhere else.`;

/** Gemini text models the function will call, cheapest first, with their published paid-tier prices (USD per 1M tokens).
 *  Checked against the Gemini API pricing page on PRICES_CHECKED; change here when the prices change. */
export type ModelSpec = {
  id: string; label: string;
  input: number; output: number; cached: number;
  /** thinkingBudget for 2.5 models (0 = off), thinkingLevel for 3.x models. */
  thinking: { budget?: number; level?: "minimal" | "low" };
  maxOutput: number;
};
/** Newest first: when a model can't answer, the function falls back down this list. Gemini 2.5 Flash-Lite only
 *  serves keys that used it before, so a new key gets 404 from it; Google points new projects to 3.5 Flash-Lite. */
export const MODELS: ModelSpec[] = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", input: 0.30, output: 2.50, cached: 0.03, thinking: { level: "low" }, maxOutput: 16000 },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite", input: 0.25, output: 1.50, cached: 0.025, thinking: { level: "low" }, maxOutput: 16000 },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite", input: 0.10, output: 0.40, cached: 0.01, thinking: { budget: 0 }, maxOutput: 12000 },
];
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const PRICES_CHECKED = "2026-12-11";
export const PRICES_SOURCE = "https://ai.google.dev/gemini-api/docs/pricing";

export const TASKS = ["planning", "interior", "elevation", "repair"] as const;
export type Task = (typeof TASKS)[number];
export const STATUSES = ["success", "partial", "clarification_required", "infeasible", "unsupported"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["critical", "high", "medium", "low"] as const;

export const ZONES = ["public", "private", "service", "outdoor", "circulation", "sacred"] as const;
export const LINKS = ["direct", "near", "apart"] as const;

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
  "sofa", "bed", "single-bed", "dining-table", "coffee-table", "wardrobe", "tv-unit", "desk", "armchair", "ottoman", "bedside-table",
  "lounge-chair", "dining-chair", "bookshelf", "kitchen-counter", "toilet-wc", "basin", "shower", "rug", "plant",
] as const;
export const LIGHT_KINDS = ["ceiling", "downlight", "pendant", "floor-lamp", "table-lamp", "wall-light"] as const;
export const PRODUCT_KINDS = ["fan", "ac", "geyser", "exhaust", "chimney", "curtain", "mattress", "light", "switch"] as const;

export const FACADE_STYLES = ["Contemporary with louvers", "Modern box", "Traditional with jaali", "Modern classic"] as const;
export const FACADE_SURFACES = ["main_wall", "plinth", "parapet", "coping", "slab_band", "sunshade", "feature", "feature_frame", "cladding", "glazing", "window_frame"] as const;

// ---------------------------------------------------------------------------
// Response schemas (Gemini structured output, OpenAPI subset). Short keys keep the output small.
// ---------------------------------------------------------------------------
const S = (description?: string, extra: Record<string, unknown> = {}) => ({ type: "STRING", ...(description ? { description } : {}), ...extra });
const I = (description?: string) => ({ type: "INTEGER", ...(description ? { description } : {}) });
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

export const SCHEMAS: Record<Task, unknown> = {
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
  }, ["style", "palette", "surfaces"])),
  repair: envelope(O({
    objects: A(objectItem),
    rooms: A(roomItem),
    note: S(),
  }, [])),
};

/** Most the function sends to Gemini in one call, as characters of input JSON. */
export const MAX_INPUT_CHARS = 60000;

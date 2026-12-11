// Parametric furniture. One `params` object per piece drives the 3D model, the Inspect viewer,
// the shop drawing, the BOM and the cost, so they can never disagree.
// Local coordinates (mm): x = width (left → right), y = up from floor, z = depth (back -d/2 → front +d/2).

export type FurnitureKind =
  | "sofa" | "bed" | "single-bed" | "dining-table" | "coffee-table" | "wardrobe" | "tv-unit" | "desk"
  | "armchair" | "ottoman" | "bedside-table" | "lounge-chair" | "dining-chair" | "bookshelf"
  | "kitchen-counter" | "toilet-wc" | "basin" | "shower" | "rug" | "plant" | "car"
  // seating, tables and loose pieces
  | "bench" | "swing" | "side-table" | "console" | "office-chair"
  // bedroom
  | "bunk-bed" | "crib" | "dresser" | "chest-of-drawers"
  // storage and display
  | "tv" | "sideboard" | "bar-unit" | "shoe-rack" | "shelving-rack" | "tall-unit" | "altar"
  // kitchen
  | "kitchen-island" | "breakfast-counter" | "hob" | "sink" | "fridge" | "chimney" | "oven" | "dishwasher" | "microwave"
  // bath and utility
  | "vanity" | "bathtub" | "mirror" | "towel-rail" | "washing-machine" | "dryer"
  // gym
  | "treadmill" | "exercise-bike" | "weight-rack" | "gym-mirror" | "yoga-mat"
  // soft furnishing and outdoor
  | "curtain" | "outdoor-table" | "outdoor-chair";

export type ParamDef =
  | { key: string; label: string; type: "number"; min: number; max: number; step: number; unit: "mm" | "deg" | "kg/m³" | "count" }
  | { key: string; label: string; type: "enum"; options: { value: string; label: string; aliases?: string[] }[] };

export type Shape = "box" | "rbox" | "cyl" | "taper" | "cabriole" | "turned" | "sabre" | "dome" | "torus";
export type Component = {
  no: number;           // BOM item number (= balloon number)
  id: string;
  name: string;
  group: "frame" | "upholstery" | "leg" | "hardware" | "cushion" | "carcass" | "door" | "top" | "fixture";
  material: string;     // library material id or a descriptive spec
  finish?: string;
  shape: Shape;
  size: [number, number, number]; // w, h, d (mm) of one instance
  at: [number, number, number][]; // centre of each instance
  rot?: [number, number, number];  // radians
  explode: [number, number, number];
  qty?: number;          // when hardware count ≠ instances drawn (e.g. 92 nailheads drawn as a strip)
  unit?: "pcs" | "m" | "m²" | "m³" | "set";
  buildup?: { layer: string; spec: string }[];
  notes?: string;
};

// ---- Enums shared by templates ----------------------------------------------------------
const opt = (value: string, label: string, aliases: string[] = []) => ({ value, label, aliases });
export const LEG_STYLES = [opt("turned", "Turned"), opt("tapered", "Tapered"), opt("cabriole", "Cabriole", ["cabriolet", "queen anne"]), opt("block", "Block", ["square"]), opt("sabre", "Sabre", ["saber"])];
export const WOOD_SPECIES = [opt("wd-beech", "Beech"), opt("wd-mahogany", "Mahogany"), opt("wd-teak", "Teak", ["sagwan", "sagon"]), opt("wd-sheesham", "Sheesham", ["shisham", "rosewood"]), opt("wd-walnut", "Walnut"), opt("wd-oak", "Oak"), opt("wd-mango-wood", "Mango wood"), opt("wd-rubberwood", "Rubberwood")];
export const WOOD_FINISHES = [opt("natural", "Natural"), opt("antique-gold", "Antique gold", ["gold"]), opt("black-lacquer", "Black lacquer", ["black"]), opt("stained-walnut", "Stained walnut"), opt("white-wash", "White wash")];
export const METAL_FINISHES = [opt("none", "None"), opt("met-antique-brass", "Antique brass", ["antique brass", "old brass"]), opt("met-brushed-brass", "Brushed brass"), opt("met-polished-brass", "Polished brass", ["brass"]), opt("met-chrome", "Chrome", ["crome"]), opt("met-matte-black", "Matte black", ["black"]), opt("met-nickel", "Nickel"), opt("met-antique-gold", "Antique gold")];
export const FABRICS = [
  opt("fab-boucle-ivory", "Ivory bouclé", ["boucle", "bouclé", "ivory boucle"]), opt("fab-boucle-charcoal", "Charcoal bouclé"), opt("fab-velvet-emerald", "Emerald velvet", ["green velvet"]),
  opt("fab-velvet-charcoal", "Charcoal velvet", ["black velvet", "grey velvet"]), opt("fab-velvet-mustard", "Mustard velvet"), opt("fab-velvet-rust", "Rust velvet"),
  opt("fab-linen-ivory", "Ivory linen", ["linen"]), opt("fab-linen-charcoal", "Charcoal linen"), opt("fab-leather-rust", "Tan leather", ["leather", "tan leather"]),
  opt("fab-leather-charcoal", "Black leather"), opt("fab-chenille-ivory", "Ivory chenille", ["chenille"]), opt("fab-chenille-emerald", "Emerald chenille"),
  opt("fab-jute-weave-ivory", "Natural jute weave", ["jute"]), opt("fab-cotton-canvas-ivory", "Cotton canvas", ["canvas", "cotton"]), opt("fab-silk-blend-mustard", "Mustard silk blend", ["silk"]),
];
export const PIPING = [opt("none", "No piping"), opt("self", "Self piping", ["same fabric"]), opt("contrast-black", "Contrast black velvet", ["black piping", "contrast black"]), opt("contrast-ivory", "Contrast ivory"), opt("contrast-brass-cord", "Brass cord")];
export const TUFTING = [opt("plain", "Plain"), opt("button", "Button tufted", ["buttoned", "chesterfield"]), opt("channel", "Channel tufted", ["channel"])];
export const NAIL_SPACING = [opt("touching", "Touching", ["close", "continuous"]), opt("1-inch", "1 inch apart", ["one inch"]), opt("2-inch", "2 inch apart", ["two inch"])];
export const BOLTS = [opt("wood-screw", "Zinc-plated wood screw", ["wood screw", "screw"]), opt("m6-hex", "M6 hex socket bolt", ["m6", "m 6"]), opt("m8-hex", "M8 hex socket bolt", ["hex socket", "hex bolt", "m8", "m 8", "allen bolt"]), opt("carriage", "Carriage bolt", ["carriage"]), opt("hanger", "Hanger bolt", ["hanger"])];
export const INSERTS = [opt("threaded-insert", "Threaded insert", ["insert"]), opt("cam-lock", "Cam lock"), opt("none", "None")];
export const GLIDES = [opt("nylon", "Black nylon glide", ["nylon"]), opt("felt", "Felt glide", ["felt"]), opt("castor", "Castor", ["castors", "wheels"])];
export const SPRINGS = [opt("pocket", "Pocket springs", ["pocket"]), opt("serpentine", "Serpentine (zig-zag) springs", ["zigzag", "serpentine"]), opt("webbing", "Elastic webbing only", ["webbing"])];
export const WRAPS = [opt("dacron", "Dacron wrap", ["dacron", "fibre wrap"]), opt("none", "No wrap")];
export const MATTRESS = [opt("single", "Single 914 × 1905", ["single"]), opt("queen", "Queen 1524 × 1981", ["queen"]), opt("king", "King 1829 × 1981", ["king"])];
export const ARM_STYLES = [opt("track", "Track arm", ["square arm"]), opt("rolled", "Rolled arm", ["roll arm"]), opt("slope", "Slope arm")];

const N = (key: string, label: string, min: number, max: number, step: number, unit: "mm" | "deg" | "kg/m³" | "count" = "mm"): ParamDef => ({ key, label, type: "number", min, max, step, unit });
const E = (key: string, label: string, options: { value: string; label: string; aliases?: string[] }[]): ParamDef => ({ key, label, type: "enum", options });

const UPHOLSTERY_PARAMS: ParamDef[] = [
  E("fabric", "Fabric", FABRICS), E("piping", "Piping / welt", PIPING), E("tufting", "Tufting", TUFTING),
  N("seatFoamDensity", "Seat foam density", 28, 50, 2, "kg/m³"), N("seatFoam", "Seat foam thickness", 25, 150, 5),
  N("backFoamDensity", "Back foam density", 20, 40, 2, "kg/m³"), E("wrap", "Wrap", WRAPS), E("springs", "Springs", SPRINGS),
  N("baseBoard", "Base board (plywood)", 9, 18, 3),
];
const NAILHEAD_PARAMS: ParamDef[] = [E("nailheadFinish", "Nailhead finish", METAL_FINISHES), E("nailheadSpacing", "Nailhead spacing", NAIL_SPACING), N("nailheadSize", "Nailhead size", 8, 16, 1)];
const LEG_PARAMS: ParamDef[] = [E("legStyle", "Leg style", LEG_STYLES), N("legHeight", "Leg height", 80, 400, 10), E("legCollar", "Leg collar", METAL_FINISHES), E("legBolt", "Leg fixing bolt", BOLTS), E("insert", "Insert", INSERTS), E("glides", "Glides", GLIDES)];
const FRAME_PARAMS: ParamDef[] = [E("frameWood", "Frame wood", WOOD_SPECIES), E("frameFinish", "Frame finish", WOOD_FINISHES)];

export type TemplateId = "armchair" | "ottoman" | "bed" | "bedside" | "sofa" | "lounge" | "table" | "storage" | "simple";

export type CatalogItem = {
  name: string; code?: string; w: number; h: number; height: number; color: string; aliases: string[];
  placement: "wall" | "centre" | "corner" | "free"; template: TemplateId; labourHours?: Partial<Record<"carpentry" | "upholstery" | "polish", number>>;
  /** mm above the floor for a piece that hangs on the wall (a TV, a mirror, a chimney). Floor-standing when absent. */
  mount?: number;
  /** A bought appliance, not joinery: it is drawn and scheduled, and priced from the product list, never as carpentry. */
  appliance?: boolean;
};

export const FURNITURE_CATALOG: Record<FurnitureKind, CatalogItem> = {
  armchair: { name: "Carved armchair", code: "FT-CH-01", w: 760, h: 820, height: 980, color: "#C9B79C", aliases: ["armchair", "arm chair", "accent chair"], placement: "corner", template: "armchair", labourHours: { carpentry: 14, upholstery: 10, polish: 6 } },
  ottoman: { name: "Bench ottoman", code: "FT-OT-01", w: 1600, h: 420, height: 450, color: "#EFE8DA", aliases: ["ottoman", "bench", "bench ottoman", "pouf"], placement: "free", template: "ottoman", labourHours: { carpentry: 8, upholstery: 7, polish: 3 } },
  bed: { name: "Upholstered queen bed", code: "FT-BD-01", w: 1700, h: 2150, height: 1200, color: "#8C8F96", aliases: ["bed", "queen bed", "double bed", "palang"], placement: "wall", template: "bed", labourHours: { carpentry: 16, upholstery: 9, polish: 4 } },
  "single-bed": { name: "Single bed", code: "FT-BD-02", w: 1000, h: 2050, height: 1000, color: "#8C8F96", aliases: ["single bed", "kids bed"], placement: "wall", template: "bed", labourHours: { carpentry: 10, upholstery: 5, polish: 3 } },
  "bedside-table": { name: "Bedside table", code: "FT-BS-01", w: 500, h: 420, height: 550, color: "#7A4E2E", aliases: ["bedside", "bedside table", "night stand", "nightstand", "side table"], placement: "wall", template: "bedside", labourHours: { carpentry: 6, polish: 3 } },
  sofa: { name: "Sofa (3-seater)", code: "FT-SF-01", w: 2200, h: 920, height: 820, color: "#B9A58A", aliases: ["sofa", "couch", "settee"], placement: "wall", template: "sofa", labourHours: { carpentry: 18, upholstery: 16, polish: 4 } },
  "lounge-chair": { name: "Lounge chair", code: "FT-LC-01", w: 820, h: 900, height: 800, color: "#A68A64", aliases: ["lounge chair", "easy chair", "recliner"], placement: "corner", template: "lounge", labourHours: { carpentry: 10, upholstery: 7, polish: 4 } },
  "dining-table": { name: "Dining table (6)", code: "FT-DT-01", w: 1800, h: 900, height: 750, color: "#6B4A33", aliases: ["dining table", "dining set", "table"], placement: "centre", template: "table", labourHours: { carpentry: 12, polish: 6 } },
  "coffee-table": { name: "Coffee table", code: "FT-CT-01", w: 1100, h: 600, height: 420, color: "#6B4A33", aliases: ["coffee table", "center table", "centre table"], placement: "centre", template: "table", labourHours: { carpentry: 6, polish: 4 } },
  "dining-chair": { name: "Dining chair", code: "FT-DC-01", w: 460, h: 520, height: 900, color: "#7A4E2E", aliases: ["dining chair", "chair"], placement: "free", template: "simple", labourHours: { carpentry: 5, upholstery: 2, polish: 2 } },
  desk: { name: "Study desk", code: "FT-DK-01", w: 1200, h: 600, height: 750, color: "#9A6A3A", aliases: ["desk", "study table", "study desk", "work desk"], placement: "wall", template: "table", labourHours: { carpentry: 8, polish: 4 } },
  wardrobe: { name: "Wardrobe", code: "FT-WD-01", w: 1800, h: 600, height: 2100, color: "#7A6B5A", aliases: ["wardrobe", "almirah", "closet", "cupboard"], placement: "wall", template: "storage", labourHours: { carpentry: 24, polish: 8 } },
  "tv-unit": { name: "TV unit", code: "FT-TV-01", w: 1800, h: 450, height: 500, color: "#3A3D42", aliases: ["tv unit", "tv", "television", "tv cabinet"], placement: "wall", template: "storage", labourHours: { carpentry: 10, polish: 4 } },
  bookshelf: { name: "Bookshelf", code: "FT-BK-01", w: 900, h: 350, height: 1800, color: "#8A6E5A", aliases: ["bookshelf", "book shelf", "shelf", "bookcase"], placement: "wall", template: "storage", labourHours: { carpentry: 10, polish: 4 } },
  "kitchen-counter": { name: "Kitchen counter", code: "FT-KC-01", w: 2400, h: 600, height: 900, color: "#D9D4CB", aliases: ["counter", "kitchen counter", "platform", "kitchen platform"], placement: "wall", template: "storage", labourHours: { carpentry: 16 } },
  "toilet-wc": { name: "WC", w: 400, h: 650, height: 780, color: "#F4F4F2", aliases: ["wc", "commode", "toilet seat"], placement: "wall", template: "simple" },
  basin: { name: "Wash basin", w: 550, h: 450, height: 850, color: "#F4F4F2", aliases: ["basin", "sink", "wash basin"], placement: "wall", template: "simple" },
  shower: { name: "Shower area", w: 900, h: 900, height: 2000, color: "#BFD3DB", aliases: ["shower"], placement: "corner", template: "simple" },
  rug: { name: "Rug", w: 1829, h: 2743, height: 10, color: "#A2553D", aliases: ["rug", "carpet", "dhurrie", "durrie", "tapestry"], placement: "centre", template: "simple" },
  plant: { name: "Planter", w: 450, h: 450, height: 1100, color: "#4F7A3A", aliases: ["plant", "planter", "pot"], placement: "corner", template: "simple" },
  car: { name: "Car", w: 1800, h: 4400, height: 1500, color: "#C8CCD2", aliases: ["car", "gaadi"], placement: "centre", template: "simple" },

  // ---- seating, tables and loose pieces ----
  bench: { name: "Bench", code: "FT-BN-01", w: 1400, h: 400, height: 450, color: "#8A6E5A", aliases: ["bench", "entrance bench", "shoe bench"], placement: "wall", template: "table", labourHours: { carpentry: 6, polish: 3 } },
  swing: { name: "Swing (jhula)", code: "FT-SW-01", w: 1500, h: 700, height: 1900, color: "#6B4A33", aliases: ["swing", "jhula", "jhoola", "oonjal"], placement: "free", template: "simple", labourHours: { carpentry: 14, polish: 6 } },
  "side-table": { name: "Side table", code: "FT-ST-01", w: 450, h: 450, height: 550, color: "#7A4E2E", aliases: ["side table", "end table", "lamp table"], placement: "free", template: "table", labourHours: { carpentry: 4, polish: 2 } },
  console: { name: "Console table", code: "FT-CN-01", w: 1200, h: 350, height: 800, color: "#7A4E2E", aliases: ["console", "console table", "entrance table"], placement: "wall", template: "table", labourHours: { carpentry: 6, polish: 3 } },
  "office-chair": { name: "Study chair", code: "FT-OC-01", w: 600, h: 600, height: 1050, color: "#3A3D42", aliases: ["office chair", "study chair", "desk chair", "revolving chair"], placement: "free", template: "simple" },

  // ---- bedroom ----
  "bunk-bed": { name: "Bunk bed", code: "FT-BD-03", w: 1000, h: 2050, height: 1700, color: "#8C8F96", aliases: ["bunk bed", "bunk", "double decker bed"], placement: "wall", template: "bed", labourHours: { carpentry: 16, polish: 5 } },
  crib: { name: "Cot (baby)", code: "FT-CR-01", w: 700, h: 1300, height: 950, color: "#E6DCCB", aliases: ["crib", "cot", "baby cot", "cradle"], placement: "wall", template: "simple", labourHours: { carpentry: 8, polish: 3 } },
  dresser: { name: "Dressing table", code: "FT-DR-01", w: 1200, h: 450, height: 750, color: "#8A6E5A", aliases: ["dresser", "dressing table", "vanity table", "makeup table"], placement: "wall", template: "table", labourHours: { carpentry: 10, polish: 5 } },
  "chest-of-drawers": { name: "Chest of drawers", code: "FT-CD-01", w: 900, h: 500, height: 900, color: "#7A6B5A", aliases: ["chest of drawers", "drawer unit", "dresser chest"], placement: "wall", template: "storage", labourHours: { carpentry: 12, polish: 5 } },

  // ---- storage and display ----
  tv: { name: "Television", w: 1300, h: 80, height: 750, color: "#17191C", aliases: ["tv", "television", "screen", "led tv"], placement: "wall", template: "simple", mount: 900, appliance: true },
  sideboard: { name: "Crockery unit", code: "FT-SB-01", w: 1500, h: 450, height: 900, color: "#7A6B5A", aliases: ["sideboard", "crockery unit", "buffet", "display unit"], placement: "wall", template: "storage", labourHours: { carpentry: 14, polish: 6 } },
  "bar-unit": { name: "Bar unit", code: "FT-BR-01", w: 1200, h: 500, height: 1800, color: "#5A4636", aliases: ["bar", "bar unit", "bar cabinet"], placement: "wall", template: "storage", labourHours: { carpentry: 14, polish: 6 } },
  "shoe-rack": { name: "Shoe rack", code: "FT-SR-01", w: 900, h: 350, height: 900, color: "#7A6B5A", aliases: ["shoe rack", "shoe cabinet", "shoe storage"], placement: "wall", template: "storage", labourHours: { carpentry: 8, polish: 3 } },
  "shelving-rack": { name: "Storage rack", code: "FT-SH-01", w: 1200, h: 450, height: 1950, color: "#8A8275", aliases: ["rack", "storage rack", "shelving", "store shelf"], placement: "wall", template: "storage", labourHours: { carpentry: 8 } },
  "tall-unit": { name: "Tall unit", code: "FT-TU-01", w: 900, h: 600, height: 2100, color: "#D9D4CB", aliases: ["tall unit", "pantry unit", "larder", "larder unit"], placement: "wall", template: "storage", labourHours: { carpentry: 18, polish: 6 } },
  altar: { name: "Mandir unit", code: "FT-MN-01", w: 900, h: 500, height: 1800, color: "#C9A227", aliases: ["altar", "mandir", "mandir unit", "temple", "puja unit", "pooja unit"], placement: "wall", template: "storage", labourHours: { carpentry: 16, polish: 10 } },

  // ---- kitchen ----
  "kitchen-island": { name: "Kitchen island", code: "FT-KI-01", w: 1800, h: 900, height: 900, color: "#D9D4CB", aliases: ["island", "kitchen island"], placement: "centre", template: "table", labourHours: { carpentry: 14 } },
  "breakfast-counter": { name: "Breakfast counter", code: "FT-BC-01", w: 1500, h: 600, height: 1050, color: "#D9D4CB", aliases: ["breakfast counter", "breakfast bar", "counter seating"], placement: "wall", template: "table", labourHours: { carpentry: 10 } },
  hob: { name: "Hob and burner", w: 760, h: 520, height: 920, color: "#2B2D31", aliases: ["hob", "stove", "gas stove", "cooktop", "burner"], placement: "wall", template: "simple", appliance: true },
  sink: { name: "Kitchen sink", w: 600, h: 500, height: 900, color: "#C7CBCF", aliases: ["kitchen sink", "sink"], placement: "wall", template: "simple", appliance: true },
  fridge: { name: "Refrigerator", w: 700, h: 700, height: 1800, color: "#D5D8DC", aliases: ["fridge", "refrigerator", "freezer"], placement: "wall", template: "simple", appliance: true },
  chimney: { name: "Chimney", w: 900, h: 500, height: 600, color: "#2B2D31", aliases: ["chimney", "hood", "extractor"], placement: "wall", template: "simple", mount: 1500, appliance: true },
  oven: { name: "Built-in oven", w: 600, h: 550, height: 600, color: "#2B2D31", aliases: ["oven", "built in oven", "microwave oven"], placement: "wall", template: "simple", appliance: true },
  dishwasher: { name: "Dishwasher", w: 600, h: 600, height: 850, color: "#D5D8DC", aliases: ["dishwasher", "dish washer"], placement: "wall", template: "simple", appliance: true },
  microwave: { name: "Microwave", w: 500, h: 400, height: 300, color: "#2B2D31", aliases: ["microwave"], placement: "wall", template: "simple", mount: 1400, appliance: true },

  // ---- bath and utility ----
  vanity: { name: "Basin counter", code: "FT-VN-01", w: 1200, h: 550, height: 850, color: "#CFC8BC", aliases: ["vanity", "basin counter", "wash counter", "basin cabinet"], placement: "wall", template: "storage", labourHours: { carpentry: 10, polish: 4 } },
  bathtub: { name: "Bathtub", w: 1700, h: 750, height: 550, color: "#F4F4F2", aliases: ["bathtub", "tub", "bath"], placement: "wall", template: "simple", appliance: true },
  mirror: { name: "Mirror", w: 900, h: 40, height: 1000, color: "#CBD6DB", aliases: ["mirror", "wall mirror", "bathroom mirror"], placement: "wall", template: "simple", mount: 1000 },
  "towel-rail": { name: "Towel rail", w: 600, h: 60, height: 60, color: "#C9CCD0", aliases: ["towel rail", "towel rod", "towel bar"], placement: "wall", template: "simple", mount: 1100 },
  "washing-machine": { name: "Washing machine", w: 600, h: 600, height: 850, color: "#D5D8DC", aliases: ["washing machine", "washer"], placement: "wall", template: "simple", appliance: true },
  dryer: { name: "Dryer", w: 600, h: 600, height: 850, color: "#D5D8DC", aliases: ["dryer", "tumble dryer"], placement: "wall", template: "simple", appliance: true },

  // ---- gym ----
  treadmill: { name: "Treadmill", w: 900, h: 1900, height: 1400, color: "#2E3238", aliases: ["treadmill", "running machine"], placement: "wall", template: "simple", appliance: true },
  "exercise-bike": { name: "Exercise bike", w: 600, h: 1100, height: 1300, color: "#2E3238", aliases: ["exercise bike", "cycle", "spin bike", "cross trainer"], placement: "free", template: "simple", appliance: true },
  "weight-rack": { name: "Weight rack", w: 1800, h: 600, height: 1800, color: "#3A3D42", aliases: ["weight rack", "dumbbell rack", "weights", "free weights"], placement: "wall", template: "simple", appliance: true },
  "gym-mirror": { name: "Mirror wall", w: 2400, h: 50, height: 1800, color: "#CBD6DB", aliases: ["gym mirror", "mirror wall", "full length mirror"], placement: "wall", template: "simple", mount: 300 },
  "yoga-mat": { name: "Yoga mat", w: 700, h: 1800, height: 15, color: "#6E8F7A", aliases: ["yoga mat", "mat", "exercise mat"], placement: "centre", template: "simple" },

  // ---- soft furnishing and outdoor ----
  curtain: { name: "Curtains", w: 1800, h: 120, height: 2400, color: "#D8CFBE", aliases: ["curtain", "curtains", "drapes", "blinds"], placement: "wall", template: "simple", mount: 300 },
  "outdoor-table": { name: "Outdoor table", code: "FT-OT-02", w: 900, h: 900, height: 740, color: "#6E6256", aliases: ["outdoor table", "garden table", "patio table"], placement: "centre", template: "table", labourHours: { carpentry: 6, polish: 3 } },
  "outdoor-chair": { name: "Outdoor chair", w: 550, h: 550, height: 850, color: "#6E6256", aliases: ["outdoor chair", "garden chair", "patio chair"], placement: "free", template: "simple" },
};

export const PARAM_SCHEMA: Record<TemplateId, ParamDef[]> = {
  armchair: [N("width", "Overall width", 600, 1000, 10), N("depth", "Overall depth", 650, 1000, 10), N("height", "Overall height", 800, 1200, 10),
    N("seatHeight", "Seat height", 380, 500, 5), N("armHeight", "Arm height", 550, 750, 5), N("backPitch", "Back pitch", 95, 115, 1, "deg"), N("cushionThickness", "Cushion thickness", 60, 180, 5),
    ...FRAME_PARAMS, ...LEG_PARAMS, ...UPHOLSTERY_PARAMS, ...NAILHEAD_PARAMS],
  ottoman: [N("width", "Overall width", 600, 2200, 10), N("depth", "Overall depth", 350, 700, 10), N("height", "Overall height", 380, 520, 5), N("cushions", "Cushions", 1, 4, 1, "count"),
    ...FRAME_PARAMS, ...LEG_PARAMS, ...UPHOLSTERY_PARAMS, ...NAILHEAD_PARAMS],
  bed: [E("mattress", "Mattress size", MATTRESS), N("headboardHeight", "Headboard height", 900, 1600, 10), E("tufting", "Headboard tufting", TUFTING),
    N("legHeight", "Leg height", 80, 300, 10), E("legStyle", "Leg style", LEG_STYLES), E("storage", "Storage", [opt("none", "None"), opt("hydraulic", "Hydraulic lift", ["hydraulic"]), opt("drawers", "Drawers")]),
    ...FRAME_PARAMS, E("fabric", "Fabric", FABRICS), E("piping", "Piping / welt", PIPING), E("glides", "Glides", GLIDES)],
  bedside: [N("width", "Width", 350, 700, 10), N("depth", "Depth", 300, 550, 10), N("height", "Height", 400, 700, 10), N("drawers", "Drawers", 1, 3, 1, "count"),
    ...FRAME_PARAMS, E("handle", "Handle finish", METAL_FINISHES), E("legStyle", "Leg style", LEG_STYLES), N("legHeight", "Leg height", 0, 250, 10)],
  sofa: [N("width", "Overall width", 1500, 3200, 10), N("depth", "Overall depth", 750, 1100, 10), N("height", "Overall height", 700, 1000, 10), N("seats", "Seats", 2, 4, 1, "count"),
    N("seatHeight", "Seat height", 380, 480, 5), N("armHeight", "Arm height", 550, 720, 5), E("armStyle", "Arm style", ARM_STYLES), N("cushionThickness", "Cushion thickness", 80, 200, 5),
    ...FRAME_PARAMS, ...LEG_PARAMS, ...UPHOLSTERY_PARAMS],
  lounge: [N("width", "Overall width", 650, 1000, 10), N("depth", "Overall depth", 750, 1100, 10), N("height", "Overall height", 650, 1000, 10), N("recline", "Recline", 100, 130, 1, "deg"),
    N("seatHeight", "Seat height", 330, 450, 5), ...FRAME_PARAMS, ...LEG_PARAMS, ...UPHOLSTERY_PARAMS],
  table: [N("width", "Width", 400, 3000, 10), N("depth", "Depth", 400, 1200, 10), N("height", "Height", 350, 800, 5), N("topThickness", "Top thickness", 18, 60, 1),
    E("top", "Top", [opt("wd-teak", "Teak top"), opt("wd-walnut", "Walnut top"), opt("st-carrara-marble", "Marble top", ["marble"]), opt("st-black-galaxy-granite", "Granite top", ["granite"]), opt("wd-oak", "Oak top")]),
    ...FRAME_PARAMS, E("legStyle", "Leg style", LEG_STYLES)],
  storage: [N("width", "Width", 400, 3600, 10), N("depth", "Depth", 300, 700, 10), N("height", "Height", 400, 2700, 10), N("shutters", "Shutters", 0, 6, 1, "count"),
    E("carcass", "Carcass", [opt("wd-plywood-12-mm", "Plywood"), opt("wd-mdf-18-mm", "MDF")]), E("shutter", "Shutter finish", [opt("laminate", "Laminate"), opt("veneer", "Veneer"), opt("lacquer", "Lacquer"), opt("glass", "Glass")]),
    ...FRAME_PARAMS, E("handle", "Handle finish", METAL_FINISHES)],
  simple: [N("width", "Width", 200, 6000, 10), N("depth", "Depth", 200, 6000, 10), N("height", "Height", 5, 2500, 5)],
};

export const schemaFor = (kind: FurnitureKind) => PARAM_SCHEMA[FURNITURE_CATALOG[kind].template];
export const paramDef = (kind: FurnitureKind, key: string) => schemaFor(kind).find((p) => p.key === key);

export function defaultParams(kind: FurnitureKind, w?: number, d?: number): Record<string, number | string> {
  const c = FURNITURE_CATALOG[kind];
  const base: Record<string, number | string> = { width: w ?? c.w, depth: d ?? c.h, height: c.height };
  const up = { fabric: "fab-boucle-ivory", piping: "self", tufting: "plain", seatFoamDensity: 40, seatFoam: 50, backFoamDensity: 30, wrap: "dacron", springs: "pocket", baseBoard: 12 };
  const nails = { nailheadFinish: "met-chrome", nailheadSpacing: "touching", nailheadSize: 11 };
  const legs = { legStyle: "tapered", legHeight: 150, legCollar: "none", legBolt: "wood-screw", insert: "threaded-insert", glides: "nylon" };
  const frame = { frameWood: "wd-beech", frameFinish: "natural" };
  switch (c.template) {
    case "armchair": return { ...base, seatHeight: 450, armHeight: 640, backPitch: 102, cushionThickness: 100, ...frame, frameFinish: "antique-gold", ...legs, legStyle: "cabriole", legHeight: 300, ...up, ...nails };
    case "ottoman": return { ...base, cushions: 3, ...frame, frameFinish: "stained-walnut", ...legs, legStyle: "turned", legHeight: 300, legCollar: "met-brushed-brass", ...up, ...nails, nailheadFinish: "met-antique-brass" };
    case "bed": return { mattress: kind === "single-bed" ? "single" : "queen", headboardHeight: 1200, tufting: "channel", legHeight: 150, legStyle: "block", storage: "none", ...frame, frameWood: "wd-sheesham", fabric: "fab-velvet-charcoal", piping: "self", glides: "felt" };
    case "bedside": return { ...base, drawers: 2, ...frame, frameWood: "wd-sheesham", handle: "met-brushed-brass", legStyle: "tapered", legHeight: 120 };
    case "sofa": return { ...base, seats: 3, seatHeight: 430, armHeight: 620, armStyle: "track", cushionThickness: 140, ...frame, ...legs, legHeight: 120, ...up, fabric: "fab-linen-ivory" };
    case "lounge": return { ...base, recline: 112, seatHeight: 380, ...frame, frameWood: "wd-teak", ...legs, legStyle: "sabre", legHeight: 220, ...up, fabric: "fab-leather-rust" };
    case "table": return { ...base, topThickness: kind === "dining-table" ? 40 : 30, top: kind === "dining-table" ? "wd-teak" : "st-carrara-marble", ...frame, frameWood: "wd-teak", legStyle: "tapered" };
    case "storage": return { ...base, shutters: kind === "wardrobe" ? 3 : kind === "tv-unit" ? 2 : kind === "kitchen-counter" ? 4 : 0, carcass: "wd-plywood-12-mm", shutter: "laminate", ...frame, handle: "met-matte-black" };
    default: return { ...base };
  }
}

// ---- Geometry builders -----------------------------------------------------------------
const num = (p: Record<string, number | string>, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);
const str = (p: Record<string, number | string>, k: string, d: string) => (typeof p[k] === "string" ? (p[k] as string) : d);
const pitchOf = (spacing: string, size: number) => (spacing === "touching" ? size : spacing === "1-inch" ? 25.4 : 50.8);
const legShape = (s: string): Shape => (s === "cabriole" ? "cabriole" : s === "turned" ? "turned" : s === "sabre" ? "sabre" : s === "block" ? "box" : "taper");
const boltLabel = (v: string) => BOLTS.find((b) => b.value === v)?.label ?? v;
const labelOf = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v;

function legs(p: Record<string, number | string>, w: number, d: number, startNo: number, inset = 40): Component[] {
  const lh = num(p, "legHeight", 150), style = str(p, "legStyle", "tapered");
  const x = w / 2 - inset, z = d / 2 - inset;
  const out: Component[] = [
    { no: startNo, id: "legs-front", name: `Front legs · ${labelOf(LEG_STYLES, style).toLowerCase()}`, group: "leg", material: str(p, "frameWood", "wd-beech"), finish: str(p, "frameFinish", "natural"), shape: legShape(style), size: [50, lh, 50], at: [[-x, lh / 2, z], [x, lh / 2, z]], explode: [0, -1, 0.3] },
    { no: startNo + 1, id: "legs-back", name: `Back legs · ${labelOf(LEG_STYLES, style).toLowerCase()}`, group: "leg", material: str(p, "frameWood", "wd-beech"), finish: str(p, "frameFinish", "natural"), shape: legShape(style === "cabriole" ? "sabre" : style), size: [50, lh, 50], at: [[-x, lh / 2, -z], [x, lh / 2, -z]], explode: [0, -1, -0.3] },
  ];
  const collar = str(p, "legCollar", "none");
  if (collar !== "none") out.push({ no: startNo + 2, id: "collars", name: "Leg collars", group: "hardware", material: collar, shape: "cyl", size: [58, 40, 58], at: [[-x, 20, z], [x, 20, z], [-x, 20, -z], [x, 20, -z]], explode: [0, -1.4, 0] });
  out.push({ no: startNo + 3, id: "bolts", name: `Leg fixing · ${boltLabel(str(p, "legBolt", "wood-screw"))} + ${labelOf(INSERTS, str(p, "insert", "threaded-insert")).toLowerCase()}`, group: "hardware", material: "met-zinc-plated", shape: "cyl", size: [8, 60, 8], at: [[-x, lh + 25, z], [x, lh + 25, z], [-x, lh + 25, -z], [x, lh + 25, -z]], explode: [0, 0.6, 0], qty: 4, notes: "One bolt + one insert per leg" });
  out.push({ no: startNo + 4, id: "glides", name: labelOf(GLIDES, str(p, "glides", "nylon")), group: "hardware", material: "met-matte-black", shape: "cyl", size: [40, 6, 40], at: [[-x, 3, z], [x, 3, z], [-x, 3, -z], [x, 3, -z]], explode: [0, -2, 0] });
  return out;
}

function seatBuildup(p: Record<string, number | string>) {
  return [
    { layer: "Top fabric", spec: labelOf(FABRICS, str(p, "fabric", "fab-boucle-ivory")) },
    { layer: "Wrap", spec: labelOf(WRAPS, str(p, "wrap", "dacron")) },
    { layer: "Foam", spec: `${num(p, "seatFoamDensity", 40)} kg/m³ · ${num(p, "seatFoam", 50)} mm` },
    { layer: "Springs", spec: labelOf(SPRINGS, str(p, "springs", "pocket")) },
    { layer: "Base", spec: `${num(p, "baseBoard", 12)} mm plywood` },
  ];
}

function nailStrip(p: Record<string, number | string>, no: number, length: number, at: [number, number, number][], rotY = 0): Component | null {
  const fin = str(p, "nailheadFinish", "none");
  if (fin === "none") return null;
  const size = num(p, "nailheadSize", 11), pitch = pitchOf(str(p, "nailheadSpacing", "touching"), size);
  const perRun = Math.floor(length / pitch) + 1;
  return { no, id: "nailheads", name: `Nailheads · ${labelOf(METAL_FINISHES, fin).toLowerCase()} · ${size} mm Ø · ${labelOf(NAIL_SPACING, str(p, "nailheadSpacing", "touching")).toLowerCase()}`,
    group: "hardware", material: fin, shape: "dome", size: [length, size, size], at, rot: [0, rotY, 0], explode: [0, 0, 1.2], qty: perRun * at.length, notes: `${perRun} per run × ${at.length} runs, pitch ${pitch.toFixed(1)} mm` };
}

function pipingComp(p: Record<string, number | string>, no: number, w: number, d: number, y: number): Component | null {
  const pip = str(p, "piping", "none");
  if (pip === "none") return null;
  const mat = pip === "self" ? str(p, "fabric", "fab-boucle-ivory") : pip === "contrast-black" ? "fab-velvet-charcoal" : pip === "contrast-ivory" ? "fab-linen-ivory" : "met-brushed-brass";
  return { no, id: "piping", name: `Piping · ${labelOf(PIPING, pip).toLowerCase()} · 6 mm cord`, group: "upholstery", material: mat, shape: "torus", size: [w, 6, d], at: [[0, y, 0]], explode: [0, 0.5, 0.5], unit: "m", qty: Math.round((2 * (w + d)) / 100) / 10 };
}

export function buildComponents(kind: FurnitureKind, params: Record<string, number | string>, fw?: number, fd?: number): Component[] {
  const c = FURNITURE_CATALOG[kind];
  const p = { ...defaultParams(kind, fw, fd), ...params };
  const W = num(p, "width", fw ?? c.w), D = num(p, "depth", fd ?? c.h), H = num(p, "height", c.height);
  const fab = str(p, "fabric", "fab-boucle-ivory"), wood = str(p, "frameWood", "wd-beech"), fin = str(p, "frameFinish", "natural");
  const out: Component[] = [];
  const push = (x: Component | null) => { if (x) out.push(x); };
  switch (c.template) {
    case "armchair": {
      const lh = num(p, "legHeight", 300), sh = num(p, "seatHeight", 450), ah = num(p, "armHeight", 640), ct = num(p, "cushionThickness", 100);
      const seatFrameY = Math.min(lh + 40, sh - ct - 20), armW = 80;
      push({ no: 1, id: "back-frame", name: "Back frame · carved", group: "frame", material: wood, finish: fin, shape: "box", size: [W, H - lh - 70, 60], at: [[0, lh + (H - lh - 70) / 2, -D / 2 + 30]], rot: [-(num(p, "backPitch", 102) - 90) * Math.PI / 180, 0, 0], explode: [0, 0.3, -1.2] });
      push({ no: 2, id: "top-rail", name: "Top rail · carved", group: "frame", material: wood, finish: fin, shape: "rbox", size: [W, 70, 70], at: [[0, H - 35, -D / 2 + 30]], explode: [0, 1.4, -1.2] });
      push({ no: 3, id: "arm-support", name: "Arm supports", group: "frame", material: wood, finish: fin, shape: "box", size: [armW, ah - seatFrameY, D - 100], at: [[-W / 2 + armW / 2, (ah + seatFrameY) / 2, 30], [W / 2 - armW / 2, (ah + seatFrameY) / 2, 30]], explode: [1, 0, 0] });
      push({ no: 4, id: "arm-pad", name: "Arm rest pads · fabric/foam", group: "upholstery", material: fab, shape: "rbox", size: [armW + 20, 40, D - 140], at: [[-W / 2 + armW / 2, ah + 20, 30], [W / 2 - armW / 2, ah + 20, 30]], explode: [1.3, 0.6, 0] });
      push({ no: 5, id: "seat-frame", name: "Seat frame · hardwood", group: "frame", material: wood, finish: fin, shape: "box", size: [W - 2 * armW, 80, D - 80], at: [[0, seatFrameY + 40, 20]], explode: [0, -0.4, 0] });
      push({ no: 6, id: "webbing", name: "Seat webbing / springs", group: "upholstery", material: "spring-steel", shape: "box", size: [W - 2 * armW - 20, 10, D - 120], at: [[0, seatFrameY + 85, 20]], explode: [0, 0.2, 0], notes: labelOf(SPRINGS, str(p, "springs", "pocket")) });
      push({ no: 7, id: "seat-cushion", name: "Seat cushion", group: "cushion", material: fab, shape: "rbox", size: [W - 2 * armW - 10, ct, D - 140], at: [[0, sh - ct / 2, 40]], explode: [0, 1, 0.2], buildup: seatBuildup(p) });
      push({ no: 8, id: "back-cushion", name: "Back upholstery", group: "upholstery", material: fab, shape: "rbox", size: [W - 2 * armW - 10, H - sh - 120, 70], at: [[0, sh + (H - sh - 120) / 2, -D / 2 + 95]], rot: [-(num(p, "backPitch", 102) - 90) * Math.PI / 180, 0, 0], explode: [0, 0.6, -0.6], buildup: [{ layer: "Top fabric", spec: labelOf(FABRICS, fab) }, { layer: "Foam", spec: `${num(p, "backFoamDensity", 30)} kg/m³ · 40 mm` }, { layer: "Base", spec: "12 mm plywood" }] });
      out.push(...legs(p, W, D, 9));
      push(nailStrip(p, 14, W - 2 * armW, [[0, seatFrameY + 40, D / 2 - 18]]));
      push(pipingComp(p, 15, W - 2 * armW - 10, D - 140, sh));
      break;
    }
    case "ottoman": {
      const lh = num(p, "legHeight", 300), n = Math.max(1, Math.round(num(p, "cushions", 3)));
      const frameH = 80, topH = H - lh - frameH;
      push({ no: 1, id: "top-upholstery", name: `Top upholstery · ${n} cushion${n > 1 ? "s" : ""}`, group: "cushion", material: fab, shape: "rbox", size: [(W - 10) / n - 6, topH, D - 10], at: Array.from({ length: n }, (_, i) => [-W / 2 + (W / n) * (i + 0.5), lh + frameH + topH / 2, 0] as [number, number, number]), explode: [0, 1.6, 0], buildup: seatBuildup(p) });
      push({ no: 2, id: "top-foam", name: `Top foam · ${num(p, "seatFoamDensity", 40)} kg/m³ · ${num(p, "seatFoam", 50)} mm`, group: "upholstery", material: "foam", shape: "box", size: [W - 20, num(p, "seatFoam", 50), D - 20], at: [[0, lh + frameH + 10, 0]], explode: [0, 1.1, 0] });
      push({ no: 3, id: "fibre-wrap", name: "Fibre wrap", group: "upholstery", material: "dacron", shape: "box", size: [W - 16, 4, D - 16], at: [[0, lh + frameH + 4, 0]], explode: [0, 0.9, 0] });
      push({ no: 4, id: "top-panel", name: `Top panel · ${num(p, "baseBoard", 12)} mm plywood`, group: "frame", material: "wd-plywood-12-mm", shape: "box", size: [W - 20, num(p, "baseBoard", 12), D - 20], at: [[0, lh + frameH, 0]], explode: [0, 0.7, 0] });
      push({ no: 5, id: "frame", name: "Frame · solid wood", group: "frame", material: wood, finish: fin, shape: "box", size: [W, frameH, D], at: [[0, lh + frameH / 2, 0]], explode: [0, 0, 0] });
      push({ no: 6, id: "webbing", name: "Webbing", group: "upholstery", material: "elastic-webbing", shape: "box", size: [W - 60, 6, D - 60], at: [[0, lh + frameH - 10, 0]], explode: [0, 0.4, 0], qty: 8, unit: "pcs" });
      out.push(...legs(p, W, D, 7, 60));
      push(nailStrip(p, 12, W, [[0, lh + 40, D / 2 + 2], [0, lh + 40, -D / 2 - 2]]));
      push(pipingComp(p, 13, W - 10, D - 10, lh + frameH + topH));
      break;
    }
    case "bed": {
      const m = str(p, "mattress", "queen"), mw = m === "single" ? 914 : m === "king" ? 1829 : 1524, ml = m === "single" ? 1905 : 1981;
      const bw = mw + 120, bl = ml + 140, lh = num(p, "legHeight", 150), hb = num(p, "headboardHeight", 1200), railH = 220;
      push({ no: 1, id: "headboard-panel", name: `Headboard panel · ${labelOf(TUFTING, str(p, "tufting", "channel")).toLowerCase()}`, group: "upholstery", material: fab, shape: "rbox", size: [bw + 60, hb - lh, 90], at: [[0, lh + (hb - lh) / 2, -bl / 2 + 45]], explode: [0, 0.4, -1.5] });
      push({ no: 2, id: "headboard-frame", name: "Headboard frame", group: "frame", material: wood, finish: fin, shape: "box", size: [bw + 40, hb - lh - 40, 40], at: [[0, lh + (hb - lh) / 2, -bl / 2 + 10]], explode: [0, 0.4, -2] });
      push({ no: 3, id: "side-rails", name: "Side rails · upholstered", group: "frame", material: fab, shape: "rbox", size: [60, railH, bl - 90], at: [[-bw / 2 + 30, lh + railH / 2, 45], [bw / 2 - 30, lh + railH / 2, 45]], explode: [1.3, 0, 0] });
      push({ no: 4, id: "foot-rail", name: "Foot rail · upholstered", group: "frame", material: fab, shape: "rbox", size: [bw, railH, 60], at: [[0, lh + railH / 2, bl / 2 - 30]], explode: [0, 0, 1.5] });
      push({ no: 5, id: "posts", name: "Corner posts (rail-to-post joint)", group: "frame", material: wood, finish: fin, shape: "box", size: [70, railH, 70], at: [[-bw / 2 + 35, lh + railH / 2, bl / 2 - 35], [bw / 2 - 35, lh + railH / 2, bl / 2 - 35]], explode: [0.8, 0, 0.8] });
      push({ no: 6, id: "slats", name: "Slat support · 18 slats", group: "frame", material: "wd-beech", shape: "box", size: [bw - 140, 18, 70], at: Array.from({ length: 6 }, (_, i) => [0, lh + 120, -bl / 2 + 220 + i * ((bl - 440) / 5)] as [number, number, number]), explode: [0, 0.7, 0], qty: 18 });
      push({ no: 7, id: "centre-beam", name: "Centre support beam", group: "frame", material: wood, shape: "box", size: [60, 80, bl - 120], at: [[0, lh + 70, 0]], explode: [0, 0.3, 0] });
      push({ no: 8, id: "mattress", name: `Mattress · ${labelOf(MATTRESS, m)}`, group: "cushion", material: "fab-cotton-canvas-ivory", shape: "rbox", size: [mw, 200, ml], at: [[0, lh + 130 + 100, 45]], explode: [0, 2, 0] });
      push({ no: 9, id: "pillows", name: "Pillows", group: "cushion", material: "fab-linen-ivory", shape: "rbox", size: [mw / 2 - 60, 120, 380], at: [[-mw / 4, lh + 400, -bl / 2 + 330], [mw / 4, lh + 400, -bl / 2 + 330]], explode: [0, 2.6, 0] });
      if (str(p, "storage", "none") !== "none") push({ no: 10, id: "storage", name: `Storage · ${str(p, "storage", "none")}`, group: "carcass", material: "wd-plywood-12-mm", shape: "box", size: [bw - 140, 200, bl - 160], at: [[0, lh + 100, 30]], explode: [0, -0.6, 0] });
      out.push(...legs(p, bw, bl, 11, 50).filter((x) => x.id !== "collars"));
      push(pipingComp(p, 16, bw, bl, lh + railH));
      break;
    }
    case "bedside": {
      const lh = num(p, "legHeight", 120), n = Math.max(1, Math.round(num(p, "drawers", 2))), bodyH = H - lh, dh = (bodyH - 40) / n;
      push({ no: 1, id: "top", name: "Top", group: "top", material: wood, finish: fin, shape: "box", size: [W, 22, D], at: [[0, H - 11, 0]], explode: [0, 1.2, 0] });
      push({ no: 2, id: "sides", name: "Side panels", group: "carcass", material: wood, finish: fin, shape: "box", size: [18, bodyH - 22, D], at: [[-W / 2 + 9, lh + (bodyH - 22) / 2, 0], [W / 2 - 9, lh + (bodyH - 22) / 2, 0]], explode: [1, 0, 0] });
      push({ no: 3, id: "back", name: "Back panel · 6 mm", group: "carcass", material: "wd-plywood-12-mm", shape: "box", size: [W - 36, bodyH - 22, 6], at: [[0, lh + (bodyH - 22) / 2, -D / 2 + 3]], explode: [0, 0, -1] });
      push({ no: 4, id: "bottom", name: "Bottom panel", group: "carcass", material: wood, shape: "box", size: [W - 36, 18, D - 6], at: [[0, lh + 9, 3]], explode: [0, -0.4, 0] });
      push({ no: 5, id: "drawer-fronts", name: `Drawer fronts × ${n}`, group: "door", material: wood, finish: fin, shape: "box", size: [W - 40, dh - 4, 18], at: Array.from({ length: n }, (_, i) => [0, lh + 20 + dh * (i + 0.5), D / 2 - 9] as [number, number, number]), explode: [0, 0, 1.5] });
      push({ no: 6, id: "drawer-boxes", name: "Drawer boxes", group: "carcass", material: "wd-plywood-12-mm", shape: "box", size: [W - 60, dh - 30, D - 60], at: Array.from({ length: n }, (_, i) => [0, lh + 20 + dh * (i + 0.5), 0] as [number, number, number]), explode: [0, 0, 0.9] });
      push({ no: 7, id: "runners", name: "Soft-close runners (pairs)", group: "hardware", material: "met-zinc-plated", shape: "box", size: [10, 30, D - 80], at: Array.from({ length: n }, (_, i) => [-W / 2 + 30, lh + 20 + dh * (i + 0.5), 0] as [number, number, number]), explode: [0.6, 0, 0], qty: n, unit: "set" });
      const h = str(p, "handle", "met-brushed-brass");
      if (h !== "none") push({ no: 8, id: "handles", name: `Handles · ${labelOf(METAL_FINISHES, h).toLowerCase()}`, group: "hardware", material: h, shape: "cyl", size: [12, 100, 12], at: Array.from({ length: n }, (_, i) => [0, lh + 20 + dh * (i + 0.5), D / 2 + 12] as [number, number, number]), rot: [0, 0, Math.PI / 2], explode: [0, 0, 2.2] });
      if (lh > 0) out.push(...legs(p, W, D, 9, 30));
      break;
    }
    case "sofa": {
      const lh = num(p, "legHeight", 120), sh = num(p, "seatHeight", 430), ah = num(p, "armHeight", 620), seats = Math.round(num(p, "seats", 3)), ct = num(p, "cushionThickness", 140);
      const armW = str(p, "armStyle", "track") === "rolled" ? 180 : 150, inner = W - 2 * armW, baseTop = sh - ct;
      push({ no: 1, id: "base-frame", name: "Base frame · hardwood", group: "frame", material: wood, finish: fin, shape: "box", size: [W, baseTop - lh, D], at: [[0, lh + (baseTop - lh) / 2, 0]], explode: [0, -0.3, 0] });
      push({ no: 2, id: "back-frame", name: "Back frame", group: "frame", material: wood, shape: "box", size: [W, H - baseTop, 180], at: [[0, baseTop + (H - baseTop) / 2, -D / 2 + 90]], explode: [0, 0.2, -1.2] });
      push({ no: 3, id: "arms", name: `Arms · ${labelOf(ARM_STYLES, str(p, "armStyle", "track")).toLowerCase()}`, group: "upholstery", material: fab, shape: "rbox", size: [armW, ah - lh, D], at: [[-W / 2 + armW / 2, lh + (ah - lh) / 2, 0], [W / 2 - armW / 2, lh + (ah - lh) / 2, 0]], explode: [1.2, 0, 0] });
      push({ no: 4, id: "springs", name: labelOf(SPRINGS, str(p, "springs", "pocket")), group: "upholstery", material: "spring-steel", shape: "box", size: [inner - 20, 20, D - 220], at: [[0, baseTop - 10, 40]], explode: [0, 0.3, 0] });
      push({ no: 5, id: "seat-cushions", name: `Seat cushions × ${seats}`, group: "cushion", material: fab, shape: "rbox", size: [inner / seats - 8, ct, D - 220], at: Array.from({ length: seats }, (_, i) => [-inner / 2 + (inner / seats) * (i + 0.5), baseTop + ct / 2, 50] as [number, number, number]), explode: [0, 1, 0.3], buildup: seatBuildup(p) });
      push({ no: 6, id: "back-cushions", name: `Back cushions × ${seats}`, group: "cushion", material: fab, shape: "rbox", size: [inner / seats - 8, H - sh - 30, 160], at: Array.from({ length: seats }, (_, i) => [-inner / 2 + (inner / seats) * (i + 0.5), sh + (H - sh - 30) / 2, -D / 2 + 260] as [number, number, number]), explode: [0, 0.8, -0.5] });
      push({ no: 7, id: "outer-fabric", name: "Outside back & arm fabric", group: "upholstery", material: fab, shape: "box", size: [W, H - lh, 4], at: [[0, lh + (H - lh) / 2, -D / 2 - 2]], explode: [0, 0, -2] });
      out.push(...legs(p, W, D, 8, 60));
      push(pipingComp(p, 13, inner, D - 220, sh));
      push({ no: 14, id: "dust-cover", name: "Dust cover (bottom)", group: "upholstery", material: "fab-cotton-canvas-ivory", shape: "box", size: [W - 20, 2, D - 20], at: [[0, lh + 2, 0]], explode: [0, -0.8, 0] });
      break;
    }
    case "lounge": {
      const lh = num(p, "legHeight", 220), sh = num(p, "seatHeight", 380), rec = (num(p, "recline", 112) - 90) * Math.PI / 180;
      push({ no: 1, id: "side-frames", name: "Side frames · bent wood", group: "frame", material: wood, finish: fin, shape: "box", size: [40, 60, D], at: [[-W / 2 + 20, sh - 30, 0], [W / 2 - 20, sh - 30, 0]], explode: [1.2, 0, 0] });
      push({ no: 2, id: "arms", name: "Arm rests", group: "frame", material: wood, finish: fin, shape: "rbox", size: [70, 30, D * 0.7], at: [[-W / 2 + 35, sh + 220, D * 0.1], [W / 2 - 35, sh + 220, D * 0.1]], explode: [1.4, 0.5, 0] });
      push({ no: 3, id: "arm-posts", name: "Arm posts", group: "frame", material: wood, shape: "box", size: [40, 220, 40], at: [[-W / 2 + 35, sh + 110, D * 0.35], [W / 2 - 35, sh + 110, D * 0.35]], explode: [1.2, 0.3, 0] });
      push({ no: 4, id: "seat-shell", name: "Seat shell · moulded ply", group: "frame", material: "wd-plywood-12-mm", shape: "box", size: [W - 100, 18, D * 0.55], at: [[0, sh - 60, D * 0.15]], explode: [0, -0.3, 0] });
      push({ no: 5, id: "back-shell", name: "Back shell · moulded ply", group: "frame", material: "wd-plywood-12-mm", shape: "box", size: [W - 100, H - sh, 18], at: [[0, sh + (H - sh) / 2 - 40, -D * 0.3]], rot: [-rec, 0, 0], explode: [0, 0.3, -1] });
      push({ no: 6, id: "seat-cushion", name: "Seat cushion", group: "cushion", material: fab, shape: "rbox", size: [W - 120, 90, D * 0.55], at: [[0, sh, D * 0.15]], explode: [0, 1, 0.3], buildup: seatBuildup(p) });
      push({ no: 7, id: "back-cushion", name: "Back cushion", group: "cushion", material: fab, shape: "rbox", size: [W - 120, H - sh - 60, 90], at: [[0, sh + (H - sh) / 2, -D * 0.25]], rot: [-rec, 0, 0], explode: [0, 0.6, -0.6] });
      push({ no: 8, id: "head-roll", name: "Head roll", group: "cushion", material: fab, shape: "cyl", size: [120, W - 140, 120], at: [[0, H - 40, -D * 0.32]], rot: [0, 0, Math.PI / 2], explode: [0, 1.4, -0.8] });
      out.push(...legs(p, W, D, 9, 60));
      break;
    }
    case "table": {
      const tt = num(p, "topThickness", 40), top = str(p, "top", "wd-teak");
      push({ no: 1, id: "top", name: `Top · ${tt} mm`, group: "top", material: top, shape: "rbox", size: [W, tt, D], at: [[0, H - tt / 2, 0]], explode: [0, 1.5, 0] });
      push({ no: 2, id: "apron-long", name: "Long aprons", group: "frame", material: wood, finish: fin, shape: "box", size: [W - 200, 90, 22], at: [[0, H - tt - 45, D / 2 - 80], [0, H - tt - 45, -D / 2 + 80]], explode: [0, 0.6, 0.8] });
      push({ no: 3, id: "apron-short", name: "Short aprons", group: "frame", material: wood, finish: fin, shape: "box", size: [22, 90, D - 200], at: [[W / 2 - 80, H - tt - 45, 0], [-W / 2 + 80, H - tt - 45, 0]], explode: [0.8, 0.6, 0] });
      const lh = H - tt;
      push({ no: 4, id: "legs", name: `Legs · ${labelOf(LEG_STYLES, str(p, "legStyle", "tapered")).toLowerCase()}`, group: "leg", material: wood, finish: fin, shape: legShape(str(p, "legStyle", "tapered")), size: [60, lh, 60], at: [[-W / 2 + 70, lh / 2, D / 2 - 70], [W / 2 - 70, lh / 2, D / 2 - 70], [-W / 2 + 70, lh / 2, -D / 2 + 70], [W / 2 - 70, lh / 2, -D / 2 + 70]], explode: [0.6, -0.8, 0.6] });
      push({ no: 5, id: "corner-blocks", name: "Corner blocks", group: "frame", material: wood, shape: "box", size: [60, 60, 60], at: [[-W / 2 + 110, H - tt - 40, D / 2 - 110], [W / 2 - 110, H - tt - 40, D / 2 - 110], [-W / 2 + 110, H - tt - 40, -D / 2 + 110], [W / 2 - 110, H - tt - 40, -D / 2 + 110]], explode: [0.4, 0.3, 0.4] });
      push({ no: 6, id: "screws", name: "Table-top fixings", group: "hardware", material: "met-zinc-plated", shape: "cyl", size: [5, 40, 5], at: [], explode: [0, 0, 0], qty: 8 });
      push({ no: 7, id: "glides", name: "Felt glides", group: "hardware", material: "felt", shape: "cyl", size: [30, 4, 30], at: [[-W / 2 + 70, 2, D / 2 - 70], [W / 2 - 70, 2, D / 2 - 70], [-W / 2 + 70, 2, -D / 2 + 70], [W / 2 - 70, 2, -D / 2 + 70]], explode: [0, -2, 0] });
      break;
    }
    case "storage": {
      const n = Math.round(num(p, "shutters", 3)), car = str(p, "carcass", "wd-plywood-12-mm"), plinth = kind === "kitchen-counter" ? 100 : 75;
      const isCounter = kind === "kitchen-counter";
      push({ no: 1, id: "sides", name: "Carcass sides", group: "carcass", material: car, shape: "box", size: [18, H - plinth, D], at: [[-W / 2 + 9, plinth + (H - plinth) / 2, 0], [W / 2 - 9, plinth + (H - plinth) / 2, 0]], explode: [1, 0, 0] });
      push({ no: 2, id: "top", name: isCounter ? "Counter top · granite 20 mm" : "Carcass top", group: "top", material: isCounter ? "st-black-galaxy-granite" : car, shape: "box", size: [W, isCounter ? 20 : 18, D], at: [[0, H - (isCounter ? 10 : 9), 0]], explode: [0, 1.2, 0] });
      push({ no: 3, id: "bottom", name: "Carcass bottom", group: "carcass", material: car, shape: "box", size: [W - 36, 18, D], at: [[0, plinth + 9, 0]], explode: [0, -0.4, 0] });
      push({ no: 4, id: "back", name: "Back panel · 6 mm", group: "carcass", material: car, shape: "box", size: [W - 36, H - plinth - 18, 6], at: [[0, plinth + (H - plinth) / 2, -D / 2 + 3]], explode: [0, 0, -1] });
      push({ no: 5, id: "plinth", name: "Plinth", group: "carcass", material: car, shape: "box", size: [W, plinth, 18], at: [[0, plinth / 2, D / 2 - 40]], explode: [0, -0.8, 0.4] });
      const shelves = Math.max(1, Math.floor((H - plinth) / 400) - 1);
      push({ no: 6, id: "shelves", name: `Shelves × ${shelves}`, group: "carcass", material: car, shape: "box", size: [W - 36, 18, D - 30], at: Array.from({ length: shelves }, (_, i) => [0, plinth + ((H - plinth) / (shelves + 1)) * (i + 1), 0] as [number, number, number]), explode: [0, 0, 0.5] });
      if (n > 0) {
        push({ no: 7, id: "shutters", name: `Shutters × ${n} · ${str(p, "shutter", "laminate")}`, group: "door", material: str(p, "shutter", "laminate") === "veneer" ? "wd-walnut" : car, shape: "box", size: [W / n - 4, H - plinth - (isCounter ? 40 : 4), 18], at: Array.from({ length: n }, (_, i) => [-W / 2 + (W / n) * (i + 0.5), plinth + (H - plinth) / 2 - (isCounter ? 20 : 0), D / 2 + 9] as [number, number, number]), explode: [0, 0, 1.6] });
        push({ no: 8, id: "hinges", name: "Soft-close hinges", group: "hardware", material: "met-nickel", shape: "box", size: [35, 12, 35], at: [], explode: [0, 0, 0], qty: n * (H > 1200 ? 3 : 2) });
        const h = str(p, "handle", "met-matte-black");
        if (h !== "none") push({ no: 9, id: "handles", name: `Handles · ${labelOf(METAL_FINISHES, h).toLowerCase()}`, group: "hardware", material: h, shape: "cyl", size: [12, Math.min(300, (H - plinth) / 4), 12], at: Array.from({ length: n }, (_, i) => [-W / 2 + (W / n) * (i + (i % 2 ? 0.12 : 0.88)), plinth + (H - plinth) / 2, D / 2 + 30] as [number, number, number]), explode: [0, 0, 2.2] });
      }
      push({ no: 10, id: "edge-band", name: "Edge banding 2 mm PVC", group: "carcass", material: "pvc", shape: "box", size: [0, 0, 0], at: [], explode: [0, 0, 0], qty: Math.round(((2 * W + 2 * H) * 2) / 100) / 10, unit: "m" });
      break;
    }
    default: {
      out.push({ no: 1, id: "body", name: c.name, group: "fixture", material: kind === "rug" ? "rug" : "generic", shape: kind === "plant" ? "cyl" : "rbox", size: [W, H, D], at: [[0, H / 2, 0]], explode: [0, 0, 0] });
    }
  }
  return out.sort((a, b) => a.no - b.no);
}

/** Bill of materials rows (BOM item number = balloon number). */
export function bom(kind: FurnitureKind, params: Record<string, number | string>, w?: number, d?: number) {
  return buildComponents(kind, params, w, d).map((c) => ({
    no: c.no, component: c.name, material: c.material, finish: c.finish ?? "—",
    qty: c.qty ?? Math.max(1, c.at.length), unit: c.unit ?? "pcs",
    size: c.size.every((v) => v > 0) ? `${Math.round(c.size[0])} × ${Math.round(c.size[2])} × ${Math.round(c.size[1])}` : "—",
    notes: c.notes ?? (c.buildup ? c.buildup.map((b) => `${b.layer}: ${b.spec}`).join("; ") : ""),
  }));
}

/** Validate & coerce one param against the schema. Returns an error reason instead of guessing. */
export function validateParam(kind: FurnitureKind, key: string, value: number | string): { ok: true; value: number | string } | { ok: false; reason: string } {
  const def = paramDef(kind, key);
  if (!def) return { ok: false, reason: `${FURNITURE_CATALOG[kind].name} has no “${key}” setting.` };
  if (def.type === "number") {
    const v = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(v)) return { ok: false, reason: `${def.label} needs a number.` };
    if (v < def.min || v > def.max) return { ok: false, reason: `${def.label} must be between ${def.min} and ${def.max} ${def.unit} to stay buildable; ${v} ${def.unit} is outside that.` };
    return { ok: true, value: Math.round(v / def.step) * def.step };
  }
  const o = def.options.find((x) => x.value === value);
  return o ? { ok: true, value: o.value } : { ok: false, reason: `${def.label} can be ${def.options.map((x) => x.label).join(", ")}.` };
}

/** Human readable param value. */
export function formatParam(kind: FurnitureKind, key: string, value: number | string | undefined) {
  const def = paramDef(kind, key);
  if (!def || value == null) return String(value ?? "—");
  if (def.type === "number") return `${value} ${def.unit === "count" ? "" : def.unit}`.trim();
  return def.options.find((o) => o.value === value)?.label ?? String(value);
}

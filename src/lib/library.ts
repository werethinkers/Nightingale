// Nightingale material library: 200+ swatches across the blueprint's six categories
// (wall paint, floor, ceiling, fabric, metal, stone) plus wood and an India collection,
// and 40 procedural rug patterns.
//
// Prices are INDICATIVE metro-India installed rates (₹ per m², material + labour) as of
// the date below. They are labelled as such everywhere in the UI. Brand-specific SKUs and
// prices arrive through the catalogue API once supplier partnerships are signed; until then
// `brand` is "Nightingale generic" so we never show a made-up brand price as real.

export const RATES_UPDATED = "2026-12-01";

export type MaterialCategory = "paint" | "floor" | "ceiling" | "fabric" | "metal" | "stone" | "wood" | "india";
export type Pattern = "plain" | "wood" | "tile" | "stone" | "grass" | "fabric" | "metal" | "terrazzo" | "blue-pottery" | "madhubani" | "clay-tile" | "block-print" | "herringbone";

export type Material = {
  id: string;
  category: MaterialCategory;
  name: string;
  hex: string;
  pattern: Pattern;
  /** ₹ per m² installed, [low, high]. 0 = not priced (e.g. lawn). */
  pricePerSqm: [number, number];
  /** Fraction added for cutting/wastage when costing. */
  wastage: number;
  brand: string;
  tags: string[];
  /** Tile/plank module in mm, for textures and BOQ. */
  module?: [number, number];
  supplier?: { name: string; sampleEmail?: string; url?: string };
};

const SQFT_PER_SQM = 10.7639;
const sq = (lowSqft: number, highSqft: number): [number, number] => [Math.round(lowSqft * SQFT_PER_SQM), Math.round(highSqft * SQFT_PER_SQM)];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const GENERIC = "Nightingale generic";

// ---- Wall paint: 60 colours. Putty + primer + 2 coats emulsion. -----------------------
const PAINT_RATE = sq(22, 35);
const paint = (name: string, hex: string, tags: string[] = [], id?: string): Material =>
  ({ id: id ?? slug(name), category: "paint", name, hex, pattern: "plain", pricePerSqm: PAINT_RATE, wastage: 0, brand: GENERIC, tags: ["paint", "wall", ...tags] });

export const PAINTS: Material[] = [
  // whites & off-whites (kept ids from v1 so saved plans still resolve)
  paint("Ivory White", "#F3EEE3", ["white", "warm"]), paint("Warm White", "#EFE6D6", ["white", "warm"]),
  paint("Linen", "#E6DCC8", ["white", "neutral"]), paint("Chalk White", "#F6F5F0", ["white", "cool"]),
  paint("Pearl", "#ECE8DF", ["white"]), paint("Cream", "#F1E5C6", ["white", "warm", "yellow"]),
  paint("Coconut Milk", "#F4EFE6", ["white"]), paint("Rice Paper", "#EEE7D7", ["white"]),
  paint("Cotton", "#F7F4EC", ["white"]), paint("Alabaster", "#EDEAE0", ["white"]),
  // neutrals
  paint("Sand Beige", "#D8C3A5", ["beige", "neutral", "warm"]), paint("Oatmeal", "#D9CBB1", ["beige"]),
  paint("Greige", "#C8C0B2", ["grey", "beige"]), paint("Mushroom", "#B7A99A", ["brown", "neutral"]),
  paint("Taupe", "#A08E7D", ["brown"]), paint("Camel", "#C19A6B", ["brown", "warm"]),
  paint("Mocha", "#8A6E5A", ["brown", "dark"]), paint("Biscuit", "#E2C9A2", ["beige", "warm"]),
  paint("Stone Wash", "#BDB6A8", ["grey"]), paint("Clay Beige", "#CDB49A", ["beige"]),
  // greens
  paint("Sage Green", "#A8B89A", ["green"]), paint("Olive", "#7D8455", ["green", "dark"]),
  paint("Mint", "#CDE6D3", ["green", "light"]), paint("Eucalyptus", "#8FA89A", ["green"]),
  paint("Pistachio", "#C5D6A8", ["green", "light"]), paint("Forest", "#3F5B45", ["green", "dark"]),
  paint("Moss", "#6E7B4C", ["green"]), paint("Celadon", "#B8D0BA", ["green", "light"]),
  // blues
  paint("Sky Blue", "#A9C8E0", ["blue"]), paint("Powder Blue", "#CFE0EC", ["blue", "light"]),
  paint("Teal", "#2F7F86", ["blue", "green", "dark"]), paint("Navy", "#23395B", ["blue", "dark"]),
  paint("Indigo", "#3B4A7A", ["blue", "dark"]), paint("Denim", "#5B7BA0", ["blue"]),
  paint("Duck Egg", "#C3D9D3", ["blue", "green", "light"]), paint("Aqua", "#9ED4D2", ["blue", "light"]),
  // pinks & reds
  paint("Blush Pink", "#E8C4C0", ["pink", "light"]), paint("Dusty Rose", "#C99A96", ["pink"]),
  paint("Terracotta", "#C46A4A", ["orange", "red", "warm"]), paint("Brick Red", "#9E4A3A", ["red", "dark"]),
  paint("Coral", "#E58C72", ["orange", "pink"]), paint("Rani Pink", "#C8417B", ["pink", "bright"]),
  paint("Maroon", "#6E2A30", ["red", "dark"]), paint("Peach", "#F2C6A8", ["orange", "light"]),
  // yellows & oranges
  paint("Mustard", "#D9A93E", ["yellow", "warm"]), paint("Turmeric", "#E0A526", ["yellow", "bright"]),
  paint("Saffron", "#E6892E", ["orange", "bright"]), paint("Butter", "#F3E2A6", ["yellow", "light"]),
  paint("Ochre", "#C48A35", ["yellow", "brown"]), paint("Marigold", "#EBA33C", ["orange", "yellow"]),
  paint("Lemon Chiffon", "#F6EEC0", ["yellow", "light"]), paint("Amber", "#C9822B", ["orange"]),
  // greys & darks
  paint("Light Grey", "#C9CBCE", ["grey", "light"]), paint("Dove Grey", "#B3B4B2", ["grey"]),
  paint("Slate", "#6F7780", ["grey", "dark"]), paint("Charcoal", "#3A3D42", ["grey", "dark"]),
  paint("Graphite", "#4B4E52", ["grey", "dark"]), paint("Silver Mist", "#D5D7D6", ["grey", "light"]),
  paint("Lavender", "#C9C0DE", ["purple", "light"]), paint("Plum", "#6B4362", ["purple", "dark"]),
];

// ---- Floors: 24 ------------------------------------------------------------------------
const floor = (id: string, name: string, hex: string, pattern: Pattern, rateSqft: [number, number], wastage: number, module: [number, number] | undefined, tags: string[]): Material =>
  ({ id, category: "floor", name, hex, pattern, pricePerSqm: sq(...rateSqft), wastage, brand: GENERIC, module, tags: ["floor", ...tags] });

export const FLOOR_MATERIALS: Material[] = [
  floor("vitrified-tile", "Vitrified Tile", "#E9E4DA", "tile", [90, 160], 0.08, [600, 600], ["tile"]),
  floor("vitrified-large", "Vitrified Tile 800×1600", "#E2DDD2", "tile", [140, 240], 0.08, [800, 1600], ["tile", "large"]),
  floor("ceramic-antiskid", "Anti-skid Ceramic", "#BFB8AC", "tile", [60, 110], 0.08, [300, 300], ["tile", "bathroom"]),
  floor("italian-marble", "Italian Marble", "#EEEAE3", "stone", [300, 650], 0.1, [1200, 600], ["marble", "luxury"]),
  floor("indian-marble", "Indian Marble", "#E4DED2", "stone", [160, 300], 0.1, [900, 600], ["marble"]),
  floor("granite", "Granite", "#4A4744", "stone", [150, 300], 0.08, [900, 600], ["granite", "dark"]),
  floor("oak", "Oak Wood", "#C8A26E", "wood", [250, 450], 0.08, [1200, 190], ["wood"]),
  floor("walnut", "Walnut Wood", "#6B4A33", "wood", [350, 600], 0.08, [1200, 190], ["wood", "dark"]),
  floor("teak", "Teak Wood", "#9A6A3A", "wood", [400, 750], 0.08, [1200, 150], ["wood"]),
  floor("maple", "Maple Wood", "#D9B98C", "wood", [300, 520], 0.08, [1200, 190], ["wood", "light"]),
  floor("oak-herringbone", "Oak Herringbone", "#BF955F", "herringbone", [450, 800], 0.12, [600, 100], ["wood", "herringbone"]),
  floor("laminate", "Laminate (oak look)", "#C49A66", "wood", [90, 180], 0.06, [1220, 200], ["wood", "budget"]),
  floor("spc-vinyl", "SPC Vinyl Plank", "#B89470", "wood", [110, 200], 0.05, [1220, 180], ["vinyl", "waterproof"]),
  floor("kota-stone", "Kota Stone", "#8F9488", "stone", [70, 120], 0.06, [600, 600], ["stone", "india"]),
  floor("jaisalmer", "Jaisalmer Yellow Stone", "#D6B56E", "stone", [120, 220], 0.08, [600, 600], ["stone", "india"]),
  floor("terrazzo", "Terrazzo", "#D8D2C6", "terrazzo", [250, 450], 0.05, undefined, ["terrazzo"]),
  floor("athangudi", "Athangudi Tile", "#B5533C", "tile", [180, 320], 0.08, [200, 200], ["tile", "india", "handmade"]),
  floor("red-oxide", "Red Oxide", "#8E3B2E", "plain", [90, 160], 0.03, undefined, ["india", "plain"]),
  floor("concrete", "Polished Concrete", "#9C9C98", "plain", [120, 220], 0.03, undefined, ["concrete", "industrial"]),
  floor("epoxy", "Epoxy Coat", "#B9BCBF", "plain", [100, 180], 0.03, undefined, ["industrial"]),
  floor("cement-tile", "Encaustic Cement Tile", "#7C8F8C", "tile", [200, 380], 0.08, [200, 200], ["tile", "pattern"]),
  floor("slate-floor", "Slate", "#4F5559", "stone", [160, 280], 0.08, [600, 300], ["stone", "dark"]),
  floor("carpet-tile", "Carpet Tile", "#6E6A66", "fabric", [90, 170], 0.05, [500, 500], ["carpet", "office"]),
  floor("grass", "Lawn", "#5E8C4A", "grass", [0, 0], 0, undefined, ["outdoor"]),
];

// ---- Ceiling: 12 -----------------------------------------------------------------------
const ceil = (name: string, hex: string, rateSqft: [number, number], tags: string[], pattern: Pattern = "plain"): Material =>
  ({ id: "ceil-" + slug(name), category: "ceiling", name, hex, pattern, pricePerSqm: sq(...rateSqft), wastage: 0.05, brand: GENERIC, tags: ["ceiling", ...tags] });
export const CEILINGS: Material[] = [
  ceil("Plain POP White", "#F4F3EF", [45, 80], ["pop"]), ceil("Gypsum Board False Ceiling", "#F1F0EB", [85, 140], ["gypsum"]),
  ceil("Cove Gypsum with Light Trough", "#F0EEE8", [120, 190], ["gypsum", "cove"]), ceil("Grid Mineral Fibre", "#E9E8E2", [70, 120], ["office"]),
  ceil("Wooden Slat Ceiling", "#A87A4F", [250, 450], ["wood", "slat"], "wood"), ceil("PVC Panel", "#EDEBE6", [60, 110], ["pvc", "bathroom"]),
  ceil("Metal Baffle", "#B8BBBE", [180, 300], ["metal"], "metal"), ceil("Exposed Concrete", "#A3A29E", [40, 80], ["industrial"]),
  ceil("Coffered Gypsum", "#F2F0EA", [180, 280], ["gypsum", "classic"]), ceil("Stretch Ceiling Matte", "#F5F5F2", [200, 350], ["stretch"]),
  ceil("Cane Ceiling Panel", "#C9A46A", [220, 380], ["cane", "india"], "fabric"), ceil("Teak Veneer Panel", "#8F5E33", [300, 550], ["wood"], "wood"),
];

// ---- Fabric: 40 ------------------------------------------------------------------------
const FABRIC_TYPES: [string, [number, number], string[]][] = [
  ["Bouclé", [1800, 3400], ["boucle", "textured"]], ["Velvet", [1500, 3200], ["velvet"]],
  ["Linen", [1100, 2400], ["linen", "natural"]], ["Leather", [4500, 9500], ["leather"]],
  ["Chenille", [1000, 2200], ["chenille"]], ["Cotton Canvas", [600, 1300], ["cotton"]],
  ["Jute Weave", [700, 1500], ["jute", "natural"]], ["Silk Blend", [2500, 5200], ["silk", "india"]],
];
const FABRIC_COLOURS: [string, string][] = [["Ivory", "#EFE8DA"], ["Charcoal", "#3C3E42"], ["Emerald", "#2E6B4F"], ["Mustard", "#C9962E"], ["Rust", "#A04E2C"]];
export const FABRICS: Material[] = FABRIC_TYPES.flatMap(([type, rateM, tags]) =>
  FABRIC_COLOURS.map(([cn, hex]) => ({
    id: `fab-${slug(type)}-${slug(cn)}`, category: "fabric" as const, name: `${cn} ${type}`, hex, pattern: "fabric" as const,
    // fabric is sold per running metre (1.4 m wide); stored per m² = per-metre ÷ 1.4
    pricePerSqm: [Math.round(rateM[0] / 1.4), Math.round(rateM[1] / 1.4)] as [number, number], wastage: 0.1, brand: GENERIC, tags: ["fabric", ...tags, cn.toLowerCase()],
  })));

// ---- Metal: 14 -------------------------------------------------------------------------
const metal = (name: string, hex: string, rateSqm: [number, number], tags: string[]): Material =>
  ({ id: "met-" + slug(name), category: "metal", name, hex, pattern: "metal", pricePerSqm: rateSqm, wastage: 0.05, brand: GENERIC, tags: ["metal", ...tags] });
export const METALS: Material[] = [
  metal("Antique Brass", "#A7834A", [5200, 9000], ["brass", "antique"]), metal("Brushed Brass", "#C2A060", [5000, 8500], ["brass"]),
  metal("Polished Brass", "#D4AF5A", [5000, 8500], ["brass", "polished"]), metal("Chrome", "#C9CDD1", [3800, 7000], ["chrome"]),
  metal("Matte Black", "#232325", [3000, 6000], ["black"]), metal("Nickel", "#B3B1AA", [4200, 7600], ["nickel"]),
  metal("Brushed Steel", "#A8ABAD", [2800, 5200], ["steel"]), metal("Copper", "#B8734A", [6000, 11000], ["copper"]),
  metal("Gunmetal", "#53565A", [3400, 6400], ["gunmetal"]), metal("Antique Gold", "#B08D47", [6500, 12000], ["gold"]),
  metal("Rose Gold", "#C99A86", [6500, 12000], ["rose gold"]), metal("Powder-coat White", "#ECECEA", [1800, 3200], ["white"]),
  metal("Corten Steel", "#8C4A2A", [3000, 5600], ["corten", "rust"]), metal("Zinc Plated", "#B7BBBD", [1500, 2600], ["zinc", "hardware"]),
];

// ---- Stone: 16 -------------------------------------------------------------------------
const stone = (name: string, hex: string, rateSqft: [number, number], tags: string[]): Material =>
  ({ id: "st-" + slug(name), category: "stone", name, hex, pattern: "stone", pricePerSqm: sq(...rateSqft), wastage: 0.1, brand: GENERIC, tags: ["stone", ...tags] });
export const STONES: Material[] = [
  stone("Statuario Marble", "#F1EFEA", [700, 1400], ["marble", "white", "luxury"]), stone("Carrara Marble", "#E8E6E1", [450, 900], ["marble", "white"]),
  stone("Makrana White", "#F0EDE6", [300, 650], ["marble", "india"]), stone("Ambaji White", "#ECE7DE", [160, 320], ["marble", "india"]),
  stone("Black Galaxy Granite", "#1E1E1F", [180, 320], ["granite", "black"]), stone("Absolute Black Granite", "#141414", [200, 360], ["granite", "black"]),
  stone("Tan Brown Granite", "#4D372C", [150, 280], ["granite", "brown"]), stone("Steel Grey Granite", "#5A5B5D", [140, 260], ["granite", "grey"]),
  stone("Kashmir White Granite", "#D9D4CB", [170, 300], ["granite", "white"]), stone("Emperador Marble", "#5E4434", [500, 950], ["marble", "brown"]),
  stone("Onyx", "#E7D6B8", [900, 2200], ["onyx", "luxury"]), stone("Quartz Calacatta", "#EEEBE5", [450, 900], ["quartz"]),
  stone("Travertine", "#D8C6A6", [350, 700], ["travertine"]), stone("Sandstone Dholpur", "#D2A679", [90, 180], ["sandstone", "india"]),
  stone("Kadappa Black", "#2E3133", [60, 120], ["india", "black"]), stone("Slate Grey", "#585E62", [110, 220], ["slate"]),
];

// ---- Wood finishes: 16 (furniture frames, panels) ------------------------------------
const wood = (name: string, hex: string, rateSqm: [number, number], tags: string[]): Material =>
  ({ id: "wd-" + slug(name), category: "wood", name, hex, pattern: "wood", pricePerSqm: rateSqm, wastage: 0.15, brand: GENERIC, tags: ["wood", ...tags] });
export const WOODS: Material[] = [
  wood("Beech", "#D2AF84", [2600, 4200], ["beech"]), wood("Mahogany", "#6A3426", [4200, 7000], ["mahogany"]),
  wood("Teak", "#9A6A3A", [5200, 9000], ["teak"]), wood("Sheesham", "#7A4E2E", [3600, 6000], ["sheesham", "india"]),
  wood("Walnut", "#5C3D2A", [6000, 10500], ["walnut"]), wood("Oak", "#C19A6B", [4200, 7200], ["oak"]),
  wood("Ash", "#D7C2A0", [3600, 6000], ["ash"]), wood("Rubberwood", "#D9BE96", [1800, 3000], ["rubberwood", "budget"]),
  wood("Mango Wood", "#B48A5F", [2200, 3800], ["mango", "india"]), wood("Antique Gold Finish", "#B08D47", [4800, 8200], ["gilded"]),
  wood("Black Lacquer", "#161616", [4200, 7000], ["lacquer", "black"]), wood("Natural Finish", "#CFA97A", [2600, 4200], ["natural"]),
  wood("Stained Walnut", "#4E3424", [3200, 5600], ["stained", "walnut"]), wood("White Wash", "#E6DDCF", [2800, 4800], ["whitewash"]),
  wood("Plywood 12 mm", "#D6BC8E", [900, 1500], ["plywood", "carcass"]), wood("MDF 18 mm", "#B89D7A", [650, 1100], ["mdf", "carcass"]),
];

// ---- India collection: 16 (Phase 5 expansion) ----------------------------------------
const india = (name: string, hex: string, pattern: Pattern, rateSqft: [number, number], tags: string[], module?: [number, number]): Material =>
  ({ id: "in-" + slug(name), category: "india", name, hex, pattern, pricePerSqm: sq(...rateSqft), wastage: 0.1, brand: GENERIC, module, tags: ["india", ...tags] });
export const INDIA: Material[] = [
  india("Rajasthani Blue Pottery Tile", "#2F5E9E", "blue-pottery", [450, 900], ["tile", "jaipur", "wall", "floor"], [100, 100]),
  india("Blue Pottery Border Tile", "#3D6FB0", "blue-pottery", [500, 950], ["tile", "jaipur", "border"], [100, 50]),
  india("Madhubani Wall Art Panel", "#C1442E", "madhubani", [900, 2200], ["wall", "art", "bihar"], [600, 900]),
  india("Madhubani Fish Motif Panel", "#D3622F", "madhubani", [900, 2200], ["wall", "art"], [600, 900]),
  india("Mangalorean Clay Roof Tile", "#B0532F", "clay-tile", [90, 160], ["roof", "exterior", "clay"], [420, 260]),
  india("Mangalorean Ridge Tile", "#A44A2A", "clay-tile", [110, 190], ["roof", "exterior", "clay"], [400, 220]),
  india("Sanganeri Block-print Fabric", "#B03A46", "block-print", [70, 160], ["fabric", "block print", "jaipur"]),
  india("Bagru Block-print Fabric", "#7A3B26", "block-print", [70, 160], ["fabric", "block print"]),
  india("Ajrakh Block-print Fabric", "#24324F", "block-print", [90, 190], ["fabric", "block print", "kutch"]),
  india("Kashmiri Wool Rug Weave", "#8E2F2F", "fabric", [450, 1400], ["rug", "kashmir", "wool"]),
  india("Chettinad Athangudi Tile", "#9C3B2B", "tile", [180, 320], ["tile", "tamil nadu"], [200, 200]),
  india("Bharatpur Stone", "#C9A27A", "stone", [80, 160], ["stone", "rajasthan"], [600, 600]),
  india("Jaisalmer Jaali Panel", "#D6B56E", "stone", [1200, 2600], ["jaali", "screen"], [600, 1200]),
  india("Cane Weave Panel", "#C9A46A", "fabric", [180, 320], ["cane", "panel"]),
  india("Lime Plaster (Araish)", "#EFE9DD", "plain", [120, 260], ["wall", "lime", "plaster"]),
  india("Tadelakt-style Lime Wash", "#D9C3A6", "plain", [140, 280], ["wall", "lime"]),
  india("Kerala Red Oxide Floor", "#9B3A2A", "plain", [90, 180], ["floor", "kerala", "oxide"]),
  india("Kashmiri Khatamband Ceiling", "#8B5A2B", "wood", [650, 1400], ["ceiling", "kashmir", "wood"]),
  india("Bidri Inlay Panel", "#2B2D30", "metal", [1800, 4200], ["wall", "art", "bidar", "metal"], [300, 450]),
  india("Kashmiri Namda Rug Felt", "#C9A46A", "fabric", [300, 900], ["rug", "kashmir", "felt"]),
];

export const MATERIALS: Material[] = [...PAINTS, ...FLOOR_MATERIALS, ...CEILINGS, ...FABRICS, ...METALS, ...STONES, ...WOODS, ...INDIA];
export const MATERIAL_BY_ID = new Map(MATERIALS.map((m) => [m.id, m]));
export const CATEGORY_LABEL: Record<MaterialCategory, string> = {
  paint: "Wall paint", floor: "Floor", ceiling: "Ceiling", fabric: "Fabric", metal: "Metal", stone: "Stone", wood: "Wood", india: "India collection",
};

/** Materials a wall can take: paints plus wall-suitable India finishes. */
export const WALL_FINISHES = MATERIALS.filter((m) => m.category === "paint" || (m.category === "india" && m.tags.includes("wall")));
/** Materials a floor can take. */
export const FLOOR_FINISHES = MATERIALS.filter((m) => m.category === "floor" || m.category === "stone" || (m.category === "india" && (m.tags.includes("floor") || m.tags.includes("tile") || m.tags.includes("stone"))));

export function searchMaterials(q: string, category?: MaterialCategory | "all") {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return MATERIALS.filter((m) => (!category || category === "all" || m.category === category) &&
    words.every((w) => m.name.toLowerCase().includes(w) || m.tags.some((t) => t.includes(w)) || m.category.includes(w)));
}

// ---- Rugs: 40 patterns ----------------------------------------------------------------
export type RugStyle = "geometric" | "persian" | "moroccan" | "dhurrie" | "plain" | "botanical";
export type Rug = { id: string; name: string; style: RugStyle; colors: [string, string, string]; seed: number; pricePerSqft: [number, number] };
const RUG_DEFS: [RugStyle, number, [number, number], [string, [string, string, string]][]][] = [
  ["geometric", 12, [180, 450], [
    ["Hex Grid", ["#2F3E46", "#CAD2C5", "#84A98C"]], ["Diamond Ivory", ["#EFE8DA", "#3C3E42", "#B08D47"]], ["Chevron Rust", ["#A04E2C", "#EFE8DA", "#3C3E42"]],
    ["Bauhaus Blocks", ["#E0A526", "#23395B", "#EFE8DA"]], ["Stripe Navy", ["#23395B", "#EFE6D6", "#C46A4A"]], ["Lattice Sage", ["#A8B89A", "#F3EEE3", "#5C3D2A"]],
    ["Triangle Teal", ["#2F7F86", "#EFE8DA", "#D9A93E"]], ["Checker Charcoal", ["#3A3D42", "#D5D7D6", "#A7834A"]], ["Zigzag Mustard", ["#D9A93E", "#3C3E42", "#F3EEE3"]],
    ["Circles Blush", ["#E8C4C0", "#6B4362", "#F7F4EC"]], ["Grid Mono", ["#161616", "#F6F5F0", "#6F7780"]], ["Arc Terracotta", ["#C46A4A", "#F2C6A8", "#3F5B45"]],
  ]],
  ["persian", 8, [450, 1400], [
    ["Tabriz Red", ["#8E2F2F", "#1F2E4F", "#E6D2A8"]], ["Kashan Navy", ["#1F2E4F", "#8E2F2F", "#E6D2A8"]], ["Isfahan Ivory", ["#E6D2A8", "#8E2F2F", "#2E6B4F"]],
    ["Heriz Rust", ["#A04E2C", "#23395B", "#EFE0C2"]], ["Kashmiri Garden", ["#6E2A30", "#2E6B4F", "#E9D5A9"]], ["Nain Blue", ["#3B4A7A", "#EFE8DA", "#A7834A"]],
    ["Mashad Wine", ["#5A1F2A", "#C9962E", "#1F2E4F"]], ["Qum Silk Beige", ["#D9C3A6", "#6B4362", "#2F5E9E"]],
  ]],
  ["moroccan", 6, [250, 650], [
    ["Beni Ourain", ["#F1ECE2", "#2B2B2B", "#C9C0B0"]], ["Azilal Bright", ["#F1ECE2", "#C8417B", "#E0A526"]], ["Boucherouite", ["#C8417B", "#2F7F86", "#E6892E"]],
    ["Kilim Atlas", ["#A04E2C", "#F1ECE2", "#23395B"]], ["Mrirt Grey", ["#B3B4B2", "#4B4E52", "#EDEAE0"]], ["Trellis Cream", ["#F1E5C6", "#8A6E5A", "#EFE8DA"]],
  ]],
  ["dhurrie", 6, [120, 320], [
    ["Panipat Stripe", ["#C46A4A", "#F1E5C6", "#23395B"]], ["Jaipur Indigo", ["#3B4A7A", "#EFE8DA", "#C9962E"]], ["Rajasthani Mustard", ["#D9A93E", "#8E3B2E", "#EFE8DA"]],
    ["Cotton Grey Dhurrie", ["#9C9C98", "#EFE8DA", "#3A3D42"]], ["Flatweave Teal", ["#2F7F86", "#F1E5C6", "#A04E2C"]], ["Kutch Motif", ["#7A3B26", "#E6D2A8", "#24324F"]],
  ]],
  ["plain", 4, [90, 260], [
    ["Natural Jute", ["#C5A572", "#B3925F", "#D6BC8E"]], ["Sisal Sand", ["#D8C3A5", "#C8B08E", "#E2CDA9"]], ["Wool Oatmeal", ["#D9CBB1", "#CDBEA2", "#E3D6BE"]], ["Charcoal Loop", ["#4B4E52", "#3A3D42", "#5A5D61"]],
  ]],
  ["botanical", 4, [220, 600], [
    ["Palm Leaf", ["#3F5B45", "#EFE8DA", "#8FA89A"]], ["Lotus Pond", ["#2F7F86", "#E8C4C0", "#EFE8DA"]], ["Paisley Bloom", ["#6E2A30", "#C9962E", "#EFE0C2"]], ["Vine Ivory", ["#F1ECE2", "#6E7B4C", "#C46A4A"]],
  ]],
];
export const RUGS: Rug[] = RUG_DEFS.flatMap(([style, , rate, items]) =>
  items.map(([name, colors], i) => ({ id: `rug-${slug(name)}`, name, style, colors, seed: i * 7 + style.length, pricePerSqft: rate })));
export const RUG_SIZES: { id: string; label: string; w: number; h: number }[] = [
  { id: "4x6", label: "4 × 6 ft", w: 1219, h: 1829 }, { id: "6x9", label: "6 × 9 ft", w: 1829, h: 2743 }, { id: "8x10", label: "8 × 10 ft", w: 2438, h: 3048 },
];
export const rugById = (id?: string) => RUGS.find((r) => r.id === id) ?? RUGS[0];

// ---- City rate cards (labour ₹/hour by trade, and a material multiplier) --------------
export type Trade = "painting" | "flooring" | "carpentry" | "upholstery" | "polish" | "electrical" | "civil";
export type RateCard = { city: string; labourPerHour: Record<Trade, number>; materialFactor: number; updated: string; source: string };
const base: Record<Trade, number> = { painting: 110, flooring: 140, carpentry: 180, upholstery: 170, polish: 150, electrical: 160, civil: 120 };
const card = (city: string, labourFactor: number, materialFactor: number): RateCard => ({
  city, materialFactor, updated: RATES_UPDATED, source: "Nightingale indicative rate card",
  labourPerHour: Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Math.round(v * labourFactor)])) as Record<Trade, number>,
});
export const RATE_CARDS: RateCard[] = [
  card("Mumbai", 1.25, 1.08), card("Delhi NCR", 1.15, 1.04), card("Bengaluru", 1.18, 1.05), card("Pune", 1.08, 1.02),
  card("Hyderabad", 1.05, 1.0), card("Chennai", 1.06, 1.02), card("Kolkata", 0.95, 0.98), card("Ahmedabad", 0.95, 0.97),
  card("Jaipur", 0.88, 0.95), card("Lucknow", 0.85, 0.95), card("Chandigarh", 1.0, 1.0), card("Kochi", 1.02, 1.01),
];
export const GST_RATE = 0.18;
export const rateCard = (city?: string) => RATE_CARDS.find((c) => c.city === city) ?? RATE_CARDS[0];

// Indicative metro-India installed rates (material + labour), editable per firm later.
// Ranges are shown, never a single false-precise number.

export type WallColor = { id: string; name: string; hex: string };
export const WALL_COLORS: WallColor[] = [
  { id: "ivory-white", name: "Ivory White", hex: "#F3EEE3" },
  { id: "warm-white", name: "Warm White", hex: "#EFE6D6" },
  { id: "linen", name: "Linen", hex: "#E6DCC8" },
  { id: "sand-beige", name: "Sand Beige", hex: "#D8C3A5" },
  { id: "terracotta", name: "Terracotta", hex: "#C46A4A" },
  { id: "sage-green", name: "Sage Green", hex: "#A8B89A" },
  { id: "olive", name: "Olive", hex: "#7D8455" },
  { id: "mint", name: "Mint", hex: "#CDE6D3" },
  { id: "sky-blue", name: "Sky Blue", hex: "#A9C8E0" },
  { id: "powder-blue", name: "Powder Blue", hex: "#CFE0EC" },
  { id: "teal", name: "Teal", hex: "#2F7F86" },
  { id: "navy", name: "Navy", hex: "#23395B" },
  { id: "blush-pink", name: "Blush Pink", hex: "#E8C4C0" },
  { id: "lavender", name: "Lavender", hex: "#C9C0DE" },
  { id: "mustard", name: "Mustard", hex: "#D9A93E" },
  { id: "light-grey", name: "Light Grey", hex: "#C9CBCE" },
  { id: "charcoal", name: "Charcoal", hex: "#3A3D42" },
];

export type FloorMaterial = {
  id: string;
  name: string;
  hex: string;
  pattern: "wood" | "tile" | "stone" | "plain" | "grass";
  ratePerSqft: [number, number]; // ₹ installed
  wastage: number; // fraction
};
export const FLOORS: FloorMaterial[] = [
  { id: "vitrified-tile", name: "Vitrified Tile", hex: "#E9E4DA", pattern: "tile", ratePerSqft: [90, 160], wastage: 0.08 },
  { id: "ceramic-antiskid", name: "Anti-skid Ceramic", hex: "#BFB8AC", pattern: "tile", ratePerSqft: [60, 110], wastage: 0.08 },
  { id: "italian-marble", name: "Italian Marble", hex: "#EEEAE3", pattern: "stone", ratePerSqft: [300, 650], wastage: 0.1 },
  { id: "indian-marble", name: "Indian Marble", hex: "#E4DED2", pattern: "stone", ratePerSqft: [160, 300], wastage: 0.1 },
  { id: "granite", name: "Granite", hex: "#4A4744", pattern: "stone", ratePerSqft: [150, 300], wastage: 0.08 },
  { id: "oak", name: "Oak Wood", hex: "#C8A26E", pattern: "wood", ratePerSqft: [250, 450], wastage: 0.08 },
  { id: "walnut", name: "Walnut Wood", hex: "#6B4A33", pattern: "wood", ratePerSqft: [350, 600], wastage: 0.08 },
  { id: "teak", name: "Teak Wood", hex: "#9A6A3A", pattern: "wood", ratePerSqft: [400, 750], wastage: 0.08 },
  { id: "kota-stone", name: "Kota Stone", hex: "#8F9488", pattern: "stone", ratePerSqft: [70, 120], wastage: 0.06 },
  { id: "concrete", name: "Polished Concrete", hex: "#9C9C98", pattern: "plain", ratePerSqft: [120, 220], wastage: 0.03 },
  { id: "grass", name: "Lawn", hex: "#5E8C4A", pattern: "grass", ratePerSqft: [0, 0], wastage: 0 },
];

/** Paint: putty + primer + 2 coats premium emulsion, ₹ per sqft of wall */
export const PAINT_RATE_PER_SQFT: [number, number] = [22, 35];
/** Share of gross wall area taken by doors/windows (deducted before costing). */
export const OPENING_DEDUCTION = 0.15;

export const wallColor = (id: string) => WALL_COLORS.find((c) => c.id === id) ?? WALL_COLORS[0];
export const floorMaterial = (id: string) => FLOORS.find((f) => f.id === id) ?? FLOORS[0];

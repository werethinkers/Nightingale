import { FLOORS, OPENING_DEDUCTION, PAINT_RATE_PER_SQFT, floorMaterial } from "./materials";
import { MM_PER_FT, SQFT_PER_SQM } from "./units";

export type RoomKind =
  | "bedroom" | "living" | "dining" | "kitchen" | "toilet" | "puja" | "stair"
  | "utility" | "wash" | "porch" | "sitout" | "garden" | "other";

export type Room = {
  id: string;
  name: string;
  kind: RoomKind;
  x: number; y: number; w: number; h: number; // mm, y grows "down" the sheet (north at top)
  wallColor: string;
  floor: string;
  /** Dimension text exactly as written on the source drawing, kept for comparison. */
  labelled?: string;
};

export type FurnitureKind =
  | "sofa" | "bed" | "single-bed" | "dining-table" | "coffee-table" | "wardrobe"
  | "tv-unit" | "desk" | "armchair" | "rug" | "plant" | "car";

export type Furniture = {
  id: string; kind: FurnitureKind; roomId?: string;
  x: number; y: number; w: number; h: number; rot: 0 | 90;
};

export type CadText = { x: number; y: number; h: number; text: string; layer: number };
export type CadData = {
  layers: { name: string; visible: boolean; isWall: boolean }[];
  /** flat array: x1,y1,x2,y2,layer, x1,y1,... (mm, already in sheet coords: y down) */
  segs: number[];
  texts: CadText[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  units: string;
  source: string;
};

export type Underlay = { src: string; x: number; y: number; w: number; h: number; opacity: number };

export type Plan = {
  version: 1;
  name: string;
  width: number; // mm (sheet extents)
  height: number;
  wallHeight: number;
  rooms: Room[];
  furniture: Furniture[];
  underlay?: Underlay;
  cad?: CadData;
  notes?: string[];
};

export const FURNITURE_CATALOG: Record<FurnitureKind, { name: string; w: number; h: number; color: string; height: number; aliases: string[] }> = {
  sofa: { name: "Sofa (3-seater)", w: 2100, h: 900, color: "#B9A58A", height: 850, aliases: ["sofa", "couch", "settee"] },
  bed: { name: "Queen bed", w: 1650, h: 2100, color: "#8C8F96", height: 500, aliases: ["bed", "queen bed", "double bed", "palang"] },
  "single-bed": { name: "Single bed", w: 1000, h: 2000, color: "#8C8F96", height: 450, aliases: ["single bed", "kids bed"] },
  "dining-table": { name: "Dining table (6)", w: 1800, h: 900, color: "#6B4A33", height: 750, aliases: ["dining table", "table", "dining set"] },
  "coffee-table": { name: "Coffee table", w: 1000, h: 550, color: "#6B4A33", height: 420, aliases: ["coffee table", "center table", "centre table"] },
  wardrobe: { name: "Wardrobe", w: 1800, h: 600, color: "#7A6B5A", height: 2100, aliases: ["wardrobe", "almirah", "closet", "cupboard"] },
  "tv-unit": { name: "TV unit", w: 1800, h: 450, color: "#3A3D42", height: 500, aliases: ["tv unit", "tv", "television", "tv cabinet"] },
  desk: { name: "Study desk", w: 1200, h: 600, color: "#9A6A3A", height: 750, aliases: ["desk", "study table", "study desk", "work desk"] },
  armchair: { name: "Armchair", w: 800, h: 800, color: "#C9B79C", height: 800, aliases: ["armchair", "arm chair", "chair", "lounge chair"] },
  rug: { name: "Rug 8×5 ft", w: 2440, h: 1520, color: "#A2553D", height: 10, aliases: ["rug", "carpet", "dhurrie", "durrie"] },
  plant: { name: "Planter", w: 450, h: 450, color: "#4F7A3A", height: 1100, aliases: ["plant", "planter", "pot"] },
  car: { name: "Car", w: 1800, h: 4400, color: "#C8CCD2", height: 1500, aliases: ["car", "gaadi"] },
};

let idSeq = 0;
export const uid = (p: string) => `${p}_${Date.now().toString(36)}${(idSeq++).toString(36)}`;

export const roomAreaSqft = (r: Room) => (r.w * r.h) / 1e6 * SQFT_PER_SQM;
export const roomAreaSqm = (r: Room) => (r.w * r.h) / 1e6;
export const isOutdoor = (r: Room) => r.kind === "garden" || r.kind === "porch" || r.kind === "sitout";

export type CostLine = { roomId: string; room: string; item: string; qty: number; unit: string; low: number; high: number };

/** Transparent cost model: quantity × rate range, per line. */
export function costBreakdown(plan: Plan): { lines: CostLine[]; low: number; high: number } {
  const lines: CostLine[] = [];
  for (const r of plan.rooms) {
    const f = floorMaterial(r.floor);
    const area = roomAreaSqft(r);
    if (f.ratePerSqft[1] > 0) {
      const qty = area * (1 + f.wastage);
      lines.push({ roomId: r.id, room: r.name, item: `${f.name} floor (+${Math.round(f.wastage * 100)}% wastage)`, qty, unit: "sqft", low: qty * f.ratePerSqft[0], high: qty * f.ratePerSqft[1] });
    }
    if (!isOutdoor(r) && r.kind !== "stair") {
      const perimFt = (2 * (r.w + r.h)) / MM_PER_FT;
      const wallSqft = perimFt * (plan.wallHeight / MM_PER_FT) * (1 - OPENING_DEDUCTION);
      lines.push({ roomId: r.id, room: r.name, item: "Wall paint (putty, primer, 2 coats)", qty: wallSqft, unit: "sqft", low: wallSqft * PAINT_RATE_PER_SQFT[0], high: wallSqft * PAINT_RATE_PER_SQFT[1] });
    }
  }
  return { lines, low: lines.reduce((s, l) => s + l.low, 0), high: lines.reduce((s, l) => s + l.high, 0) };
}

export type Issue = { level: "warn" | "error"; text: string; ids: string[] };

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 1 && oy > 1 ? { ox, oy } : null;
};

/** Geometry checks: room overlaps, furniture outside its room, tight walkways (< 600 mm). */
export function checkPlan(plan: Plan): Issue[] {
  const issues: Issue[] = [];
  const rooms = plan.rooms;
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++) {
      const o = overlap(rooms[i], rooms[j]);
      if (o && Math.min(o.ox, o.oy) > 50)
        issues.push({ level: "error", text: `${rooms[i].name} overlaps ${rooms[j].name} by ${Math.round(Math.min(o.ox, o.oy))} mm`, ids: [rooms[i].id, rooms[j].id] });
    }
  for (const f of plan.furniture) {
    const r = rooms.find((x) => x.id === f.roomId);
    if (!r) continue;
    const inside = f.x >= r.x - 1 && f.y >= r.y - 1 && f.x + f.w <= r.x + r.w + 1 && f.y + f.h <= r.y + r.h + 1;
    if (!inside) issues.push({ level: "error", text: `${FURNITURE_CATALOG[f.kind].name} sticks out of ${r.name}`, ids: [f.id, r.id] });
    else {
      const gaps = [f.x - r.x, r.x + r.w - (f.x + f.w), f.y - r.y, r.y + r.h - (f.y + f.h)];
      const tight = gaps.filter((g) => g > 1 && g < 600);
      if (f.kind !== "rug" && f.kind !== "plant" && tight.length >= 3)
        issues.push({ level: "warn", text: `${FURNITURE_CATALOG[f.kind].name} in ${r.name} leaves less than 600 mm walkway on ${tight.length} sides`, ids: [f.id] });
    }
  }
  return issues;
}

/** Place a furniture item centred in a room; returns null if it can't fit with 300 mm clearance. */
export function placeFurniture(kind: FurnitureKind, room: Room): Furniture | null {
  const c = FURNITURE_CATALOG[kind];
  let w = c.w, h = c.h, rot: 0 | 90 = 0;
  const fits = (ww: number, hh: number) => ww + 300 <= room.w && hh + 300 <= room.h;
  if (!fits(w, h)) {
    if (fits(h, w)) { [w, h] = [h, w]; rot = 90; } else return null;
  }
  return { id: uid("f"), kind, roomId: room.id, x: Math.round(room.x + (room.w - w) / 2), y: Math.round(room.y + (room.h - h) / 2), w, h, rot };
}

// ---------------------------------------------------------------------------
// Sample: the 50'×48' south-facing 3BHK image, traced room by room.
// Pixel rectangles were read off the 447 px image; the plot outline spans
// x 30→432 px (= 50'-0") and y 31→402 px (= 48'-0"), so x and y have their
// own scale. Room sizes are therefore *measured from the drawing*; the
// dimension text printed on the image is kept in `labelled` for comparison.
// ---------------------------------------------------------------------------
const PX = { x0: 30, y0: 31, x1: 432, y1: 402 };
const PLOT_W = 50 * MM_PER_FT;
const PLOT_H = 48 * MM_PER_FT;
const sx = PLOT_W / (PX.x1 - PX.x0);
const sy = PLOT_H / (PX.y1 - PX.y0);
const tr = (x0: number, y0: number, x1: number, y1: number) => ({
  x: Math.round((x0 - PX.x0) * sx), y: Math.round((y0 - PX.y0) * sy),
  w: Math.round((x1 - x0) * sx), h: Math.round((y1 - y0) * sy),
});

export function sampleImagePlan(imageSrc?: string): Plan {
  const R = (id: string, name: string, kind: RoomKind, px: [number, number, number, number], floor: string, wallColor: string, labelled?: string): Room =>
    ({ id, name, kind, ...tr(...px), floor, wallColor, labelled });
  const rooms: Room[] = [
    R("bed2", "Bedroom 2", "bedroom", [30, 31, 147, 136], "oak", "warm-white", `14'-0" × 12'-0"`),
    R("toilet1", "Toilet 1", "toilet", [147, 31, 188, 105], "ceramic-antiskid", "light-grey", `5'-0" × 8'-0"`),
    R("stair", "Staircase", "stair", [188, 31, 250, 105], "granite", "warm-white"),
    R("puja", "Puja", "puja", [250, 31, 288, 105], "indian-marble", "ivory-white", `6'-0" × 5'-0"`),
    R("master", "Master Bedroom", "bedroom", [288, 31, 432, 136], "walnut", "linen", `14'-6" × 12'-0"`),
    R("toilet2", "Toilet 2", "toilet", [30, 136, 118, 178], "ceramic-antiskid", "light-grey", `9'-0" × 5'-0"`),
    R("bed3", "Bedroom 3", "bedroom", [30, 178, 147, 270], "oak", "powder-blue", `14'-0" × 12'-0"`),
    R("living", "Living", "living", [147, 136, 288, 305], "vitrified-tile", "warm-white", `16'-0" × 16'-6"`),
    R("dining", "Dining", "dining", [288, 136, 355, 240], "vitrified-tile", "warm-white", `14'-0" × 12'-0"`),
    R("toilet3", "Toilet 3", "toilet", [355, 136, 432, 185], "ceramic-antiskid", "light-grey", `9'-0" × 5'-0"`),
    R("wash", "Wash", "wash", [380, 185, 432, 225], "ceramic-antiskid", "light-grey", `6'-0" × 5'-0"`),
    R("kitchen", "Kitchen", "kitchen", [288, 240, 380, 312], "vitrified-tile", "ivory-white", `14'-0" × 10'-0"`),
    R("utility", "Utility", "utility", [380, 225, 432, 312], "kota-stone", "light-grey", `6'-0" × 7'-6"`),
    R("porch", "Porch", "porch", [30, 270, 147, 402], "concrete", "light-grey"),
    R("sitout", "Sit-out", "sitout", [147, 305, 288, 402], "kota-stone", "warm-white", `16'-0" × 8'-0"`),
    R("garden", "Garden", "garden", [288, 312, 432, 402], "grass", "light-grey"),
  ];
  const plan: Plan = {
    version: 1, name: "3BHK · 50'×48' South-facing", width: PLOT_W, height: PLOT_H, wallHeight: 2700,
    rooms, furniture: [],
    notes: [
      "Traced from the uploaded image. Room sizes are measured from the drawing; the image is not drawn to scale, so some differ from the printed dimensions.",
    ],
  };
  const add = (kind: FurnitureKind, roomId: string) => {
    const r = rooms.find((x) => x.id === roomId)!;
    const f = placeFurniture(kind, r);
    if (f) plan.furniture.push(f);
  };
  add("bed", "bed2"); add("bed", "master"); add("bed", "bed3");
  add("sofa", "living"); add("dining-table", "dining"); add("car", "porch");
  if (imageSrc) plan.underlay = { src: imageSrc, x: -PX.x0 * sx, y: -PX.y0 * sy, w: 447 * sx, h: 447 * sy, opacity: 0.35 };
  return plan;
}

export function blankPlan(): Plan {
  const w = 4800, h = 3600;
  return {
    version: 1, name: "Untitled room", width: w + 2000, height: h + 2000, wallHeight: 2700,
    rooms: [{ id: uid("r"), name: "Living Room", kind: "living", x: 1000, y: 1000, w, h, floor: "oak", wallColor: "warm-white" }],
    furniture: [],
  };
}

export { FLOORS };

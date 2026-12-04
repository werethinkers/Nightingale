// Style presets (blueprint UX #2, step 4: "the magic step"). Choosing one fills the project
// palette, so every room that references the palette restyles at once.
import type { Plan } from "./plan";
import { isOutdoor, isWet } from "./plan";

export type StyleId = "minimal" | "warm-earthy" | "industrial" | "boho" | "traditional" | "eclectic";
export type StylePreset = {
  id: StyleId; name: string; blurb: string;
  palette: { primaryWall: string; accentWall: string; floor: string; wetFloor: string; fabric: string; metal: string; wood: string };
  rug: string; swatch: string[];
};

export const STYLES: StylePreset[] = [
  { id: "minimal", name: "Minimal", blurb: "Chalk white, pale oak, charcoal accents", rug: "rug-wool-oatmeal",
    palette: { primaryWall: "chalk-white", accentWall: "dove-grey", floor: "maple", wetFloor: "ceramic-antiskid", fabric: "fab-linen-ivory", metal: "met-matte-black", wood: "wd-ash" }, swatch: ["#F6F5F0", "#D9B98C", "#3C3E42", "#B3B4B2"] },
  { id: "warm-earthy", name: "Warm Earthy", blurb: "Walnut floor, warm white walls, jute rug, amber accents", rug: "rug-natural-jute",
    palette: { primaryWall: "warm-white", accentWall: "terracotta", floor: "walnut", wetFloor: "athangudi", fabric: "fab-velvet-mustard", metal: "met-antique-brass", wood: "wd-walnut" }, swatch: ["#EFE6D6", "#6B4A33", "#C5A572", "#C9822B"] },
  { id: "industrial", name: "Industrial", blurb: "Polished concrete, slate grey, leather and black metal", rug: "rug-charcoal-loop",
    palette: { primaryWall: "stone-wash", accentWall: "slate", floor: "concrete", wetFloor: "slate-floor", fabric: "fab-leather-rust", metal: "met-matte-black", wood: "wd-oak" }, swatch: ["#9C9C98", "#6F7780", "#A04E2C", "#232325"] },
  { id: "boho", name: "Boho", blurb: "Terracotta, mustard, cane and Moroccan rugs", rug: "rug-boucherouite",
    palette: { primaryWall: "biscuit", accentWall: "terracotta", floor: "oak", wetFloor: "cement-tile", fabric: "fab-silk-blend-mustard", metal: "met-brushed-brass", wood: "wd-mango-wood" }, swatch: ["#E2C9A2", "#C46A4A", "#D9A93E", "#C9A46A"] },
  { id: "traditional", name: "Traditional", blurb: "Cream walls, marble floor, sheesham and Persian rugs", rug: "rug-tabriz-red",
    palette: { primaryWall: "cream", accentWall: "maroon", floor: "indian-marble", wetFloor: "ceramic-antiskid", fabric: "fab-velvet-rust", metal: "met-antique-gold", wood: "wd-sheesham" }, swatch: ["#F1E5C6", "#E4DED2", "#7A4E2E", "#8E2F2F"] },
  { id: "eclectic", name: "Eclectic", blurb: "Herringbone oak, sage and mustard, botanical prints", rug: "rug-palm-leaf",
    palette: { primaryWall: "sage-green", accentWall: "mustard", floor: "oak-herringbone", wetFloor: "cement-tile", fabric: "fab-velvet-emerald", metal: "met-polished-brass", wood: "wd-teak" }, swatch: ["#A8B89A", "#BF955F", "#D9A93E", "#2E6B4F"] },
];
export const styleById = (id?: string) => STYLES.find((s) => s.id === id);

/** Apply a style: fill the palette and point rooms and furniture at it. Returns a new plan. */
export function applyStyle(plan: Plan, id: StyleId): Plan {
  const s = styleById(id);
  if (!s) return plan;
  const p = structuredClone(plan);
  p.style = id;
  p.palette = {
    ...p.palette,
    "primary-wall": { label: "Primary wall", kind: "wall", materialId: s.palette.primaryWall },
    "accent-wall": { label: "Accent wall", kind: "wall", materialId: s.palette.accentWall },
    floor: { label: "Main floor", kind: "floor", materialId: s.palette.floor },
    "wet-floor": { label: "Wet-area floor", kind: "floor", materialId: s.palette.wetFloor },
    fabric: { label: "Accent fabric", kind: "fabric", materialId: s.palette.fabric },
    metal: { label: "Metal accents", kind: "accent", materialId: s.palette.metal },
  };
  for (const r of p.rooms) {
    if (isOutdoor(r)) continue;
    r.wallColor = r.kind === "living" ? "palette:accent-wall" : "palette:primary-wall";
    r.floor = isWet(r) ? "palette:wet-floor" : r.kind === "stair" ? r.floor : "palette:floor";
  }
  for (const f of p.furniture) {
    if (!f.params) continue;
    if ("fabric" in f.params) f.params.fabric = s.palette.fabric;
    if ("frameWood" in f.params) f.params.frameWood = s.palette.wood;
    if ("nailheadFinish" in f.params && f.params.nailheadFinish !== "none") f.params.nailheadFinish = s.palette.metal;
    if ("legCollar" in f.params && f.params.legCollar !== "none") f.params.legCollar = s.palette.metal;
    if ("handle" in f.params && f.params.handle !== "none") f.params.handle = s.palette.metal;
    if (f.kind === "rug") f.rug = { patternId: s.rug };
  }
  return p;
}

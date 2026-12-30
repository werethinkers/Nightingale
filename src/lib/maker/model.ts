// Arqzen product maker: the one model behind the 3D view, the design sheet, the CAD file and the BOQ.
// A product is a list of real cut parts. Nothing downstream invents a size: everything is measured from these parts.
// Millimetres. x = left to right, y = up from the floor, z = back to front. The product is centred on x and z.

import { meshVolume, type Mesh } from "./mesh";
import type { Finish } from "./spec";
import type { Detail } from "./details";

export type V3 = [number, number, number];
export type Params = Record<string, number | string>;
export type Role = "color" | "wood" | "stone" | "metal" | "inside" | "dark" | "mattress" | "accent" | "print" | "frame" | "web";

export type MatKind = "sheet" | "timber" | "stone" | "metal" | "cover" | "cushion" | "bought" | "core" | "area";
export type Mat = { name: string; kind: MatKind; t?: number; rate: number; unit: string; /** kg/m³, for metal bought by weight. */ dense?: number };
/** Indicative 2026 Indian trade rates in rupees, before the city factor. Shown as estimates and editable in the BOQ. */
export const MATS = {
  ply18: { name: "BWR plywood 18 mm", kind: "sheet", t: 18, rate: 3500, unit: "sheet" },
  ply12: { name: "BWR plywood 12 mm", kind: "sheet", t: 12, rate: 2500, unit: "sheet" },
  ply6: { name: "BWR plywood 6 mm", kind: "sheet", t: 6, rate: 1500, unit: "sheet" },
  timber: { name: "Seasoned hardwood", kind: "timber", rate: 2800, unit: "cft" },
  stone: { name: "Polished stone", kind: "stone", rate: 4200, unit: "m²" },
  metal: { name: "Mild steel, powder coated", kind: "metal", rate: 160, unit: "kg" },
  cover: { name: "Foam and fabric cover", kind: "cover", rate: 0, unit: "m²" },
  cushion: { name: "Foam cushion, fabric cover", kind: "cushion", rate: 0, unit: "m³" },
  mdf18: { name: "MDF 18 mm", kind: "sheet", t: 18, rate: 2300, unit: "sheet" },
  mdf12: { name: "MDF 12 mm", kind: "sheet", t: 12, rate: 1650, unit: "sheet" },
  mdf6: { name: "MDF 6 mm", kind: "sheet", t: 6, rate: 950, unit: "sheet" },
  core: { name: "Built-up board core", kind: "core", rate: 62000, unit: "m³" },
  cast: { name: "Cast stone or concrete", kind: "core", rate: 55000, unit: "m³" },
  brass: { name: "Solid brass", kind: "metal", rate: 780, unit: "kg", dense: 8500 },
  stainless: { name: "Stainless steel 304", kind: "metal", rate: 330, unit: "kg", dense: 7900 },
  aluminium: { name: "Aluminium", kind: "metal", rate: 340, unit: "kg", dense: 2700 },
  glass: { name: "Toughened glass", kind: "area", rate: 2600, unit: "m²" },
  acrylic: { name: "Acrylic sheet", kind: "area", rate: 4800, unit: "m²" },
  cane: { name: "Woven cane", kind: "area", rate: 1500, unit: "m²" },
  cladding: { name: "Skin, glued on", kind: "area", rate: 2400, unit: "m²" },
  bought: { name: "Bought item", kind: "bought", rate: 0, unit: "pcs" },
} satisfies Record<string, Mat>;
export type MatId = keyof typeof MATS;
export const SHEET: [number, number] = [2440, 1220];

export type Part = {
  no: number; id: string; name: string; mat: MatId; role: Role;
  /** box, soft (a padded box), taper (square leg narrowing to `tip`), round (turned from `profile`), mesh (any curved solid). */
  shape: "box" | "soft" | "taper" | "round" | "mesh";
  size: V3; at: V3[];
  /** Turned parts: [radius, height from the part's bottom], bottom to top. */
  profile?: [number, number][];
  /** Wall thickness of a hollow turned part. */
  wall?: number;
  axis?: "x" | "y";
  tip?: number;
  /** Curved solids, measured from the part's centre. */
  mesh?: Mesh;
  /** Cords are drawn as single lines along these paths. */
  wires?: V3[][];
  /** Curved parts: how many pieces to make and the blank each is cut from. */
  pieces?: { n: number; cut: V3 };
  /** Heights on a curved part that a dimension may point to. Checked against the real shape. */
  feature?: { y?: number[] };
  explode: V3;
  /** Shown faces that get laminate, and edges that get banding, for the BOQ. */
  front?: boolean;
  /** Handles and similar sit outside the overall size, as furniture is always quoted. */
  outside?: boolean;
  /** Drawn for scale, not made or bought here (a mattress). */
  loose?: boolean;
  note?: string;
  /** The part's own finish, for pieces that were not made from a template. */
  look?: Finish;
  /** Built in, so not seen until the piece is opened up. */
  inner?: boolean;
  /** Copies that face different ways, each measured from its own centre. `mesh` holds them all together. */
  copies?: { mesh: Mesh; at: V3 }[];
};
export type Hardware = { id: string; name: string; qty: number; unit: string; rate: number };
export type DimChain = { view: "front" | "side" | "top"; dir: "h" | "v"; stops: number[] };
export type DetailId = "corner" | "shelf" | "hinge" | "drawer" | "leg" | "seat" | "arm" | "tabletop" | "column" | "glide" | "deck" | "track" | "backjoint" | "seam" | "fill";
export type Design = {
  template: string; name: string; code: string; params: Params;
  W: number; D: number; H: number;
  parts: Part[]; hardware: Hardware[]; dims: DimChain[]; details: DetailId[]; sectionX: number;
  laminate: boolean; hours: { carpentry: number; upholstery: number; polish: number };
  /** Numbers the checks compare with standard practice. */
  facts: Record<string, number>;
  notes: string[];
  /** Set when the choices can't work together, in words a customer understands. */
  problem?: string;
  /** Details drawn for this piece alone. */
  drawn?: Detail[];
  /** A fuller product name, when the choices change what it is. */
  title?: string;
};

export type NumDef = { key: string; label: string; kind: "num"; unit: "mm" | "count" | "deg" | "%"; min: number; max: number; step: number; def: number; words: string[]; size?: boolean; hint?: string; when?: (p: Params) => boolean };
export type EnumDef = { key: string; label: string; kind: "enum"; def: string; words: string[]; /** Also takes an exact colour like #D8CDBC. */ free?: boolean; options: { v: string; label: string; words: string[]; hex?: string }[]; when?: (p: Params) => boolean };
export type ParamDef = NumDef | EnumDef;

export type Template = {
  id: string; name: string; code: string; blurb: string; words: string[]; params: ParamDef[];
  /** Settings that travel with the piece but are not shown as controls. */
  base?: Params;
  build: (p: Params) => Omit<Design, "template" | "name" | "code" | "params">;
};

// ------------------------------------------------------------------ colours
const c = (v: string, label: string, hex: string, words: string[] = []) => ({ v, label, hex, words: [label.toLowerCase(), ...words] });
export const PALETTE = [
  c("terracotta", "Terracotta", "#A9482F", ["orange", "rust", "brick"]), c("olive", "Olive green", "#6B7A3A", ["green", "olive"]), c("sage", "Sage", "#A9B79A", ["light green"]),
  c("walnut-brown", "Cocoa brown", "#6E4A33", ["brown", "cocoa"]), c("mustard", "Mustard", "#CFA145", ["yellow"]), c("ink-blue", "Ink blue", "#35567D", ["blue", "navy"]),
  c("wine", "Wine red", "#8E1F24", ["red", "wine", "maroon", "burgundy"]), c("ivory", "Ivory", "#E9E2D3", ["white", "cream", "off white", "beige"]), c("stone-grey", "Stone grey", "#8C8982", ["grey", "gray"]),
  c("charcoal", "Charcoal", "#3A3937", ["black", "dark grey", "dark gray"]), c("blush", "Blush pink", "#D9A59A", ["pink"]), c("cobalt", "Cobalt blue", "#2340A0", ["royal blue", "electric blue", "bright blue"]), c("sand", "Sand", "#CDBFA9", ["tan", "taupe", "oatmeal"]),
];
export const WOODS = [
  c("teak", "Teak", "#A9743F", ["sagwan", "sagaun"]), c("sheesham", "Sheesham", "#7B4A2D", ["rosewood", "shisham"]), c("walnut", "Walnut", "#5A3A28"),
  c("oak", "Oak", "#C49A66"), c("beech", "Beech", "#D3AC7C"), c("mahogany", "Mahogany", "#6A2F22"), c("wenge", "Wenge", "#33241D", ["dark wood", "ebony", "black wood", "dark brown wood"]),
];
/** Timber price against the base rate. */
export const WOOD_RATE: Record<string, number> = { teak: 1.75, sheesham: 1, walnut: 2.6, oak: 1.9, beech: 1, mahogany: 1.35, wenge: 2.4 };
export const colorDef = (label: string, def: string): EnumDef => ({ key: "color", label, kind: "enum", def, words: ["colour", "color", "fabric", "shade", "finish"], free: true, options: PALETTE });
export const woodDef = (def: string): EnumDef => ({ key: "wood", label: "Wood", kind: "enum", def, words: ["wood", "timber", "polish"], options: WOODS });
export const ROLE_HEX: Record<Exclude<Role, "color" | "wood" | "accent" | "print">, string> = { frame: "#C9A272", web: "#34322F", stone: "#E4DED2", metal: "#A98A52", inside: "#D9BF97", dark: "#2B2A29", mattress: "#F2EFE9" };
export const HEX = /^#[0-9a-f]{6}$/i;
export const colourHex = (v: unknown) => (HEX.test(String(v)) ? String(v) : PALETTE.find((x) => x.v === v)?.hex ?? PALETTE[0].hex);
/** A colour in words. An exact colour is described by its nearest name. */
export function colourName(v: unknown): string {
  const named = PALETTE.find((x) => x.v === v); if (named) return named.label; if (!HEX.test(String(v))) return "";
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), a = rgb(String(v)), far = (h: string) => { const b = rgb(h); return 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2; };
  return `${[...PALETTE].sort((x, y) => far(x.hex) - far(y.hex))[0].label} (${String(v).toUpperCase()})`;
}
export function hexOf(d: Pick<Design, "params">, role: Role): string {
  if (role === "color" || role === "print") return colourHex(d.params.color);
  if (role === "accent") return colourHex(d.params.accent ?? "cobalt");
  if (role === "wood") return WOODS.find((x) => x.v === d.params.wood)?.hex ?? WOODS[0].hex;
  return ROLE_HEX[role];
}

// ------------------------------------------------------------------ parameters
export function defaults(t: Template): Params { return { ...t.base, ...Object.fromEntries(t.params.map((p) => [p.key, p.def])) }; }

/** Accept a value, or say exactly why not. Values are never silently bent to fit. */
export function validate(t: Template, key: string, value: number | string): { ok: true; value: number | string } | { ok: false; reason: string; nearest?: number } {
  const d = t.params.find((p) => p.key === key);
  if (!d) return { ok: false, reason: `This ${t.name.toLowerCase()} has no such setting.` };
  if (d.kind === "enum" && d.free && HEX.test(String(value))) return { ok: true, value: String(value).toUpperCase() };
  if (d.kind === "enum") return d.options.some((o) => o.v === value) ? { ok: true, value } : { ok: false, reason: `${d.label} can be ${d.options.map((o) => o.label).join(", ")}.` };
  const n = Number(value);
  if (!Number.isFinite(n)) return { ok: false, reason: `${d.label} needs a number.` };
  const v = Math.round(n / d.step) * d.step, u = d.unit === "mm" ? " mm" : d.unit === "deg" ? "°" : d.unit === "%" ? "%" : "";
  if (v < d.min || v > d.max) return { ok: false, reason: `${d.label} works from ${d.min} to ${d.max}${u}. ${v}${u} is outside that.${d.hint && v > d.max ? ` ${d.hint}` : ""}`, nearest: v < d.min ? d.min : d.max };
  return { ok: true, value: v };
}

const recent = new Map<string, Design>();
/** The same settings always give the same design, so the last few are kept. */
export function make(t: Template, params: Params = {}): Design {
  const p = { ...defaults(t), ...params }, key = `${t.id}${JSON.stringify(p)}`, have = recent.get(key); if (have) return have;
  const d = fresh(t, p); recent.set(key, d); if (recent.size > 12) recent.delete(recent.keys().next().value!); return d;
}
function fresh(t: Template, p: Params): Design {
  const b = t.build(p);
  return { template: t.id, name: b.title ?? t.name, code: t.code, params: p, ...b, parts: b.parts.map((x, i) => ({ ...x, no: i + 1 })) };
}

// ------------------------------------------------------------------ measuring
/** The colour a part is drawn in. */
export const tintOf = (d: Pick<Design, "params">, p: Part) => p.look?.colour ?? hexOf(d, p.role);
export type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
export const boxOf = (p: Part, at: V3): Box => ({ x0: at[0] - p.size[0] / 2, x1: at[0] + p.size[0] / 2, y0: at[1] - p.size[1] / 2, y1: at[1] + p.size[1] / 2, z0: at[2] - p.size[2] / 2, z1: at[2] + p.size[2] / 2 });
export function envelope(parts: Part[]): Box {
  const b: Box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const p of parts) for (const at of p.at) {
    const q = boxOf(p, at);
    b.x0 = Math.min(b.x0, q.x0); b.x1 = Math.max(b.x1, q.x1); b.y0 = Math.min(b.y0, q.y0); b.y1 = Math.max(b.y1, q.y1); b.z0 = Math.min(b.z0, q.z0); b.z1 = Math.max(b.z1, q.z1);
  }
  return b;
}
export const qtyOf = (p: Part) => p.pieces?.n ?? p.at.length;
/** Finished size as a workshop reads it: length × width × thickness. */
export function cutSize(p: Part): [number, number, number] {
  if (p.pieces) { const s = [...p.pieces.cut].sort((a, b) => b - a); return [s[0], s[1], s[2]]; }
  if (p.shape === "round") return p.axis === "x" ? [p.size[0], p.size[1], p.size[1]] : [p.size[1], p.size[0], p.size[0]];
  const s = [...p.size].sort((a, b) => b - a);
  return [s[0], s[1], s[2]];
}
/** Solid volume of one piece, mm³. */
export function volume(p: Part): number {
  if (p.mesh) return meshVolume(p.mesh) / qtyOf(p);
  if (p.shape === "round" && p.profile) {
    const f = (inset: number) => { let v = 0; for (let i = 1; i < p.profile!.length; i++) { const [r0, y0] = p.profile![i - 1], [r1, y1] = p.profile![i]; const a = Math.max(0, r0 - inset), b = Math.max(0, r1 - inset); v += (Math.PI * (y1 - y0) * (a * a + a * b + b * b)) / 3; } return v; };
    return f(0) - (p.wall ? f(p.wall) : 0);
  }
  if (p.shape === "taper") { const a = p.size[0] * p.size[2], k = p.tip ?? 1; return (p.size[1] * a * (1 + k + k * k)) / 3; }
  return p.size[0] * p.size[1] * p.size[2];
}
export const fmt = (n: number) => String(Math.round(n * 10) / 10);
export const sizeText = (p: Part) => {
  if (p.wires) return `Ø9 × ${fmt(Math.round(cutSize(p)[0]))} total`;
  if (p.shape === "round") return p.axis === "x" ? `Ø${fmt(p.size[1])} × ${fmt(p.size[0])}` : `Ø${fmt(p.size[0])} × ${fmt(p.size[1])}`;
  return cutSize(p).map(fmt).join(" × ");
};

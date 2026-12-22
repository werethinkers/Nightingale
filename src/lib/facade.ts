import type { Side } from "./plan";
// Facade treatments and the named facade surfaces the elevation draws. Kept free of three.js so the
// design layer (and tests) can use them; elevation-3d.tsx re-exports them.
export const FACADE_STYLES = ["Contemporary with louvers", "Modern box", "Traditional with jaali", "Modern classic"] as const;
export type FacadeStyle = (typeof FACADE_STYLES)[number];
export const facadeOf = (f?: string): FacadeStyle => (FACADE_STYLES as readonly string[]).includes(f ?? "") ? (f as FacadeStyle) : "Contemporary with louvers";

/** Every surface of the front elevation that takes its own colour. */
export const FACADE_SURFACES = ["main_wall", "plinth", "parapet", "coping", "slab_band", "sunshade", "feature", "feature_frame", "cladding", "glazing", "window_frame"] as const;
export type FacadeSurface = (typeof FACADE_SURFACES)[number];
export const FACADE_SURFACE_LABEL: Record<FacadeSurface, string> = {
  main_wall: "Main walls", plinth: "Plinth", parapet: "Parapet", coping: "Coping", slab_band: "Slab bands", sunshade: "Sunshades",
  feature: "Feature (louvers, box frame, jaali or pilasters)", feature_frame: "Feature frame", cladding: "Cladding panel", glazing: "Glazing", window_frame: "Window frames",
};

/** What each treatment draws today when nothing else is chosen. */
export function facadeDefaults(style: FacadeStyle): Record<FacadeSurface, string> {
  const base: Record<FacadeSurface, string> = {
    main_wall: "#E6E0D5", plinth: "#5F5A55", parapet: "#ECE7DE", coping: "#3D3A37", slab_band: "#2F2D2B", sunshade: "#DAD4CA",
    feature: "#9A6A3F", feature_frame: "#2F2D2B", cladding: "#7D7873", glazing: "#9FB8C8", window_frame: "#3A3D42",
  };
  if (style === "Modern box") return { ...base, feature: "#3A3A3D", feature_frame: "#3A3A3D", cladding: "#8B5E3C" };
  if (style === "Traditional with jaali") return { ...base, feature: "#C98F5A", feature_frame: "#8F5F36", cladding: "#C4A27A", sunshade: "#B9875A" };
  if (style === "Modern classic") return { ...base, feature: "#F3EEE4", feature_frame: "#E3DCCF", slab_band: "#F3EEE4", cladding: "#E3DCCF" };
  return base;
}

/** The facade the design layer chose: one treatment, a colour (and matched material) for each surface. */
export type ArchitectureFace = { label: string; concept: FacadeConcept; colors: Partial<Record<FacadeSurface,string>>; materials: string[]; features: string[]; imagePrompt: string };

export type FacadeDesign = {
  /** AI-authored faces, each independent and tied to plan openings. */
  sides?: Partial<Record<Side,ArchitectureFace>>;
  concept?: FacadeConcept;
  style: FacadeStyle;
  colors: Partial<Record<FacadeSurface, string>>;
  materials?: Partial<Record<FacadeSurface, string>>;
  /** Colour of the frame on each front window, by opening id. */
  frames?: Record<string, string>;
  lighting?: { kind: string; kelvin: number; target: string }[];
  notes?: string[];
};
export const facadeColors = (style: FacadeStyle, d?: FacadeDesign | null): Record<FacadeSurface, string> => ({ ...facadeDefaults(style), ...(d?.colors ?? {}) });


/** Where a move sits across the frontage: 0 is the left edge seen from the road, 1 the right. */
export type Span = { x0: number; x1: number };

/** Which storeys it covers, by index. from 0 is the ground floor; to is inclusive. */
export type Floors = { from: number; to: number };

export type FacadeElement =
  /** A horizontal band at each floor line. Deep ones read as cantilevered slabs and are most of what
   *  makes a contemporary house look layered rather than like a wall with holes in it. */
  | ({ t: "band"; project: number; colour?: string; material?: string } & Floors)
  /** A part of the front pushed forward or pulled back. Negative project recesses it. */
  | ({ t: "volume"; project: number; colour?: string; material?: string } & Span & Floors)
  /** Vertical fins, louvers or a jaali in front of the glass: the usual answer to a west sun. */
  | ({ t: "screen"; kind: "louver" | "fin" | "jaali"; spacing: number; framed?: boolean; colour?: string; material?: string } & Span & Floors)
  /** A panel of another material: stone, wood, exposed concrete. */
  | ({ t: "clad"; colour?: string; material?: string } & Span & Floors)
  /** Glazing read as a single plane rather than punched windows. */
  | ({ t: "glass"; colour?: string } & Span & Floors)
  /** A balcony, recessed into the volume or projecting from it. */
  | ({ t: "balcony"; depth: number; railing: "glass" | "metal" | "solid"; recessed?: boolean } & Span & Floors)
  /** An open frame over the top floor: the thing that stops a flat roof ending in a blunt line. */
  | ({ t: "pergola"; depth: number; spacing: number; colour?: string } & Span & Floors)
  /** Planting on a slab edge or parapet. */
  | ({ t: "planter" } & Span & Floors)
  /** Warm light washing a surface after dark, which is most of why a render reads as a home. */
  | ({ t: "uplight"; kelvin: number } & Span & Floors);

export type FacadeConcept = {
  /** One line an architect would say about the front, shown to the client. */
  language: string;
  /** The moves, drawn in order, so a later one sits in front of an earlier one. */
  elements: FacadeElement[];
};

export const FACADE_ELEMENT_KINDS = ["band", "volume", "screen", "clad", "glass", "balcony", "pergola", "planter", "uplight"] as const;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Keep a concept inside what the renderer can draw: spans in order and on the facade, floors in range. */
export function tidyConcept(c: FacadeConcept, floors: number): FacadeConcept {
  const out: FacadeElement[] = [];
  for (const raw of c.elements ?? []) {
    const e = { ...raw } as FacadeElement & Partial<Span>;
    if ("x0" in e && "x1" in e) {
      const a = clamp01(Number(e.x0) || 0), b = clamp01(Number(e.x1) || 0);
      if (Math.abs(b - a) < 0.02) continue;
      e.x0 = Math.min(a, b); e.x1 = Math.max(a, b);
    }
    e.from = Math.max(0, Math.min(floors - 1, Math.round(Number(e.from) || 0)));
    e.to = Math.max(e.from, Math.min(floors - 1, Math.round(Number(e.to ?? e.from))));
    out.push(e as FacadeElement);
  }
  return { language: String(c.language ?? "").slice(0, 300), elements: out.slice(0, 24) };
}

/**
 * The four named styles, written in the vocabulary above. These are the defaults a house gets when no
 * one has designed its facade, and they are deliberately the same moves the old hard-coded renderer
 * made, so an existing project looks the way it did.
 */
export function conceptFor(style: string, floors: number): FacadeConcept {
  const top = Math.max(0, floors - 1);
  const upper = Math.min(1, top);
  if (style === "Modern box") {
    return {
      language: "Interlocking volumes: a deep framed box over the upper floors, a tall wood panel beside it, glazing held inside the frame.",
      elements: [
        { t: "band", from: 0, to: top, project: 0.18 },
        { t: "volume", x0: 0.34, x1: 0.95, from: upper, to: top, project: 0.5 },
        { t: "glass", x0: 0.38, x1: 0.91, from: upper, to: top },
        { t: "clad", x0: 0.03, x1: 0.2, from: upper, to: top, material: "wood" },
        { t: "balcony", x0: 0.38, x1: 0.91, from: upper, to: top, depth: 1.2, railing: "glass", recessed: true },
        { t: "planter", x0: 0.03, x1: 0.2, from: top, to: top },
        { t: "uplight", x0: 0.03, x1: 0.2, from: 0, to: 0, kelvin: 2700 },
      ],
    };
  }
  if (style === "Traditional with jaali") {
    return {
      language: "A stone-clad pier to one side and a full-height jaali screen to the other, with a deep shading band at every floor.",
      elements: [
        { t: "band", from: 0, to: top, project: 0.22 },
        { t: "screen", x0: 0.05, x1: 0.35, from: upper, to: top, kind: "jaali", spacing: 0.3, framed: true },
        { t: "clad", x0: 0.82, x1: 0.98, from: 0, to: top, material: "stone" },
        { t: "uplight", x0: 0.82, x1: 0.98, from: 0, to: 0, kelvin: 2700 },
      ],
    };
  }
  if (style === "Modern classic") {
    return {
      language: "Pilasters at both ends, a cornice at every floor line and a balustraded parapet.",
      elements: [
        { t: "band", from: 0, to: top, project: 0.14 },
        { t: "volume", x0: 0.0, x1: 0.07, from: 0, to: top, project: 0.2 },
        { t: "volume", x0: 0.93, x1: 1.0, from: 0, to: top, project: 0.2 },
        { t: "balcony", x0: 0.3, x1: 0.7, from: upper, to: upper, depth: 1, railing: "solid" },
      ],
    };
  }
  // Contemporary with louvers, the default
  return {
    language: "A framed louvered screen over the upper floors against the afternoon sun, a quiet clad panel opposite, deep slab bands between.",
    elements: [
      { t: "band", from: 0, to: top, project: 0.2 },
      { t: "screen", x0: 0.68, x1: 0.97, from: upper, to: top, kind: "louver", spacing: 0.16, framed: true, material: "wood" },
      { t: "clad", x0: 0.03, x1: 0.23, from: upper, to: top },
      { t: "balcony", x0: 0.28, x1: 0.64, from: upper, to: top, depth: 1.1, railing: "glass", recessed: true },
      { t: "planter", x0: 0.28, x1: 0.64, from: top, to: top },
      { t: "uplight", x0: 0.03, x1: 0.23, from: 0, to: 0, kelvin: 2700 },
    ],
  };
}

/**
 * Which side of the house the sun is a problem on, for the design layer to reason with rather than
 * guess. In India a west front takes the hard afternoon sun and wants screening; a north one does not.
 */
export function sunProblem(facing: Side): string {
  if (facing === "w") return "the front takes the full afternoon sun, so the west glass needs screening";
  if (facing === "s") return "the front takes high midday sun, so horizontal shading works better than vertical fins";
  if (facing === "e") return "the front takes gentle morning sun, so it can be mostly glass";
  return "the front faces north and takes no direct sun, so it can be mostly glass with no screening";
}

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
export type FacadeDesign = {
  style: FacadeStyle;
  colors: Partial<Record<FacadeSurface, string>>;
  materials?: Partial<Record<FacadeSurface, string>>;
  /** Colour of the frame on each front window, by opening id. */
  frames?: Record<string, string>;
  lighting?: { kind: string; kelvin: number; target: string }[];
  notes?: string[];
};
export const facadeColors = (style: FacadeStyle, d?: FacadeDesign | null): Record<FacadeSurface, string> => ({ ...facadeDefaults(style), ...(d?.colors ?? {}) });

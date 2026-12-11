// Compact rows for the branded catalog. Each row is one real listing that was read on its brand's or
// retailer's own page on the date in CHECKED; sizes only where the listing gave them.
import type { Product, ProductCategory } from "../products";

export const CHECKED = "2026-12-11";

/** Width in cm as the listing names it (e.g. "60 cm" hob), depth and height in mm when published. */
export type Row = [brand: string, name: string, price: number | null, mrp: number | null, url: string, wcm?: number | null, note?: string, dmm?: number | null, hmm?: number | null];

const slug = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").split("/").filter(Boolean).slice(-1)[0].replace(/\.html?$/, "");

export function rows(category: ProductCategory, seller: (brand: string) => string, list: Row[], dims: { d?: number | null; h?: number | null } = {}): Product[] {
  return list.map(([brand, name, price, mrp, url, wcm, note, dmm, hmm]) => ({
    id: `${category}-${brand.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${slug(url)}`,
    brand, name, category,
    w: wcm != null ? Math.round(wcm * 10) : null, d: dmm ?? dims.d ?? null, h: hmm ?? dims.h ?? null,
    price, ...(mrp != null && price != null && mrp > price ? { mrp } : {}),
    seller: seller(brand), url, ...(note ? { note } : {}),
  }));
}

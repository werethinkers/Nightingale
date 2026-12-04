// Real products from Indian brands and retailers, so every piece, fan and light can show something
// you can actually buy. Each entry links to the listing it came from. Prices are what the listing
// showed when we checked (CHECKED_ON); retailers change them often, so the UI always says
// "price when checked" and links out. Sizes are only given where the listing published them:
// a product without a size can't be fit-checked, and the UI says so instead of guessing.
import type { FurnitureKind } from "@/lib/furniture";

export const CHECKED_ON = "2026-12-04";

export type ProductCategory = FurnitureKind | "fan" | "light";

export type Product = {
  id: string;
  brand: string;
  name: string;
  category: ProductCategory;
  /** mm; null when the listing didn't publish it */
  w: number | null; d: number | null; h: number | null;
  /** ₹ incl. GST as listed; null = "price on site" */
  price: number | null;
  mrp?: number;
  /** where the price/size came from */
  seller: string;
  url: string;
  note?: string;
};

const IN = 25.4;
const inch = (n: number) => Math.round(n * IN);
const cm = (n: number) => Math.round(n * 10);

export const PRODUCTS: Product[] = [
  // ── Sofas ────────────────────────────────────────────────────────────────
  { id: "ikea-klippan-2", brand: "IKEA", name: "KLIPPAN 2-seat sofa, Vissle grey", category: "sofa", w: cm(180), d: cm(88), h: cm(66), price: 24990, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/klippan-2-seat-sofa-vissle-grey-s49010615/", note: "Washable cover" },
  { id: "ul-oxford-3", brand: "Urban Ladder", name: "Oxford 3-seater fabric sofa, Pebble Grey", category: "sofa", w: null, d: null, h: null, price: 42999, seller: "Urban Ladder", url: "https://www.urbanladder.com/product/oxford-sofa-8132524-9481274", note: "Size on the product page" },
  { id: "pf-miranda-3", brand: "Pepperfry", name: "Miranda fabric 3-seater sofa", category: "sofa", w: inch(79.7), d: inch(35.6), h: inch(35), price: 48999, mrp: 61999, seller: "Pepperfry", url: "https://www.pepperfry.com/product/miranda-fabric-3-seater-sofa-in-charcoal-grey-colour-1745617.html" },
  { id: "pf-rio-3", brand: "Pepperfry", name: "Rio Lovely fabric 3-seater sofa, charcoal", category: "sofa", w: inch(83), d: inch(35.5), h: null, price: 61999, mrp: 74999, seller: "Pepperfry", url: "https://www.pepperfry.com/product/rio-lovely-fabric-3-seater-sofa-in-charcoal-grey-colour-2234997.html", note: "Listing's height is inconsistent; check on site" },
  { id: "pf-bucharest-3", brand: "Pepperfry", name: "Bucharest fabric 3-seater sofa, brown", category: "sofa", w: inch(92), d: inch(38), h: inch(28), price: 96999, mrp: 114999, seller: "Pepperfry", url: "https://www.pepperfry.com/product/bucharest-fabric-3-seater-sofa-in-brown-colour-2350346.html" },
  { id: "fl-flex-3", brand: "Furlenco", name: "Flex fabric 3-seater sofa", category: "sofa", w: null, d: null, h: null, price: null, seller: "Flipkart (Furlenco)", url: "https://www.flipkart.com/furlenco-flex-brand-new-fabric-3-seater-sofa/p/itmffdc93987d1ba", note: "Buy or rent; price on site" },

  // ── Beds ─────────────────────────────────────────────────────────────────
  { id: "ikea-malm-160", brand: "IKEA", name: "MALM bed frame, high, 160×200, white", category: "bed", w: cm(177), d: cm(209), h: cm(100), price: 17790, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/malm-bed-frame-high-white-90290509/", note: "Slats and mattress extra" },
  { id: "ikea-malm-160-mattress", brand: "IKEA", name: "MALM 160×200 with ÅBYGDA firm mattress", category: "bed", w: cm(177), d: cm(209), h: cm(100), price: 37980, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/malm-bed-frame-with-mattress-white-abygda-firm-s49544793/" },
  { id: "wf-santam-q", brand: "Wakefit", name: "Santam solid wood queen bed", category: "bed", w: cm(160), d: cm(206), h: cm(90), price: null, seller: "Flipkart (Wakefit)", url: "https://www.flipkart.com/wakefit-santam-solid-wood-queen-bed/p/itm2886c409da176" },
  { id: "wf-swirl-q", brand: "Wakefit", name: "Swirl solid wood queen bed", category: "bed", w: cm(158), d: cm(209), h: 929, price: null, seller: "Flipkart (Wakefit)", url: "https://www.flipkart.com/wakefit-swirl-solid-wood-queen-bed/p/itmf57106e2a77dd" },
  { id: "wf-taurus-q", brand: "Wakefit", name: "Taurus engineered wood queen bed", category: "bed", w: cm(160), d: cm(210), h: null, price: null, seller: "Flipkart (Wakefit)", url: "https://www.flipkart.com/wakefit-taurus-engineered-wood-queen-bed/p/itm745cdb39d4105" },

  // ── Wardrobes ────────────────────────────────────────────────────────────
  { id: "ikea-pax-hasvik-200", brand: "IKEA", name: "PAX / HASVIK wardrobe, 200×66×201, white", category: "wardrobe", w: cm(200), d: cm(66), h: cm(201), price: 37800, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/pax-hasvik-wardrobe-white-white-s29432372", note: "Sliding doors" },
  { id: "ikea-pax-bergsbo-150", brand: "IKEA", name: "PAX / BERGSBO wardrobe, 150×60×236, dark grey", category: "wardrobe", w: cm(150), d: cm(60), h: cm(236), price: 48500, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/pax-bergsbo-wardrobe-dark-grey-dark-grey-s79501438" },
  { id: "ikea-pax-forsand-200", brand: "IKEA", name: "PAX / FORSAND wardrobe, 200×60×201, white", category: "wardrobe", w: cm(200), d: cm(60), h: cm(201), price: 48600, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/pax-forsand-wardrobe-white-white-s89500650" },
  { id: "ikea-pax-forsand-250", brand: "IKEA", name: "PAX / FORSAND wardrobe, 250×60×236, white", category: "wardrobe", w: cm(250), d: cm(60), h: cm(236), price: 61000, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/pax-forsand-wardrobe-white-white-s89478022" },
  { id: "godrej-slimline-3", brand: "Godrej Interio", name: "Slimline 3-door steel almirah with locker", category: "wardrobe", w: 1349, d: 507, h: 1950, price: 39290, seller: "Flipkart", url: "https://www.flipkart.com/godrej-interio-slimline-3-door-locker-metal-almirah/p/itmf230d1d08459b", note: "Listings differ on height; confirm" },
  { id: "godrej-ewa-3", brand: "Godrej Interio", name: "Ewa 3-door wardrobe with mirror", category: "wardrobe", w: null, d: null, h: null, price: 20990, seller: "Flipkart", url: "https://www.flipkart.com/godrej-interio-ewa-mirror-engineered-wood-3-door-wardrobe/p/itm4565dae21a1a7" },

  // ── Dining ───────────────────────────────────────────────────────────────
  { id: "ikea-ekedalen-80", brand: "IKEA", name: "EKEDALEN extendable table, 80/120×70", category: "dining-table", w: cm(80), d: cm(70), h: null, price: 17990, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/ekedalen-extendable-table-dark-brown-90340825/", note: "Extends to 120 cm" },
  { id: "ikea-ekedalen-120", brand: "IKEA", name: "EKEDALEN extendable table, 120/180×80", category: "dining-table", w: cm(120), d: cm(80), h: null, price: 22990, seller: "IKEA India", url: "https://www.ikea.com/in/en/cat/dining-tables-21825/", note: "Seats 4, extends to 6" },
  { id: "ikea-ekedalen-lidas-4", brand: "IKEA", name: "EKEDALEN / LIDÅS table and 4 chairs", category: "dining-table", w: cm(120), d: cm(80), h: null, price: 38790, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/ekedalen-lidas-table-and-4-chairs-white-white-white-s39570424" },
  { id: "ikea-lisabo-140", brand: "IKEA", name: "LISABO table, 140×78, black ash veneer", category: "dining-table", w: cm(140), d: cm(78), h: null, price: 16990, seller: "IKEA India", url: "https://www.ikea.com/in/en/p/lisabo-table-black-ash-veneer-30382451/" },

  // ── Coffee & study tables ────────────────────────────────────────────────
  { id: "fl-pico", brand: "Furlenco", name: "Pico solid wood centre table", category: "coffee-table", w: null, d: null, h: null, price: 3499, seller: "Furlenco", url: "https://www.furlenco.com/buy/living-room-furniture" },
  { id: "fl-boho-earth", brand: "Furlenco", name: "Boho Earth solid wood coffee table, teak finish", category: "coffee-table", w: null, d: null, h: null, price: 16599, seller: "Furlenco", url: "https://www.furlenco.com/buy/living-room-furniture" },
  { id: "fl-vitello", brand: "Furlenco", name: "Vitello study table", category: "desk", w: null, d: null, h: null, price: 11999, mrp: 14999, seller: "Furlenco store", url: "https://store.furlenco.com/collections/study-tables", note: "Delivery and setup included" },
  { id: "fl-bianca", brand: "Furlenco", name: "Bianca height-adjustable study table, Lyon walnut", category: "desk", w: null, d: null, h: null, price: 16999, seller: "Furlenco", url: "https://www.furlenco.com/buy/living-room-furniture" },

  // ── Ceiling fans (all 1200 mm sweep) ─────────────────────────────────────
  { id: "hv-thrill-decor", brand: "Havells", name: "Thrill Decor 1200 mm ceiling fan", category: "fan", w: 1200, d: 1200, h: null, price: 2249, mrp: 4430, seller: "Reliance Digital", url: "https://www.reliancedigital.in/product/havells-thrill-decor-120-cm-1200-mm-ceiling-fan-stone-grey-mn7fkp-9993817" },
  { id: "hv-samraat", brand: "Havells", name: "Samraat 1200 mm ceiling fan", category: "fan", w: 1200, d: 1200, h: null, price: 2690, mrp: 4290, seller: "Havells", url: "https://havells.com/crabtree/samraat-regular-ceiling-fan-fhcsve1sbw48.html" },
  { id: "at-renesa", brand: "Atomberg", name: "Renesa 1200 mm BLDC fan with remote", category: "fan", w: 1200, d: 1200, h: null, price: 3509, mrp: 4870, seller: "BigBasket", url: "https://www.bigbasket.com/pd/40338657/atomberg-renesa-5-star-1200mm-3-blade-bldc-motor-ceiling-fan-with-remote-led-speed-indicator-white-black-1-unit/", note: "5-star BEE rated" },
  { id: "at-renesa-plus", brand: "Atomberg", name: "Renesa+ 1200 mm BLDC fan with remote", category: "fan", w: 1200, d: 1200, h: null, price: 4499, seller: "Flipkart", url: "https://www.flipkart.com/atomberg-renesa-1200-mm-bldc-motor-remote-3-blade-ceiling-fan/p/itm3470db51bb81b" },
  { id: "hv-vaayu", brand: "Havells", name: "Vaayu 1200 mm ceiling fan", category: "fan", w: 1200, d: 1200, h: null, price: 4649, mrp: 7730, seller: "Havells", url: "https://havells.com/reo/fans/reo-vaayu-ceiling-fan.html" },
  { id: "hv-stealth-air", brand: "Havells", name: "Stealth Air 5-star BLDC 1200 mm with remote", category: "fan", w: 1200, d: 1200, h: null, price: 5494, seller: "Bajaj Finserv", url: "https://bajajfinserv.in/havells-ceiling-fans" },

  // ── Ceiling lights ───────────────────────────────────────────────────────
  { id: "ph-prime-neo", brand: "Philips", name: "Prime Neo recessed LED downlight", category: "light", w: null, d: null, h: null, price: 129, mrp: 225, seller: "Philips India shop", url: "https://in.shop.lighting.philips.com/products/philips-prime-neo-recessed-led-downlight-copy" },
  { id: "ph-starfit", brand: "Philips", name: "StarFit LED downlight", category: "light", w: null, d: null, h: null, price: 171, mrp: 300, seller: "Philips India shop", url: "https://in.shop.lighting.philips.com/products/philips-star-fit-downlight" },
  { id: "ph-ultra-shine", brand: "Philips", name: "Ultra Shine LED downlight", category: "light", w: null, d: null, h: null, price: 360, mrp: 599, seller: "Philips India shop", url: "https://in.shop.lighting.philips.com/products/philips-ultra-shine-led-downlight" },
  { id: "wp-garnet-alpha-15", brand: "Wipro", name: "Garnet Alpha 15 W round LED panel", category: "light", w: null, d: null, h: null, price: 461, mrp: 890, seller: "Moglix", url: "https://www.moglix.com/wipro-garnet-alpha-15w-natural-white-round-led-panel-light-d711560/mp/msnv5oodmxd056" },
  { id: "hv-joy-neo-12", brand: "Havells", name: "Joy Neo 12 W downlight, 6500 K + 3000 K", category: "light", w: null, d: null, h: null, price: 581, mrp: 785, seller: "Havells", url: "https://havells.com/lighting/led-downlighters/joy-neo-led-jb-downlight-12-w-duo-6500-k-3000-k-lhebamp7iz1w012.html", note: "Switch between cool and warm" },
  { id: "ph-slim-surface", brand: "Philips", name: "Slim surface LED downlight", category: "light", w: null, d: null, h: null, price: 615, mrp: 1200, seller: "Philips India shop", url: "https://in.shop.lighting.philips.com/products/philips-slim-surface-led-downlight" },
  { id: "wp-garnet-wave-15", brand: "Wipro", name: "Garnet 15 W Wave panel, 3 colour", category: "light", w: null, d: null, h: null, price: 840, seller: "Moglix", url: "https://www.moglix.com/wipro-garnet-wave-15w-warm-white-natural-light-cool-white-round-wave-colour-changing-panel-light-dg31500/mp/msn153vdzj0jk3" },
  { id: "ph-twin-glow-wifi", brand: "Philips", name: "Twin Glow smart Wi-Fi downlight", category: "light", w: null, d: null, h: null, price: 1676, mrp: 2199, seller: "Philips India shop", url: "https://in.shop.lighting.philips.com/products/philips-twin-glow-smart-wi-fi-led-downlights" },
];

export const BRANDS = [...new Set(PRODUCTS.map((p) => p.brand))];

/** Products for a category, cheapest first; unknown prices last. */
export function productsFor(category: ProductCategory): Product[] {
  return PRODUCTS.filter((p) => p.category === category).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

export type Fit = "fits" | "too-big" | "unknown";
/** Would the product's footprint fit in the space the piece takes now, or the room? */
export function fitOf(p: Product, space: { w: number; h: number }, room?: { w: number; h: number }): Fit {
  if (p.w == null || p.d == null) return "unknown";
  const fitsIn = (a: { w: number; h: number }) => (p.w! <= a.w && p.d! <= a.h) || (p.w! <= a.h && p.d! <= a.w);
  if (fitsIn(space)) return "fits";
  if (room && fitsIn(room)) return "fits";
  return "too-big";
}

/** Fans a room needs: one 1200 mm fan per ~14 m² (≈150 sqft), none outdoors or in wet rooms. */
export function fansFor(areaSqm: number) { return areaSqm < 4 ? 0 : Math.max(1, Math.ceil(areaSqm / 14)); }

export const formatSize = (p: Product) =>
  p.category === "fan" ? `${p.w ?? 1200} mm sweep` :
  p.w == null || p.d == null ? "Size on site" : `${Math.round(p.w / 10)}×${Math.round(p.d / 10)}${p.h ? `×${Math.round(p.h / 10)}` : ""} cm`;

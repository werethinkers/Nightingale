// Plans and feature gates (blueprint: Free / Pro ₹799 / Firm ₹3,999). Prices in paise for Razorpay.
export type Tier = "free" | "pro" | "firm";
export type Feature =
  | "dxf" | "boq" | "shop-drawing" | "render-4k" | "flythrough" | "unlimited-projects" | "revisions" | "approval"
  | "white-label" | "catalogue" | "firm-portal" | "seats" | "whatsapp-roles" | "ai-voice";

export const TIERS: Record<Tier, { name: string; monthly: number; yearly: number; blurb: string; features: Feature[]; projects: number; seats: number }> = {
  free: { name: "Free", monthly: 0, yearly: 0, blurb: "Try every tool on one project", projects: 1, seats: 1, features: [] },
  pro: { name: "Pro", monthly: 799, yearly: 7990, blurb: "For independent designers", projects: Infinity, seats: 1,
    features: ["dxf", "boq", "shop-drawing", "render-4k", "flythrough", "unlimited-projects", "revisions", "approval", "whatsapp-roles", "catalogue", "ai-voice"] },
  firm: { name: "Firm", monthly: 3999, yearly: 39990, blurb: "Studios with a team", projects: Infinity, seats: 5,
    features: ["dxf", "boq", "shop-drawing", "render-4k", "flythrough", "unlimited-projects", "revisions", "approval", "whatsapp-roles", "catalogue", "ai-voice", "white-label", "firm-portal", "seats"] },
};
export const EXTRA_SEAT = 499; // ₹ per seat per month beyond the 5 included
export const FEATURE_LABEL: Record<Feature, string> = {
  dxf: "DXF export for AutoCAD", boq: "BOQ in Excel and PDF", "shop-drawing": "Shop drawings (PDF + DXF)", "render-4k": "4096 px renders",
  flythrough: "Fly-through video", "unlimited-projects": "Unlimited projects", revisions: "Revisions A/B/C with compare", approval: "Client approval stamp",
  "white-label": "Your logo on client links", catalogue: "Manufacturer catalogue", "firm-portal": "Firm portal", seats: "Team seats and roles",
  "whatsapp-roles": "WhatsApp versions per role", "ai-voice": "AI voice fallback",
};
export const can = (tier: Tier, f: Feature) => TIERS[tier].features.includes(f);
export const needs = (f: Feature): Tier => (TIERS.pro.features.includes(f) ? "pro" : "firm");

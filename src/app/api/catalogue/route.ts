// Manufacturer catalogue API.
// GET  /api/catalogue?kind=sofa&maxWidth=2200   public: products that fit, with price and lead time
// POST /api/catalogue  (x-api-key: brand key)   brands upsert their products; the key is stored hashed
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { admin } from "@/lib/server";

const pub = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { db: { schema: process.env.NEXT_PUBLIC_DB_SCHEMA ?? "public" }, auth: { persistSession: false } });

export async function GET(req: Request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return NextResponse.json({ error: "Catalogue is not configured." }, { status: 503 });
  const u = new URL(req.url);
  let q = pub().from("ng_catalogue_products").select("id, code, kind, name, width_mm, depth_mm, height_mm, price_inr, lead_days, params, ng_brands(name)").order("price_inr").limit(100);
  const kind = u.searchParams.get("kind"); if (kind) q = q.eq("kind", kind);
  const mw = Number(u.searchParams.get("maxWidth")); if (mw > 0) q = q.lte("width_mm", mw);
  const md = Number(u.searchParams.get("maxDepth")); if (md > 0) q = q.lte("depth_mm", md);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: data ?? [] }, { headers: { "cache-control": "public, max-age=300" } });
}

const Product = z.object({
  code: z.string().min(1).max(64), kind: z.string().min(1).max(32), name: z.string().min(1).max(160),
  width_mm: z.number().int().min(50).max(20000), depth_mm: z.number().int().min(50).max(20000), height_mm: z.number().int().min(10).max(5000),
  price_inr: z.number().int().min(0).max(100_000_000), lead_days: z.number().int().min(0).max(365).default(21),
  params: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
});
const Body = z.object({ products: z.array(Product).min(1).max(500) });

export async function POST(req: Request) {
  const db = admin();
  if (!db) return NextResponse.json({ error: "Catalogue uploads are not enabled on this server yet." }, { status: 501 });
  const key = req.headers.get("x-api-key");
  if (!key || key.length < 24) return NextResponse.json({ error: "Missing x-api-key" }, { status: 401 });
  const hash = createHash("sha256").update(key).digest("hex");
  const { data: brand } = await db.from("ng_brands").select("id, active").eq("api_key_hash", hash).maybeSingle();
  if (!brand?.active) return NextResponse.json({ error: "Unknown or inactive key" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid body", issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  const rows = parsed.data.products.map((p) => ({ ...p, brand_id: brand.id, updated_at: new Date().toISOString() }));
  // upsert by (brand_id, code): delete-then-insert keeps it simple without needing a unique index
  await db.from("ng_catalogue_products").delete().eq("brand_id", brand.id).in("code", rows.map((r) => r.code));
  const { error } = await db.from("ng_catalogue_products").insert(rows);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, count: rows.length });
}

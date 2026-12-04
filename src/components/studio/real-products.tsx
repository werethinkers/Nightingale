"use client";
// Real products you can buy (IKEA, Pepperfry, Urban Ladder, Furlenco, Wakefit, Godrej Interio,
// Havells, Atomberg, Philips, Wipro). Prices are as listed when checked; every row links out.
import * as React from "react";
import { Check, ExternalLink } from "lucide-react";
import { productsFor, fitOf, formatSize, unitLabel, CHECKED_ON, type Product, type ProductCategory } from "@/lib/products";
import { formatINR } from "@/lib/cost";
import { cn } from "@/lib/utils";

const BRAND_TINT: Record<string, string> = {
  IKEA: "bg-sky-500/15 text-sky-200 border-sky-400/30",
  Pepperfry: "bg-orange-500/15 text-orange-200 border-orange-400/30",
  "Urban Ladder": "bg-amber-500/15 text-amber-200 border-amber-400/30",
  Furlenco: "bg-rose-500/15 text-rose-200 border-rose-400/30",
  Wakefit: "bg-violet-500/15 text-violet-200 border-violet-400/30",
  "Godrej Interio": "bg-emerald-500/15 text-emerald-200 border-emerald-400/30",
  Havells: "bg-red-500/15 text-red-200 border-red-400/30",
  Atomberg: "bg-teal-500/15 text-teal-200 border-teal-400/30",
  Philips: "bg-blue-500/15 text-blue-200 border-blue-400/30",
  Wipro: "bg-lime-500/15 text-lime-200 border-lime-400/30",
};

export const checkedLabel = new Date(CHECKED_ON + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function BrandChip({ brand }: { brand: string }) {
  return <span className={cn("rounded-full border px-1.5 py-px text-[10px] font-semibold", BRAND_TINT[brand] ?? "border-border bg-muted text-muted-foreground")}>{brand}</span>;
}

export function ProductRow({ p, fit, chosen, onUse }: { p: Product; fit?: "fits" | "too-big" | "unknown"; chosen?: boolean; onUse?: () => void }) {
  return (
    <div data-testid="real-product" className={cn("group rounded-xl border p-2.5 text-xs transition-colors", chosen ? "border-primary bg-primary/10" : "border-border bg-background/40 hover:border-foreground/20")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-1"><BrandChip brand={p.brand} />
            {fit === "fits" && <span className="text-[10px] text-emerald-300">fits here</span>}
            {fit === "too-big" && <span className="text-[10px] text-amber-300">too big for this room</span>}
          </div>
          <p className="font-medium leading-snug text-foreground">{p.name}</p>
          {(formatSize(p) || p.note) && <p className="mt-0.5 text-muted-foreground">{[formatSize(p), p.note].filter(Boolean).join(" · ")}</p>}
        </div>
        <div className="shrink-0 text-right">
          {p.price != null ? <p className="font-mono text-sm font-semibold">{formatINR(p.price)}<span className="text-[10px] font-normal text-muted-foreground">{unitLabel(p)}</span></p> : <p className="text-muted-foreground">Price on site</p>}
          {p.mrp && p.price != null && p.mrp > p.price && <p className="font-mono text-[10px] text-muted-foreground line-through">{formatINR(p.mrp)}</p>}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          {p.seller} <ExternalLink className="size-3" />
        </a>
        {onUse && (
          <button onClick={onUse} disabled={fit === "too-big"} data-testid="use-product"
            className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-40",
              chosen ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary hover:text-foreground")}>
            {chosen ? <><Check className="size-3" /> In plan</> : "Use in plan"}
          </button>
        )}
      </div>
    </div>
  );
}

/** List for a category, with optional fit checking against the space a piece occupies. */
export function RealProducts({ category, space, room, chosenId, onUse, limit = 6 }: {
  category: ProductCategory; space?: { w: number; h: number }; room?: { w: number; h: number };
  chosenId?: string; onUse?: (p: Product) => void; limit?: number;
}) {
  const [all, setAll] = React.useState(false);
  const list = productsFor(category);
  if (!list.length) return <p className="text-xs text-muted-foreground" data-testid="real-products-empty">No brand products for this piece yet. The estimate uses the parametric model and city rates.</p>;
  const shown = all ? list : list.slice(0, limit);
  return (
    <div className="space-y-1.5" data-testid="real-products">
      {shown.map((p) => <ProductRow key={p.id} p={p} fit={space ? fitOf(p, space, room) : undefined} chosen={chosenId === p.id} onUse={onUse ? () => onUse(p) : undefined} />)}
      {list.length > limit && <button onClick={() => setAll((v) => !v)} className="w-full rounded-lg py-1 text-[11px] text-muted-foreground hover:bg-secondary">{all ? "Show fewer" : `Show all ${list.length}`}</button>}
      <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">Prices as listed on {checkedLabel}. Sellers change them often, so confirm on their site before buying.</p>
    </div>
  );
}

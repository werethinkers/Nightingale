"use client";
// Options page: Room → what it needs (furniture, paint, tiles, AC, fan, lights, geyser…) → real
// products with the quantity this room needs and the cost → a full estimate. Opens from the
// header, by voice ("show AC options for the master bedroom"), or from a link (?options=…).
import * as React from "react";
import {
  AirVent, ArrowLeft, BedDouble, Blinds, Check, ChevronRight, Coffee, CookingPot, Download, Fan, Grid3x3, Home, LampDesk, Lightbulb,
  Minus, Paintbrush, Plus, ShowerHead, Shirt, Sofa, ToggleLeft, Utensils, Wind, X,
} from "lucide-react";
import { useStudio } from "@/lib/store";
import { roomAreaSqft, type Plan, type Room } from "@/lib/plan";
import { OPTION_CATEGORIES, categoriesFor, categoryById, optionsFor, estimate, type OptionCategory, type Group } from "@/lib/options";
import { formatSize, unitLabel, type Product } from "@/lib/products";
import { formatINR } from "@/lib/cost";
import { BrandChip, checkedLabel } from "@/components/studio/real-products";
import { cn } from "@/lib/utils";

const ICON: Record<string, React.ElementType> = {
  sofa: Sofa, "coffee-table": Coffee, "dining-table": Utensils, bed: BedDouble, wardrobe: Shirt, desk: LampDesk, mattress: BedDouble,
  paint: Paintbrush, tile: Grid3x3, ac: AirVent, fan: Fan, exhaust: Wind, light: Lightbulb, switch: ToggleLeft, geyser: ShowerHead, chimney: CookingPot, curtain: Blinds,
};
const GROUPS: Group[] = ["Furniture", "Surfaces", "Cooling & air", "Lighting & electrical", "Bath & kitchen", "Soft furnishing"];

const pickOf = (plan: Plan, roomId: string, cat: string) => plan.picks?.find((p) => p.roomId === roomId && p.category === cat);

/** Cheapest priced option for every category a room needs and hasn't picked yet. */
function remainingBudget(plan: Plan, rooms: Room[]) {
  let total = 0;
  for (const r of rooms) for (const c of categoriesFor(r)) {
    if (pickOf(plan, r.id, c.id)) continue;
    const p = optionsFor(c, r).find((x) => x.price != null);
    if (p) total += p.price! * c.qty(r, plan).qty;
  }
  return total;
}

export function OptionsPage() {
  const nav = useStudio((s) => s.options);
  const setOptions = useStudio((s) => s.setOptions);
  const plan = useStudio((s) => s.plan);
  const update = useStudio((s) => s.update);
  const close = React.useCallback(() => setOptions(null), [setOptions]);

  // keep the URL in step so the page can be linked and reopened
  React.useEffect(() => {
    const u = new URL(window.location.href);
    for (const k of ["options", "room", "cat"]) u.searchParams.delete(k);
    if (nav) { u.searchParams.set("options", nav.tab ?? "browse"); if (nav.roomId) u.searchParams.set("room", nav.roomId); if (nav.category) u.searchParams.set("cat", nav.category); }
    window.history.replaceState(null, "", u.toString());
  }, [nav]);
  React.useEffect(() => {
    if (!nav) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !["INPUT", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) close(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [nav, close]);

  const est = React.useMemo(() => estimate(plan), [plan]);
  if (!nav) return null;

  const rooms = plan.rooms.filter((r) => categoriesFor(r).length);
  const room = plan.rooms.find((r) => r.id === nav.roomId);
  const cat = nav.category ? categoryById(nav.category) : undefined;
  const tab = nav.tab ?? "browse";
  const go = (o: Partial<typeof nav>) => setOptions({ ...nav, ...o });
  const rest = remainingBudget(plan, rooms);

  const choose = (r: Room, c: OptionCategory, p: Product) => update((pl) => {
    const picks = (pl.picks ?? []).filter((x) => !(x.roomId === r.id && x.category === c.id));
    const was = pickOf(pl, r.id, c.id);
    if (was?.productId !== p.id) picks.push({ roomId: r.id, category: c.id, productId: p.id });
    pl.picks = picks;
    // a furniture pick also becomes the product on the pieces of that kind in the room
    if (c.group === "Furniture" && c.id !== "mattress") for (const f of pl.furniture.filter((f) => f.roomId === r.id && f.kind === c.id)) {
      if (was?.productId === p.id || p.price == null) delete f.sku; else f.sku = { brand: p.brand, code: p.id, price: p.price, leadDays: 7, name: p.name, url: p.url };
    }
    return pl;
  }, pickOf(plan, r.id, c.id)?.productId === p.id ? `${c.label} · ${r.name}: cleared` : `${c.label} · ${r.name}: ${p.brand} ${p.name}`);
  const setQty = (r: Room, c: OptionCategory, q: number) => update((pl) => {
    const pk = pl.picks?.find((x) => x.roomId === r.id && x.category === c.id); if (pk) pk.qty = Math.max(1, q); return pl;
  }, `${c.label} · ${r.name}: qty ${q}`);
  const copyToSimilar = (r: Room, c: OptionCategory, p: Product) => update((pl) => {
    const targets = pl.rooms.filter((x) => x.id !== r.id && x.kind === r.kind && c.applies(x) && (!c.suits || c.suits(p, x)));
    pl.picks = (pl.picks ?? []).filter((x) => !(x.category === c.id && targets.some((t) => t.id === x.roomId)));
    for (const t of targets) pl.picks.push({ roomId: t.id, category: c.id, productId: p.id });
    return pl;
  }, `${c.label}: ${p.name} in every ${r.kind}`);

  // which column shows on a phone: the deepest step reached
  const step = tab === "estimate" ? 3 : cat && room ? 2 : room ? 1 : 0;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background ng-fade" data-testid="options-page" role="dialog" aria-label="Options and estimate">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3 sm:px-4">
        {step > 0 && tab === "browse" && (
          <button className="rounded-md p-1.5 hover:bg-secondary md:hidden" aria-label="Back" onClick={() => go(cat ? { category: undefined } : { roomId: undefined })}><ArrowLeft className="size-4" /></button>
        )}
        <nav className="flex min-w-0 items-center gap-1 text-sm" aria-label="Breadcrumb" data-testid="options-breadcrumb">
          <button onClick={() => go({ roomId: undefined, category: undefined, tab: "browse" })} className="flex shrink-0 items-center gap-1.5 font-semibold hover:text-primary"><Home className="size-4" /> <span className={cn(room && "hidden sm:inline")}>Options</span></button>
          {room && <><ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground", cat && "hidden sm:block")} /><button onClick={() => go({ category: undefined, tab: "browse" })} className={cn("truncate hover:text-primary", cat && "hidden sm:block")}>{room.name}</button></>}
          {room && cat && <><ChevronRight className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate text-muted-foreground">{cat.label}</span></>}
        </nav>
        <div className="ml-auto flex items-center gap-1 rounded-lg border border-border p-0.5" role="tablist">
          {(["browse", "estimate"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} data-testid={`options-tab-${t}`} onClick={() => go({ tab: t })}
              className={cn("rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors", tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{t === "browse" ? "Choose" : "Estimate"}</button>
          ))}
        </div>
        <span className="hidden font-mono text-sm sm:inline" title="Products picked so far">{formatINR(est.total)}</span>
        <button onClick={close} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close options" data-testid="options-close"><X className="size-4" /></button>
      </header>

      {tab === "estimate" ? <EstimateView plan={plan} est={est} rest={rest} onOpen={(roomId, category) => go({ roomId, category, tab: "browse" })} focusRoom={nav.roomId} /> : (
        <div className="flex min-h-0 flex-1">
          {/* 1. rooms */}
          <aside className={cn("w-full shrink-0 overflow-y-auto border-r border-border p-3 md:block md:w-64", step === 0 ? "block" : "hidden")} data-testid="options-rooms">
            <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">1 · Room</p>
            <div className="space-y-1">
              {rooms.map((r) => {
                const cats = categoriesFor(r), done = cats.filter((c) => pickOf(plan, r.id, c.id)).length;
                const tot = est.byRoom.find((x) => x.room.id === r.id)?.total ?? 0;
                return (
                  <button key={r.id} onClick={() => go({ roomId: r.id, category: cat && cat.applies(r) ? cat.id : undefined })} data-testid="options-room"
                    className={cn("w-full rounded-xl border px-3 py-2 text-left transition-colors", r.id === room?.id ? "border-primary bg-primary/10" : "border-transparent hover:border-border hover:bg-card")}>
                    <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{r.name}</span>{tot > 0 && <span className="font-mono text-xs">{formatINR(tot)}</span>}</span>
                    <span className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                      {roomAreaSqft(r).toFixed(0)} sq ft
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-primary transition-all" style={{ width: `${(done / cats.length) * 100}%` }} /></span>
                      {done}/{cats.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* 2. categories */}
          <section className={cn("w-full shrink-0 overflow-y-auto border-r border-border p-3 md:w-72", step === 1 ? "block" : step === 0 ? "hidden md:block" : "hidden md:block")} data-testid="options-categories">
            <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">2 · What {room ? room.name : "the room"} needs</p>
            {!room ? <Empty>Pick a room on the left. Each room lists what it needs, with quantities from its size.</Empty> : GROUPS.map((g) => {
              const cs = categoriesFor(room).filter((c) => c.group === g);
              if (!cs.length) return null;
              return (
                <div key={g} className="mb-3">
                  <p className="px-1 pb-1 text-[11px] text-muted-foreground">{g}</p>
                  <div className="space-y-1">
                    {cs.map((c) => {
                      const Icon = ICON[c.id] ?? Sofa, q = c.qty(room, plan), pk = pickOf(plan, room.id, c.id);
                      const prod = pk && optionsFor(c, room).find((p) => p.id === pk.productId);
                      return (
                        <button key={c.id} onClick={() => go({ category: c.id })} data-testid={`options-cat-${c.id}`}
                          className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors", c.id === cat?.id ? "border-primary bg-primary/10" : "border-border bg-card/40 hover:border-foreground/20")}>
                          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", pk ? "bg-emerald-500/15 text-emerald-300" : "bg-secondary text-muted-foreground")}>{pk ? <Check className="size-4" /> : <Icon className="size-4" />}</span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 text-sm font-medium"><span className="truncate">{c.label}</span><span className="shrink-0 font-mono text-[11px] text-muted-foreground">{q.qty} {q.unit}</span></span>
                            <span className="block truncate text-[11px] text-muted-foreground">{prod ? `${prod.brand} · ${prod.price != null ? formatINR(prod.price * (pk.qty ?? q.qty)) : "price on site"}` : `${optionsFor(c, room).length} options`}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 3. products */}
          <section className={cn("min-w-0 flex-1 overflow-y-auto p-3 sm:p-4", step === 2 ? "block" : "hidden md:block")} data-testid="options-products">
            {!room || !cat ? (
              <div className="mx-auto max-w-xl pt-6">
                <Empty>{!room ? "Choose a room, then a category, to see real products with the quantity and cost for that room." : "Choose a category to compare real products."}</Empty>
                {!room && <CategoryJump onPick={(id) => { const r = rooms.find((x) => categoryById(id)?.applies(x)); if (r) go({ roomId: r.id, category: id }); }} />}
              </div>
            ) : (
              <ProductsFor key={`${room.id}-${cat.id}`} plan={plan} room={room} cat={cat} onChoose={(p) => choose(room, cat, p)} onQty={(q) => setQty(room, cat, q)} onCopy={(p) => copyToSimilar(room, cat, p)} />
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{children}</p>;
}

function CategoryJump({ onPick }: { onPick: (id: string) => void }) {
  return (
    <div className="mt-4">
      <p className="mb-2 text-xs text-muted-foreground">Or jump straight to a category:</p>
      <div className="flex flex-wrap gap-1.5">
        {OPTION_CATEGORIES.map((c) => { const Icon = ICON[c.id] ?? Sofa; return (
          <button key={c.id} onClick={() => onPick(c.id)} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:border-primary"><Icon className="size-3.5" />{c.label}</button>
        ); })}
      </div>
    </div>
  );
}

function ProductsFor({ plan, room, cat, onChoose, onQty, onCopy }: { plan: Plan; room: Room; cat: OptionCategory; onChoose: (p: Product) => void; onQty: (q: number) => void; onCopy: (p: Product) => void }) {
  const q = cat.qty(room, plan), pk = pickOf(plan, room.id, cat.id), qty = pk?.qty ?? q.qty;
  const list = optionsFor(cat, room);
  const Icon = ICON[cat.id] ?? Sofa;
  const chosen = list.find((p) => p.id === pk?.productId);
  const similar = plan.rooms.filter((x) => x.id !== room.id && x.kind === room.kind && cat.applies(x)).length;
  return (
    <div className="mx-auto max-w-3xl ng-rise">
      <div className="mb-4 flex flex-wrap items-start gap-3 rounded-2xl border border-border bg-card/50 p-4">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary"><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{cat.label} for {room.name}</h2>
          <p className="text-sm text-muted-foreground" data-testid="options-need">Needs <b className="text-foreground">{q.qty} {q.unit}</b>: {q.why}.</p>
        </div>
        {chosen && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Qty</span>
            <div className="flex items-center rounded-lg border border-border">
              <button onClick={() => onQty(qty - 1)} className="p-1.5 hover:bg-secondary" aria-label="Less"><Minus className="size-3.5" /></button>
              <span className="min-w-10 text-center font-mono text-sm" data-testid="options-qty">{qty}</span>
              <button onClick={() => onQty(qty + 1)} className="p-1.5 hover:bg-secondary" aria-label="More"><Plus className="size-3.5" /></button>
            </div>
          </div>
        )}
      </div>
      {!list.length && <Empty>No products for this yet. The live cost uses city rates for it.</Empty>}
      <div className="grid gap-2 sm:grid-cols-2">
        {list.map((p) => {
          const on = p.id === pk?.productId, total = p.price != null ? p.price * qty : null;
          return (
            <div key={p.id} data-testid="option-card" className={cn("flex flex-col rounded-2xl border p-3 transition-all", on ? "border-primary bg-primary/10 shadow-lg shadow-primary/10" : "border-border bg-card/40 hover:-translate-y-0.5 hover:border-foreground/20")}>
              <div className="flex items-start justify-between gap-2">
                <BrandChip brand={p.brand} />
                {p.mrp && p.price != null && p.mrp > p.price && <span className="text-[10px] text-emerald-300">{Math.round((1 - p.price / p.mrp) * 100)}% off MRP</span>}
              </div>
              <p className="mt-1.5 text-sm font-medium leading-snug">{p.name}</p>
              {(formatSize(p) || p.note) && <p className="mt-0.5 text-xs text-muted-foreground">{[formatSize(p), p.note].filter(Boolean).join(" · ")}</p>}
              <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                <div>
                  {p.price != null ? <>
                    <p className="font-mono text-xs text-muted-foreground">{formatINR(p.price)}{unitLabel(p)} × {qty}{q.unit !== "pc" ? ` ${q.unit}` : ""}</p>
                    <p className="font-mono text-base font-semibold" data-testid="option-total">{formatINR(total!)}</p>
                  </> : <p className="text-xs text-muted-foreground">Price on site</p>}
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{p.seller} ↗</a>
                </div>
                <button onClick={() => onChoose(p)} data-testid="option-choose"
                  className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors", on ? "bg-primary text-primary-foreground" : "border border-border hover:border-primary")}>
                  {on ? <><Check className="size-3.5" /> Chosen</> : "Choose"}
                </button>
              </div>
              {on && similar > 0 && <button onClick={() => onCopy(p)} className="mt-2 rounded-lg bg-background/50 py-1 text-[11px] text-muted-foreground hover:text-foreground" data-testid="option-copy">Use in all {similar + 1} {room.kind === "toilet" ? "bathrooms" : `${room.kind}s`}</button>}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-[11px] text-muted-foreground">Prices as listed on {checkedLabel}; installation, delivery and rails are extra unless noted. Dealer prices (tiles, switches) vary by city.</p>
    </div>
  );
}

function EstimateView({ plan, est, rest, onOpen, focusRoom }: { plan: Plan; est: ReturnType<typeof estimate>; rest: number; onOpen: (roomId: string, category: string) => void; focusRoom?: string }) {
  const csv = () => {
    const rows = [["Room", "Item", "Brand", "Product", "Qty", "Unit", "Rate (₹)", "Total (₹)", "Seller", "Link"],
      ...est.lines.map((l) => [l.room.name, l.cat.label, l.product.brand, l.product.name, l.qty, l.unit, l.product.price ?? "", l.total, l.product.seller, l.product.url])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${plan.name.replace(/[^\w-]+/g, "-")}-products-estimate.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const rank = (r: Room) => (r.id === focusRoom ? 0 : est.byRoom.some((x) => x.room.id === r.id) ? 1 : 2);
  const rooms = plan.rooms.filter((r) => categoriesFor(r).length).sort((a, b) => rank(a) - rank(b));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-6" data-testid="options-estimate">
      <div className="mx-auto max-w-4xl space-y-4 ng-rise">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Products you picked" value={formatINR(est.total)} testId="estimate-picked" />
          <Stat label="Rest, at the cheapest option" value={formatINR(rest)} hint="Every category you haven't picked yet" />
          <Stat label="Full products estimate" value={formatINR(est.total + rest)} strong testId="estimate-full" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">Retail prices incl. GST as listed on {checkedLabel}. Civil work, labour and installation are in the live cost, not here.{est.unpriced ? ` ${est.unpriced} pick(s) have no published price and count as ₹0.` : ""}</p>
          <button onClick={csv} disabled={!est.lines.length} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs hover:border-primary disabled:opacity-40" data-testid="estimate-csv"><Download className="size-3.5" /> CSV</button>
        </div>
        {rooms.map((r) => {
          const lines = est.byRoom.find((x) => x.room.id === r.id)?.lines ?? [];
          const open = categoriesFor(r).filter((c) => !pickOf(plan, r.id, c.id));
          return (
            <div key={r.id} className={cn("overflow-hidden rounded-2xl border", r.id === focusRoom ? "border-primary" : "border-border")} data-testid="estimate-room">
              <div className="flex items-center justify-between bg-card/60 px-4 py-2">
                <span className="font-medium">{r.name} <span className="text-xs text-muted-foreground">· {roomAreaSqft(r).toFixed(0)} sq ft</span></span>
                <span className="font-mono text-sm font-semibold">{formatINR(lines.reduce((s, l) => s + l.total, 0))}</span>
              </div>
              {lines.length > 0 && (
                <table className="w-full text-xs">
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.cat.id} className="border-t border-border hover:bg-card/40">
                        <td className="px-4 py-1.5"><button onClick={() => onOpen(r.id, l.cat.id)} className="text-left hover:text-primary">{l.cat.label}</button></td>
                        <td className="px-2 py-1.5 text-muted-foreground">{l.product.brand} {l.product.name}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono">{l.qty} {l.unit} × {l.product.price != null ? formatINR(l.product.price) : "—"}</td>
                        <td className="whitespace-nowrap px-4 py-1.5 text-right font-mono">{formatINR(l.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {open.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
                  Still to choose:
                  {open.map((c) => <button key={c.id} onClick={() => onOpen(r.id, c.id)} className="rounded-full border border-border px-2 py-0.5 hover:border-primary hover:text-foreground">{c.label}</button>)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value, hint, strong, testId }: { label: string; value: string; hint?: string; strong?: boolean; testId?: string }) {
  return (
    <div className={cn("rounded-2xl border p-4", strong ? "border-primary/50 bg-primary/10" : "border-border bg-card/40")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 font-mono font-semibold", strong ? "text-2xl" : "text-xl")} data-testid={testId}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

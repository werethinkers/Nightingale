"use client";
// One click on a piece opens this card: what it is, its size, what it costs, what it's made of,
// and real products you can buy in its place. Works on phones too (the side panel is desktop-only).
import * as React from "react";
import { Box, ExternalLink, RotateCw, Trash2, X } from "lucide-react";
import { useStudio } from "@/lib/store";
import { fitsAt } from "@/lib/plan";
import { FURNITURE_CATALOG, schemaFor, formatParam } from "@/lib/furniture";
import { costPlan, formatINR } from "@/lib/cost";
import { formatFtIn } from "@/lib/units";
import { productsFor, type Product } from "@/lib/products";
import { RealProducts, BrandChip } from "@/components/studio/real-products";
import { cn } from "@/lib/utils";

type Tab = "products" | "details";

export function FurnitureCard({ onInspect }: { onInspect: (id: string) => void }) {
  const plan = useStudio((s) => s.plan);
  const selectedId = useStudio((s) => s.selectedId);
  const marginRate = useStudio((s) => s.marginRate);
  const f = plan.furniture.find((x) => x.id === selectedId);
  const [tab, setTab] = React.useState<Tab>("products");
  const [msg, setMsg] = React.useState<string | null>(null);
  React.useEffect(() => { setMsg(null); }, [selectedId]);
  const line = React.useMemo(() => (f ? costPlan(plan, { marginRate }).lines.find((l) => l.refId === f.id) : undefined), [plan, marginRate, f]);
  if (!f || f.kind === "rug") return null;

  const c = FURNITURE_CATALOG[f.kind];
  const room = plan.rooms.find((r) => r.id === f.roomId);
  const { update, select } = useStudio.getState();
  const hasProducts = productsFor(f.kind).length > 0;
  const curTab: Tab = hasProducts ? tab : "details";
  const chosenId = f.sku?.code;

  const use = (p: Product) => {
    if (chosenId === p.id) { // tap again to go back to the custom-made estimate
      update((pl) => { const g = pl.furniture.find((x) => x.id === f.id)!; delete g.sku; return pl; }, `${c.name}: back to custom`);
      return;
    }
    let w = f.w, h = f.h;
    if (p.w != null && p.d != null) {
      const long = Math.max(p.w, p.d), short = Math.min(p.w, p.d);
      [w, h] = f.w >= f.h ? [long, short] : [short, long];
      const next = { ...f, w, h, x: Math.round(f.x + (f.w - w) / 2), y: Math.round(f.y + (f.h - h) / 2) };
      if (room && !fitsAt(plan, next, room)) { setMsg(`${p.name} (${Math.round(p.w / 10)}×${Math.round(p.d / 10)} cm) doesn't fit where the ${c.name.toLowerCase()} stands. Move it to open floor, or pick a smaller one.`); return; }
    }
    setMsg(null);
    update((pl) => {
      const g = pl.furniture.find((x) => x.id === f.id)!;
      if (p.w != null && p.d != null) { g.x = Math.round(g.x + (g.w - w) / 2); g.y = Math.round(g.y + (g.h - h) / 2); g.w = w; g.h = h; }
      if (p.price != null) g.sku = { brand: p.brand, code: p.id, price: p.price, leadDays: 7, name: p.name, url: p.url };
      else delete g.sku;
      return pl;
    }, `${c.name} → ${p.brand} ${p.name}`);
    if (p.price == null) setMsg(`Sized to ${p.name}. Its price isn't published, so the estimate stays on city rates.`);
  };

  const rotate = () => update((p) => {
    const g = p.furniture.find((x) => x.id === f.id)!; const rr = p.rooms.find((x) => x.id === g.roomId);
    const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
    const next = { ...g, w: g.h, h: g.w, x: Math.round(cx - g.h / 2), y: Math.round(cy - g.w / 2), rot: ((g.rot + 90) % 360) as 0 | 90 | 180 | 270 };
    if (rr && !fitsAt(p, next, rr)) { setMsg("Turning it here would hit a wall or another piece. Move it to open floor first."); return p; }
    setMsg(null); Object.assign(g, next); return p;
  }, `Rotated ${c.name}`);

  const specs = schemaFor(f.kind).filter((d) => d.type !== "number" || ["seatHeight", "legHeight", "armHeight"].includes(d.key)).slice(0, 8);

  return (
    <div data-testid="furniture-card" key={f.id}
      className="pointer-events-auto absolute right-3 top-3 z-20 flex max-h-[calc(100%-13.5rem)] w-[min(22rem,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border bg-card/95 shadow-2xl backdrop-blur-xl ng-slide-in">
      <div className="flex items-start gap-3 border-b border-border p-3">
        <span className="mt-0.5 size-9 shrink-0 rounded-lg border border-border" style={{ background: c.color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight" data-testid="furniture-card-name">{f.sku?.name ?? c.name}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{f.sku ? <BrandChip brand={f.sku.brand} /> : c.code}{room ? ` · ${room.name}` : ""}</p>
        </div>
        <button onClick={() => select(null)} className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close details"><X className="size-4" /></button>
      </div>

      <div className="grid grid-cols-3 gap-px bg-border text-center">
        {[["Width", f.w], ["Depth", f.h], ["Height", Number(f.params?.height ?? c.height)]].map(([k, v]) => (
          <div key={k as string} className="bg-card px-2 py-2">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{k}</p>
            <p className="font-mono text-sm">{formatFtIn(v as number)}</p>
            <p className="font-mono text-[10px] text-muted-foreground">{Math.round(v as number)} mm</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{f.sku ? "Product price" : "Made to order"}</p>
          <p className="font-mono text-base font-semibold text-accent" data-testid="furniture-card-cost">{line ? formatINR(line.total) : "—"}</p>
        </div>
        <div className="flex gap-1">
          <IconBtn label="Rotate" onClick={rotate} disabled={f.locked}><RotateCw /></IconBtn>
          <IconBtn label="Inspect in 3D" onClick={() => onInspect(f.id)} testId="card-inspect"><Box /></IconBtn>
          {f.sku?.url && <a href={f.sku.url} target="_blank" rel="noopener noreferrer" className="grid size-8 place-items-center rounded-lg border border-border text-muted-foreground hover:text-foreground" aria-label="Open product page"><ExternalLink className="size-4" /></a>}
          <IconBtn label="Remove" danger onClick={() => { update((p) => ({ ...p, furniture: p.furniture.filter((x) => x.id !== f.id) }), `Removed ${c.name}`); select(null); }}><Trash2 /></IconBtn>
        </div>
      </div>
      {msg && <p className="mx-3 mb-2 rounded-md bg-amber-500/10 p-2 text-xs text-amber-200" data-testid="furniture-card-msg">{msg}</p>}

      <div className="flex gap-1 border-y border-border px-3 py-1.5" role="tablist">
        {hasProducts && <TabBtn on={curTab === "products"} onClick={() => setTab("products")} testId="tab-products">Buy real ({productsFor(f.kind).length})</TabBtn>}
        <TabBtn on={curTab === "details"} onClick={() => setTab("details")} testId="tab-details">What it&apos;s made of</TabBtn>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {curTab === "products" ? (
<>
          <RealProducts category={f.kind} space={{ w: f.w, h: f.h }} room={room ? { w: room.w, h: room.h } : undefined} chosenId={chosenId} onUse={use} />
          <button onClick={() => useStudio.getState().setOptions({ roomId: room?.id, category: f.kind, tab: "browse" })} data-testid="card-all-options"
            className="mt-2 w-full rounded-lg border border-primary/40 py-1.5 text-xs font-medium text-primary hover:bg-primary/10">Open full options page{room ? ` for ${room.name}` : ""} →</button>
          </>
        ) : (
          <div className="space-y-3 text-xs" data-testid="furniture-specs">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {specs.map((d) => (
                <React.Fragment key={d.key}>
                  <dt className="text-muted-foreground">{d.label}</dt>
                  <dd className="text-right">{formatParam(f.kind, d.key, f.params?.[d.key])}</dd>
                </React.Fragment>
              ))}
            </dl>
            {line && (
              <div className="rounded-lg border border-border p-2 font-mono text-[11px] text-muted-foreground">
                Materials {formatINR(line.material)} · Labour {formatINR(line.labour)} · GST {formatINR(line.gst)}
              </div>
            )}
            <p className="text-muted-foreground">Change any of these by voice (“make the sofa legs walnut”) or in the right panel.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function IconBtn({ children, label, onClick, disabled, danger, testId }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean; testId?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} title={label} data-testid={testId}
      className={cn("grid size-8 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 [&_svg]:size-4", danger && "hover:border-red-400/50 hover:text-red-300")}>
      {children}
    </button>
  );
}

function TabBtn({ children, on, onClick, testId }: { children: React.ReactNode; on: boolean; onClick: () => void; testId: string }) {
  return (
    <button role="tab" aria-selected={on} onClick={onClick} data-testid={testId}
      className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", on ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}>{children}</button>
  );
}

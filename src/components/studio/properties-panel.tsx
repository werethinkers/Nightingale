"use client";
// Right-hand panel: what's selected (room / furniture) or the whole project.
// Every control edits the same Plan object, so 3D, drawings, BOM, BOQ and cost follow at once.
import * as React from "react";
import { AlertTriangle, Box, Download, FileText, Lock, LockOpen, RotateCw, Ruler, Trash2, Wrench } from "lucide-react";
import { useStudio } from "@/lib/store";
import {
  checkPlan, roomAreaSqft, roomAreaSqm, resizeRoom, neighbours, placeFurniture, fitsAt, fillGaps, resolveMaterial, wallMat, floorMat,
  type FurnitureKind, type Issue, type Plan, type Side,
} from "@/lib/plan";
import { FURNITURE_CATALOG, schemaFor, validateParam, formatParam, type ParamDef } from "@/lib/furniture";
import { costPlan, formatINR, RATE_CARDS, type CostLine } from "@/lib/cost";
import { floorLabel } from "@/lib/generator";
import { RUG_SIZES } from "@/lib/library";
import { STYLES, applyStyle, type StyleId } from "@/lib/styles";
import { luxGrid } from "@/lib/lighting";
import { formatFtIn, parseLength } from "@/lib/units";
import { downloadText } from "@/lib/requirements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MaterialPicker, RugPicker, ColourDetect, Swatch } from "@/components/studio/material-picker";
import { cn } from "@/lib/utils";
import { RealProducts } from "@/components/studio/real-products";
import { DesignAssistant } from "@/components/studio/design-assistant";
import { fansFor, productsFor, type Product } from "@/lib/products";
import { ProductRow, checkedLabel } from "@/components/studio/real-products";
import { estimate } from "@/lib/options";
import { isOutdoor, isWet, type Room } from "@/lib/plan";

/** What to buy for the whole home: chosen products, plus fans and lights sized from the plan. */
function ShoppingList({ plan }: { plan: Plan }) {
  const { select } = useStudio();
  const fans = plan.rooms.filter((r) => !isOutdoor(r) && !isWet(r)).reduce((n, r) => n + fansFor(roomAreaSqm(r)), 0);
  const lights = plan.lights.length;
  const chosen = plan.furniture.filter((f) => f.sku);
  const unpicked = [...new Set(plan.furniture.filter((f) => !f.sku && productsFor(f.kind).length).map((f) => f.kind))];
  const cheapest = (c: "fan" | "light") => productsFor(c).find((p) => p.price != null) as Product | undefined;
  const bldc = productsFor("fan").find((p) => /BLDC/.test(p.name));
  const fan = cheapest("fan"), light = cheapest("light");
  const picked = estimate(plan);
  const pickedCats = new Set(picked.lines.map((l) => l.cat.id));
  const total = chosen.filter((f) => !picked.lines.some((l) => l.product.id === f.sku?.code)).reduce((s, f) => s + (f.sku?.price ?? 0), 0)
    + (pickedCats.has("fan") ? 0 : (fan?.price ?? 0) * fans) + (pickedCats.has("light") ? 0 : (light?.price ?? 0) * lights) + picked.total;
  return (
    <div className="space-y-2 text-xs" data-testid="shopping-list">
      {chosen.map((f) => (
        <button key={f.id} onClick={() => select(f.id)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-left hover:bg-muted">
          <span className="min-w-0 truncate">{f.sku!.name ?? f.sku!.code} <span className="text-muted-foreground">· {f.sku!.brand}</span></span>
          <span className="shrink-0 font-mono">{formatINR(f.sku!.price)}</span>
        </button>
      ))}
      {fan && fans > 0 && <div><p className="mb-1 text-muted-foreground">{fans} ceiling fans, cheapest shown{bldc ? ` (BLDC from ${formatINR(bldc.price ?? 0)} saves power)` : ""}:</p><ProductRow p={fan} /></div>}
      {light && lights > 0 && <div><p className="mb-1 text-muted-foreground">{lights} downlights, cheapest shown:</p><ProductRow p={light} /></div>}
      {!!unpicked.length && <p className="text-muted-foreground">Real products are available for: {unpicked.map((k) => FURNITURE_CATALOG[k].name.toLowerCase()).join(", ")}. Click a piece to compare and pick one.</p>}
      {picked.lines.length > 0 && <div className="flex items-center justify-between px-1 font-mono"><span className="text-muted-foreground">Picked in Options ({picked.lines.length})</span><span>{formatINR(picked.total)}</span></div>}
      <div className="flex items-center justify-between rounded-lg border border-border bg-background/50 px-2.5 py-2 font-mono">
        <span className="text-muted-foreground">Buy-list total</span><span className="font-semibold" data-testid="shopping-total">{formatINR(total)}</span>
      </div>
      <p className="text-[10px] text-muted-foreground">Retail prices as listed on {checkedLabel}; confirm with the seller.</p>
      <button onClick={() => useStudio.getState().setOptions({ tab: "estimate" })} data-testid="open-estimate" className="w-full rounded-lg bg-primary py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90">Choose everything room by room & see the estimate →</button>
    </div>
  );
}

function FanLightPicks({ room, lights, luxOk }: { room: Room; lights: number; luxOk?: boolean }) {
  const [tab, setTab] = React.useState<"fan" | "light">(isOutdoor(room) || isWet(room) ? "light" : "fan");
  const fans = isOutdoor(room) || isWet(room) ? 0 : fansFor(roomAreaSqm(room));
  return (
    <div className="space-y-2" data-testid="fan-light-picks">
      <p className="text-xs text-muted-foreground">
        {fans ? <>Needs <b className="text-foreground">{fans} × 1200 mm fan{fans > 1 ? "s" : ""}</b> for {roomAreaSqft(room).toFixed(0)} sqft. </> : null}
        {lights ? <>{lights} light{lights > 1 ? "s" : ""} placed{luxOk === false ? ", below the target light level: add more" : ""}.</> : <>No lights placed yet. Use the bulb tool.</>}
      </p>
      <div className="flex gap-1">
        {(["fan", "light"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={cn("rounded-full border px-2.5 py-0.5 text-[11px]", tab === t ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
            {t === "fan" ? "Ceiling fans" : "Downlights & panels"}
          </button>
        ))}
      </div>
      <RealProducts category={tab} limit={4} />
      <button onClick={() => useStudio.getState().setOptions({ roomId: room.id, tab: "browse" })} data-testid="room-all-options"
        className="w-full rounded-lg border border-primary/40 py-1.5 text-xs font-medium text-primary hover:bg-primary/10">Everything {room.name} needs: AC, paint, tiles, lights… →</button>
    </div>
  );
}

const Section = ({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) => (
  <section className="space-y-2.5">
    <h3 className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}{right}</h3>
    {children}
  </section>
);

function LengthField({ label, mm, onCommit, testId, error }: { label: string; mm: number; onCommit: (mm: number) => void; testId: string; error?: string | null }) {
  const [v, setV] = React.useState(formatFtIn(mm));
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => setV(formatFtIn(mm)), [mm]);
  const commit = () => {
    const parsed = parseLength(v); // a bare number is rejected: we never guess the unit
    if (parsed == null) { setErr("Add a unit: 12 ft, 3.6 m or 3600 mm"); return; }
    if (parsed < 600 || parsed > 50000) { setErr("Between 600 mm and 50 m"); return; }
    setErr(null); if (Math.round(parsed) !== Math.round(mm)) onCommit(Math.round(parsed));
  };
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input data-testid={testId} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()}
        className={cn("font-mono", (err || error) && "border-destructive")} title="e.g. 14'6&quot;, 14 ft 6 in, 4.42 m, 4420 mm" />
      <span className={cn("block font-mono text-[11px]", err || error ? "text-red-300" : "text-muted-foreground")}>{err ?? error ?? `${Math.round(mm)} mm · ${(mm / 1000).toFixed(3)} m`}</span>
    </label>
  );
}

/** Configurator: one slider or select per template parameter. */
function Configurator({ fid }: { fid: string }) {
  const { plan, update } = useStudio();
  const f = plan.furniture.find((x) => x.id === fid)!;
  const [msg, setMsg] = React.useState<string | null>(null);
  const defs = schemaFor(f.kind);
  const set = (d: ParamDef, raw: number | string) => {
    const v = validateParam(f.kind, d.key, raw);
    if (!v.ok) { setMsg(v.reason); return; }
    // footprint params must still fit the room without collisions
    if (d.key === "width" || d.key === "depth") {
      const turned = f.rot === 90 || f.rot === 270;
      const along = (d.key === "width") !== turned ? "w" : "h";
      const next = { ...f, [along]: Number(v.value) };
      const r = plan.rooms.find((x) => x.id === f.roomId);
      if (r && !fitsAt(plan, next, r)) { setMsg(`${d.label} ${v.value} mm would hit a wall, a door swing or another piece. Move it first.`); return; }
    }
    setMsg(null);
    update((p) => {
      const g = p.furniture.find((x) => x.id === fid)!;
      g.params = { ...(g.params ?? {}), [d.key]: v.value };
      if (d.key === "width" || d.key === "depth") { const turned = g.rot === 90 || g.rot === 270; if ((d.key === "width") !== turned) g.w = Number(v.value); else g.h = Number(v.value); }
      return p;
    }, `${FURNITURE_CATALOG[f.kind].name}: ${d.label} ${formatParam(f.kind, d.key, v.value)}`);
  };
  return (
    <div className="space-y-3" data-testid="configurator">
      {msg && <p className="rounded-md bg-amber-500/10 p-2 text-xs text-amber-200">{msg}</p>}
      {defs.map((d) => {
        const cur = f.params?.[d.key];
        return d.type === "number" ? (
          <label key={d.key} className="block text-xs">
            <span className="flex justify-between text-muted-foreground"><span>{d.label}</span><span className="font-mono text-foreground">{formatParam(f.kind, d.key, cur)}</span></span>
            <input type="range" min={d.min} max={d.max} step={d.step} value={Number(cur ?? d.min)} aria-label={d.label} data-testid={`param-${d.key}`}
              onChange={(e) => set(d, +e.target.value)} className="mt-1 w-full accent-pink-500" />
          </label>
        ) : (
          <label key={d.key} className="block text-xs">
            <span className="text-muted-foreground">{d.label}</span>
            <select value={String(cur ?? "")} onChange={(e) => set(d, e.target.value)} aria-label={d.label} data-testid={`param-${d.key}`}
              className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs">
              {d.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        );
      })}
    </div>
  );
}

export function PropertiesPanel({ onInspect }: { onInspect?: (id: string) => void }) {
  const { plan, selectedId, update, select, marginRate, setMargin, levels, levelIndex, requirements } = useStudio();
  const room = plan.rooms.find((r) => r.id === selectedId);
  const furn = plan.furniture.find((f) => f.id === selectedId);
  const cost = React.useMemo(() => costPlan(plan, { marginRate }), [plan, marginRate]);
  const issues = React.useMemo(() => checkPlan(plan), [plan]);
  // every floor of a generated building, with this floor's latest edits
  const building = React.useMemo(() => {
    if (!levels || levels.length < 2) return null;
    const all = levels.map((p, i) => (i === levelIndex ? plan : p));
    const costs = all.map((p) => costPlan(p, { marginRate }));
    return {
      floors: all.filter(p=>p.level!==-1).length, basement:all.some(p=>p.level===-1),
      sqft: all.reduce((t, p) => t + p.rooms.filter((r) => r.kind !== "garden" && !r.site && !r.voidSpace).reduce((s, r) => s + roomAreaSqft(r), 0), 0),
      total: costs.reduce((t, c) => t + c.total, 0),
      client: costs.reduce((t, c) => t + c.clientTotal, 0),
    };
  }, [levels, levelIndex, plan, marginRate]);
  const [addKind, setAddKind] = React.useState<FurnitureKind>("sofa");
  const [sizeErr, setSizeErr] = React.useState<string | null>(null);
  const [askSide, setAskSide] = React.useState<{ dim: "w" | "h"; mm: number; options: Side[] } | null>(null);
  const [addErr, setAddErr] = React.useState<string | null>(null);
  React.useEffect(() => { setSizeErr(null); setAskSide(null); setAddErr(null); }, [selectedId]);

  if (furn) {
    const c = FURNITURE_CATALOG[furn.kind];
    const line = cost.lines.find((l) => l.refId === furn.id);
    const r = plan.rooms.find((x) => x.id === furn.roomId);
    const rotate = () => update((p) => {
      const f = p.furniture.find((x) => x.id === furn.id)!; const rr = p.rooms.find((x) => x.id === f.roomId);
      const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
      const next = { ...f, w: f.h, h: f.w, x: Math.round(cx - f.h / 2), y: Math.round(cy - f.w / 2), rot: ((f.rot + 90) % 360) as 0 | 90 | 180 | 270 };
      if (rr && !fitsAt(p, next, rr)) { setAddErr("Turning it here would hit a wall or another piece. Move it to open floor first."); return p; }
      setAddErr(null); Object.assign(f, next); return p;
    }, `Rotated ${c.name}`);
    return (
      <div className="space-y-5 p-4" data-testid="properties">
        <Section title="Furniture" right={c.code && <span className="font-mono normal-case tracking-normal">{c.code}</span>}>
          <p className="font-medium">{c.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{formatFtIn(furn.w)} × {formatFtIn(furn.h)} · {furn.w} × {furn.h} mm{r ? ` · ${r.name}` : ""}</p>
          {addErr && <p className="rounded-md bg-amber-500/10 p-2 text-xs text-amber-200">{addErr}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={rotate} disabled={furn.locked}><RotateCw /> Rotate</Button>
            <Button size="sm" variant="outline" onClick={() => onInspect?.(furn.id)} data-testid="inspect-btn"><Box /> Inspect 3D</Button>
            <Button size="sm" variant="ghost" onClick={() => update((p) => { const f = p.furniture.find((x) => x.id === furn.id)!; f.locked = !f.locked; return p; }, furn.locked ? "Unlocked" : "Locked")} aria-label={furn.locked ? "Unlock" : "Lock"}>{furn.locked ? <Lock /> : <LockOpen />}</Button>
            <Button size="sm" variant="destructive" onClick={() => { update((p) => ({ ...p, furniture: p.furniture.filter((x) => x.id !== furn.id) }), `Removed ${c.name}`); select(null); }}><Trash2 /></Button>
          </div>
          {line && <p className="rounded-lg border border-border p-2 font-mono text-xs">Cost {formatINR(line.total)} <span className="text-muted-foreground">(materials {formatINR(line.material)} · labour {formatINR(line.labour)} · GST {formatINR(line.gst)})</span></p>}
        </Section>
        {furn.kind === "rug" ? (
          <Section title="Rug">
            <RugPicker value={furn.rug?.patternId} size={RUG_SIZES.find((s) => (s.w === furn.w && s.h === furn.h) || (s.w === furn.h && s.h === furn.w))?.id}
              onPick={(id, sz) => update((p) => {
                const f = p.furniture.find((x) => x.id === furn.id)!; const s = RUG_SIZES.find((x) => x.id === sz)!;
                const rr = p.rooms.find((x) => x.id === f.roomId);
                const turned = f.w > f.h;
                const w = turned ? s.h : s.w, h = turned ? s.w : s.h;
                const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
                f.rug = { patternId: id };
                if (rr && w <= rr.w && h <= rr.h) { f.w = w; f.h = h; f.x = Math.round(Math.min(Math.max(cx - w / 2, rr.x), rr.x + rr.w - w)); f.y = Math.round(Math.min(Math.max(cy - h / 2, rr.y), rr.y + rr.h - h)); }
                return p;
              }, "Rug changed")} />
          </Section>
        ) : (
          <><Section title="Configure"><Configurator fid={furn.id} /></Section>
          <Section title="Partner catalogue"><CatalogueFits fid={furn.id} /></Section></>
        )}
        <IssueList issues={issues.filter((i) => i.ids.includes(furn.id))} />
      </div>
    );
  }

  if (room) {
    const lines = cost.lines.filter((l) => l.roomId === room.id);
    const roomIssues = issues.filter((i) => i.ids.includes(room.id) || plan.furniture.some((f) => f.roomId === room.id && i.ids.includes(f.id)));
    const nb = neighbours(plan, room.id);
    const lux = luxGrid(plan).find((l) => l.roomId === room.id);
    const doResize = (dim: "w" | "h", mm: number, prefer?: Side) => {
      const res = resizeRoom(plan, room.id, dim, mm, prefer);
      if (!res.ok) { setSizeErr(res.reason); return; }
      if (res.options && !prefer) { setAskSide({ dim, mm, options: res.options }); return; }
      setSizeErr(null); setAskSide(null);
      useStudio.getState().setPlan(res.plan, { label: `${room.name} ${dim === "w" ? "width" : "length"} ${formatFtIn(mm)}` });
      select(room.id);
    };
    const sideName = { n: "north", s: "south", e: "east", w: "west" } as const;
    return (
      <div className="space-y-6 p-4" data-testid="properties">
        <Section title="Room">
          <Input value={room.name} onChange={(e) => update((p) => { p.rooms.find((r) => r.id === room.id)!.name = e.target.value; return p; }, "Renamed room")} aria-label="Room name" />
          <div className="grid grid-cols-2 gap-3">
            <LengthField testId="room-width" label="Width (E–W)" mm={room.w} onCommit={(mm) => doResize("w", mm)} />
            <LengthField testId="room-length" label="Length (N–S)" mm={room.h} onCommit={(mm) => doResize("h", mm)} />
          </div>
          {sizeErr && <p className="rounded-md bg-red-500/10 p-2 text-xs text-red-300" data-testid="size-error">{sizeErr}</p>}
          {askSide && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
              Which wall should move? The room on that side absorbs the change, so nothing overlaps or leaves a gap.
              <div className="mt-1.5 flex gap-1.5">{askSide.options.map((s) => <button key={s} className="rounded-full border border-amber-400/40 px-2 py-0.5 capitalize" onClick={() => doResize(askSide.dim, askSide.mm, s)}>{sideName[s]} wall</button>)}</div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background/50 p-3 font-mono text-sm">
            <span className="text-muted-foreground">Area</span><span className="text-right text-accent" data-testid="room-area">{roomAreaSqft(room).toFixed(1)} sqft</span>
            <span className="text-muted-foreground" /><span className="text-right text-xs text-muted-foreground">{roomAreaSqm(room).toFixed(2)} m²</span>
            {lux && <><span className="text-muted-foreground">Light</span><span className={cn("text-right text-xs", lux.ok ? "text-emerald-300" : "text-amber-300")}>{Math.round(lux.avg)} lux / {lux.target} target</span></>}
          </div>
          {!!nb.length && <p className="text-[11px] text-muted-foreground">Shares walls with {nb.map((n) => n.room.name).join(", ")}. Resizing moves the shared wall, and they adjust.</p>}
          {room.labelled && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
              <Ruler className="mt-0.5 size-3.5 shrink-0 text-accent" />
              <span>Printed on drawing: <b className="text-foreground">{room.labelled}</b>. Measured: <b className="text-foreground">{formatFtIn(room.w)} × {formatFtIn(room.h)}</b>.</span>
            </p>
          )}
        </Section>

        <Section title="Walls">
          <PaletteRef plan={plan} value={room.wallColor} kind="wall" onPick={(v) => update((p) => { p.rooms.find((r) => r.id === room.id)!.wallColor = v; return p; }, `${room.name} walls`)} />
          <MaterialPicker compact value={wallMat(plan, room).id} categories={["paint", "india", "wood", "stone"]} onPick={(m) => update((p) => { p.rooms.find((r) => r.id === room.id)!.wallColor = m.id; return p; }, `${room.name} walls ${m.name}`)} />
        </Section>
        <Section title="Floor">
          <PaletteRef plan={plan} value={room.floor} kind="floor" onPick={(v) => update((p) => { p.rooms.find((r) => r.id === room.id)!.floor = v; return p; }, `${room.name} floor`)} />
          <MaterialPicker compact value={floorMat(plan, room).id} categories={["floor", "stone", "india"]} onPick={(m) => update((p) => { p.rooms.find((r) => r.id === room.id)!.floor = m.id; return p; }, `${room.name} floor ${m.name}`)} />
        </Section>
        <Section title="Fans & lights to buy">
          <FanLightPicks room={room} lights={plan.lights.filter((l) => l.roomId === room.id).length} luxOk={lux?.ok} />
        </Section>
        <Section title="Ceiling">
          <MaterialPicker compact value={room.ceiling} categories={["ceiling"]} onPick={(m) => update((p) => { p.rooms.find((r) => r.id === room.id)!.ceiling = m.id; return p; }, `${room.name} ceiling ${m.name}`)} />
        </Section>

        <Section title="Add furniture">
          <div className="flex gap-2">
            <select value={addKind} onChange={(e) => setAddKind(e.target.value as FurnitureKind)} className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm" aria-label="Furniture type">
              {Object.entries(FURNITURE_CATALOG).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
            <Button size="sm" className="h-9" data-testid="add-furniture" onClick={() => {
              const f = placeFurniture(plan, addKind, room);
              if (!f) { setAddErr(`${FURNITURE_CATALOG[addKind].name} doesn't fit anywhere in ${room.name} without touching a wall opening or another piece.`); return; }
              setAddErr(null); update((p) => { p.furniture.push(f); return p; }, `Added ${FURNITURE_CATALOG[addKind].name}`); select(f.id);
            }}>Add</Button>
          </div>
          {addErr && <p className="text-xs text-amber-200">{addErr}</p>}
        </Section>

        <Section title="Cost for this room"><CostTable lines={lines} /></Section>
        <IssueList issues={roomIssues} />
        <Button variant="destructive" size="sm" onClick={() => {
          // removing a room would leave a hole; the space becomes a passage instead so the plan stays tiled
          update((p) => fillGaps({ ...p, rooms: p.rooms.filter((r) => r.id !== room.id), furniture: p.furniture.filter((f) => f.roomId !== room.id), openings: p.openings.filter((o) => o.roomId !== room.id) }), `Removed ${room.name}`);
          select(null);
        }}><Trash2 /> Remove room (space becomes passage)</Button>
      </div>
    );
  }

  const totalSqft = plan.rooms.filter((r) => r.kind !== "garden" && !r.site && !r.voidSpace).reduce((s, r) => s + roomAreaSqft(r), 0);
  return (
    <div className="space-y-6 p-4" data-testid="properties">
      <Section title="Project">
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background/50 p-3 font-mono text-sm">
          <span className="text-muted-foreground">Rooms</span><span className="text-right">{plan.rooms.length}</span>
          <span className="text-muted-foreground">Built-up*</span><span className="text-right text-accent">{totalSqft.toFixed(0)} sqft</span>
          <span className="text-muted-foreground">Revision</span><span className="text-right">{plan.revision}</span>
        </div>
        <p className="text-[11px] text-muted-foreground">*Sum of room areas on this floor, excluding garden.</p>
      </Section>

      {building && (
        <Section title="Whole building">
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background/50 p-3 font-mono text-sm" data-testid="building-card">
            <span className="text-muted-foreground">Floors</span><span className="text-right">{building.basement?"B + ":""}{floorLabel(building.floors)}</span>
            <span className="text-muted-foreground">Built-up, all floors</span><span className="text-right text-accent" data-testid="building-sqft">{building.sqft.toFixed(0)} sqft</span>
            <span className="text-muted-foreground">Total incl. GST</span><span className="text-right" data-testid="building-total">{formatINR(building.total)}</span>
            <span className="font-semibold">Client price</span><span className="text-right font-semibold">{formatINR(building.client)}</span>
          </div>
          <p className="text-[11px] text-muted-foreground">Live cost below is for the floor you are on.</p>
        </Section>
      )}

      {requirements && (
        <Section title="Requirements">
          <div className="flex items-center gap-3 rounded-lg border border-border bg-background/50 p-3" data-testid="requirements-card">
            <FileText className="size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 text-xs"><b className="block truncate text-sm font-medium">{requirements.fileName}</b><span className="text-muted-foreground">The client&apos;s brief and the floors generated from it</span></span>
            <Button size="sm" variant="outline" onClick={() => downloadText(requirements.text, requirements.fileName, requirements.type)} data-testid="panel-download-requirements"><Download className="size-3.5" />Download</Button>
          </div>
        </Section>
      )}

      <Section title="Live cost" right={<span className="normal-case tracking-normal">{cost.city} · rates {cost.updated}</span>}>
        <div className="rounded-lg border border-pink-500/30 bg-pink-500/10 p-3" data-testid="cost-card">
          <p className="text-xs text-muted-foreground">{building ? "This floor" : "Project"} total incl. 18% GST</p>
          <p className="mt-1 font-mono text-xl font-semibold" data-testid="cost-total">{formatINR(cost.total)}</p>
          <div className="mt-2 grid grid-cols-2 gap-x-2 font-mono text-xs">
            <span className="text-muted-foreground">Materials</span><span className="text-right">{formatINR(cost.material)}</span>
            <span className="text-muted-foreground">Labour</span><span className="text-right">{formatINR(cost.labour)}</span>
            <span className="text-muted-foreground">GST 18%</span><span className="text-right">{formatINR(cost.gst)}</span>
            <span className="text-muted-foreground">Margin {Math.round(marginRate * 100)}%</span><span className="text-right">{formatINR(cost.margin)}</span>
            <span className="font-semibold">Client price</span><span className="text-right font-semibold">{formatINR(cost.clientTotal)}</span>
          </div>
        </div>
        <label className="block text-xs text-muted-foreground">Firm margin <input type="range" min={0} max={0.6} step={0.01} value={marginRate} onChange={(e) => setMargin(+e.target.value)} className="w-full accent-pink-500" aria-label="Margin" /></label>
        <label className="block text-xs text-muted-foreground">City rate card
          <select value={plan.city} onChange={(e) => update((p) => ({ ...p, city: e.target.value }), `City ${e.target.value}`)} className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs" aria-label="City">
            {RATE_CARDS.map((c) => <option key={c.city}>{c.city}</option>)}
          </select>
        </label>
        <p className="text-[11px] text-muted-foreground">Paint {cost.quantities.paintLitres} L · floor {cost.quantities.floorSqm} m² · skirting {cost.quantities.skirtingM} m</p>
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Every line ({cost.lines.length})</summary>
          <div className="mt-2"><CostTable lines={cost.lines} showRoom /></div>
        </details>
      </Section>

      <IssueList issues={issues} />

      <Section title="Shopping list"><ShoppingList plan={plan} /></Section>

      <Section title="Design assistant"><DesignAssistant /></Section>

      <Section title="Style">
        <div className="grid grid-cols-2 gap-1.5" data-testid="styles">
          {STYLES.map((s) => (
            <button key={s.id} onClick={() => update((p) => applyStyle(p, s.id as StyleId), `Style: ${s.name}`)} title={s.blurb}
              className={cn("rounded-lg border p-2 text-left text-xs", plan.style === s.id ? "border-pink-500 bg-pink-500/10" : "border-border hover:bg-secondary")}>
              <span className="mb-1 flex h-3 overflow-hidden rounded">{s.swatch.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span>{s.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Project palette">
        <p className="text-[11px] text-muted-foreground">Rooms that use a palette entry change together, e.g. set the primary wall once for every bedroom.</p>
        {Object.entries(plan.palette).map(([k, e]) => {
          const m = resolveMaterial(plan, e.materialId);
          return (
            <details key={k} className="rounded-lg border border-border p-2 text-xs">
              <summary className="flex cursor-pointer items-center gap-2">{m && <Swatch m={m} className="size-5" />}<b>{e.label}</b><span className="truncate text-muted-foreground">{m?.name}</span></summary>
              <div className="mt-2"><MaterialPicker compact value={e.materialId} categories={e.kind === "wall" || e.kind === "accent" ? ["paint", "india", "metal"] : e.kind === "floor" ? ["floor", "stone", "india"] : ["fabric"]}
                onPick={(mm) => update((p) => { p.palette[k] = { ...p.palette[k], materialId: mm.id }; return p; }, `${e.label}: ${mm.name}`)} /></div>
            </details>
          );
        })}
      </Section>

      <Section title="Colour from a photo">
        <ColourDetect onApply={(s) => update((p) => {
          p.palette = { ...p.palette,
            "primary-wall": { label: "Primary wall", kind: "wall", materialId: s.wall.id }, "accent-wall": { label: "Accent wall", kind: "wall", materialId: s.accent.id },
            floor: { label: "Main floor", kind: "floor", materialId: s.floor.id }, fabric: { label: "Accent fabric", kind: "fabric", materialId: s.fabric.id } };
          for (const r of p.rooms) if (!["garden", "porch", "sitout", "balcony", "toilet", "wash", "utility", "stair"].includes(r.kind)) { r.wallColor = r.kind === "living" ? "palette:accent-wall" : "palette:primary-wall"; r.floor = "palette:floor"; }
          return p;
        }, `Palette: ${s.name}`)} />
      </Section>

      <Section title="Rooms">
        <ul className="space-y-1">
          {plan.rooms.map((r) => (
            <li key={r.id}>
              <button onClick={() => select(r.id)} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary">
                <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: wallMat(plan, r).hex }} />{r.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{formatFtIn(r.w)} × {formatFtIn(r.h)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function PaletteRef({ plan, value, kind, onPick }: { plan: Plan; value: string; kind: "wall" | "floor"; onPick: (v: string) => void }) {
  const keys = Object.entries(plan.palette).filter(([, e]) => (kind === "wall" ? e.kind === "wall" : e.kind === "floor"));
  if (!keys.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {keys.map(([k, e]) => (
        <button key={k} onClick={() => onPick(`palette:${k}`)} className={cn("rounded-full border px-2 py-0.5 text-[11px]", value === `palette:${k}` ? "border-pink-500 bg-pink-500/10" : "border-border text-muted-foreground")}>{e.label}</button>
      ))}
    </div>
  );
}

function CostTable({ lines, showRoom }: { lines: CostLine[]; showRoom?: boolean }) {
  if (!lines.length) return <p className="text-xs text-muted-foreground">No costed items.</p>;
  return (
    <table className="w-full text-xs">
      <tbody>
        {lines.map((l) => (
          <tr key={l.id} className="border-b border-border/60 align-top last:border-0">
            <td className="py-1.5 pr-2">{showRoom && <span className="text-muted-foreground">{l.room} · </span>}{l.item}<div className="font-mono text-muted-foreground">{l.qty.toFixed(1)} {l.unit} · {l.rateNote}</div></td>
            <td className="whitespace-nowrap py-1.5 text-right font-mono">{formatINR(l.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  const { update } = useStudio();
  return (
    <section className="space-y-2" data-testid="issues">
      <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Plan check <Badge variant={issues.length ? "secondary" : "accent"}>{issues.length ? `${issues.length} issue${issues.length > 1 ? "s" : ""}` : "all clear"}</Badge>
      </h3>
      {issues.map((i, k) => (
        <div key={k} className={cn("flex gap-2 rounded-md p-2 text-xs", i.level === "error" ? "bg-destructive/10 text-red-300" : "bg-amber-500/10 text-amber-200")}>
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">{i.text}</span>
          {i.fix && <button className="flex shrink-0 items-center gap-1 rounded-full border border-current/40 px-2 py-0.5 text-[11px] hover:bg-white/5" onClick={() => update(i.fix!.apply, `Fix: ${i.fix!.label}`)} data-testid="issue-fix"><Wrench className="size-3" />{i.fix.label}</button>}
        </div>
      ))}
    </section>
  );
}

type CatProduct = { id: string; code: string; name: string; width_mm: number; depth_mm: number; height_mm: number; price_inr: number; lead_days: number; ng_brands?: { name: string } | null };
/** Products from the manufacturer catalogue API that fit this spot; picking one sizes the piece and prices it. */
function CatalogueFits({ fid }: { fid: string }) {
  const { plan, update } = useStudio();
  const f = plan.furniture.find((x) => x.id === fid)!;
  const room = plan.rooms.find((r) => r.id === f.roomId);
  const [items, setItems] = React.useState<CatProduct[] | null>(null);
  const maxW = room ? Math.max(room.w, room.h) : 0;
  React.useEffect(() => {
    let live = true;
    fetch(`/api/catalogue?kind=${encodeURIComponent(f.kind)}${maxW ? `&maxWidth=${maxW}` : ""}`).then((r) => r.json()).then((d) => { if (live) setItems(d.products ?? []); }).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [f.kind, maxW]);
  if (items === null) return <p className="text-xs text-muted-foreground">Checking the catalogue…</p>;
  if (!items.length) return <p className="text-xs text-muted-foreground" data-testid="catalogue-empty">No partner products for this piece yet. The estimate uses the parametric model and city rates.</p>;
  return (
    <div className="space-y-1.5" data-testid="catalogue-list">
      {items.slice(0, 6).map((c) => {
        const rot = f.rot === 90 || f.rot === 270;
        const w = rot ? c.depth_mm : c.width_mm, h = rot ? c.width_mm : c.depth_mm;
        const ok = room ? fitsAt(plan, { id: f.id, kind: f.kind, x: f.x, y: f.y, w, h }, room) : false;
        const on = f.sku?.code === c.code;
        return (
          <button key={c.id} disabled={!ok} onClick={() => update((p) => { const x = p.furniture.find((q) => q.id === fid)!; x.w = w; x.h = h; x.sku = { brand: c.ng_brands?.name ?? "Partner", code: c.code, price: c.price_inr, leadDays: c.lead_days }; return p; }, `Picked ${c.name}`)}
            className={cn("flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs", on ? "border-primary bg-primary/10" : "border-border hover:bg-muted", !ok && "opacity-50")}>
            <span><span className="font-medium">{c.name}</span><br /><span className="text-muted-foreground">{c.ng_brands?.name} · {c.width_mm}×{c.depth_mm}×{c.height_mm} mm · {c.lead_days} days{!ok && " · doesn't fit here"}</span></span>
            <span className="font-medium">{formatINR(c.price_inr)}</span>
          </button>
        );
      })}
    </div>
  );
}

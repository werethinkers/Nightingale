"use client";
import * as React from "react";
import { AlertTriangle, Ruler, Trash2 } from "lucide-react";
import { useStudio } from "@/lib/store";
import { FLOORS, WALL_COLORS } from "@/lib/materials";
import { FURNITURE_CATALOG, checkPlan, costBreakdown, roomAreaSqft, roomAreaSqm, type FurnitureKind, placeFurniture } from "@/lib/plan";
import { formatFtIn, formatINR, parseLength } from "@/lib/units";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-2.5">
    <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</h3>
    {children}
  </section>
);

function LengthField({ label, mm, onCommit, testId }: { label: string; mm: number; onCommit: (mm: number) => void; testId: string }) {
  const [v, setV] = React.useState(formatFtIn(mm));
  const [err, setErr] = React.useState(false);
  React.useEffect(() => setV(formatFtIn(mm)), [mm]);
  const commit = () => {
    const parsed = parseLength(v); // a bare number is rejected: we never guess the unit
    if (parsed == null || parsed < 300 || parsed > 50000) { setErr(true); return; }
    setErr(false); onCommit(Math.round(parsed));
  };
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input data-testid={testId} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()}
        className={cn("font-mono", err && "border-destructive")} title="e.g. 14'6&quot;, 14 ft 6 in, 4.42 m, 4420 mm" />
      <span className="block font-mono text-[11px] text-muted-foreground">{Math.round(mm)} mm · {(mm / 1000).toFixed(3)} m</span>
    </label>
  );
}

export function PropertiesPanel() {
  const { plan, selectedId, update, select } = useStudio();
  const room = plan.rooms.find((r) => r.id === selectedId);
  const furn = plan.furniture.find((f) => f.id === selectedId);
  const cost = React.useMemo(() => costBreakdown(plan), [plan]);
  const issues = React.useMemo(() => checkPlan(plan), [plan]);
  const [addKind, setAddKind] = React.useState<FurnitureKind>("sofa");

  if (furn) {
    const c = FURNITURE_CATALOG[furn.kind];
    return (
      <div className="space-y-5 p-4" data-testid="properties">
        <Section title="Furniture">
          <p className="font-medium">{c.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{formatFtIn(furn.w)} × {formatFtIn(furn.h)} · {furn.w} × {furn.h} mm</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => update((p) => { const f = p.furniture.find((x) => x.id === furn.id)!; [f.w, f.h] = [f.h, f.w]; f.rot = f.rot ? 0 : 90; return p; })}>Rotate 90°</Button>
            <Button size="sm" variant="destructive" onClick={() => { update((p) => ({ ...p, furniture: p.furniture.filter((x) => x.id !== furn.id) })); select(null); }}><Trash2 /> Remove</Button>
          </div>
        </Section>
      </div>
    );
  }

  if (room) {
    const lines = cost.lines.filter((l) => l.roomId === room.id);
    const roomIssues = issues.filter((i) => i.ids.includes(room.id));
    return (
      <div className="space-y-6 p-4" data-testid="properties">
        <Section title="Room">
          <Input value={room.name} onChange={(e) => update((p) => { p.rooms.find((r) => r.id === room.id)!.name = e.target.value; return p; })} aria-label="Room name" />
          <div className="grid grid-cols-2 gap-3">
            <LengthField testId="room-width" label="Width (E–W)" mm={room.w} onCommit={(mm) => update((p) => { p.rooms.find((r) => r.id === room.id)!.w = mm; return p; })} />
            <LengthField testId="room-length" label="Length (N–S)" mm={room.h} onCommit={(mm) => update((p) => { p.rooms.find((r) => r.id === room.id)!.h = mm; return p; })} />
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background/50 p-3 font-mono text-sm">
            <span className="text-muted-foreground">Area</span><span className="text-right text-accent" data-testid="room-area">{roomAreaSqft(room).toFixed(1)} sqft</span>
            <span className="text-muted-foreground" /><span className="text-right text-xs text-muted-foreground">{roomAreaSqm(room).toFixed(2)} m²</span>
            <span className="text-muted-foreground">Perimeter</span><span className="text-right">{formatFtIn(2 * (room.w + room.h))}</span>
          </div>
          {room.labelled && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
              <Ruler className="mt-0.5 size-3.5 shrink-0 text-accent" />
              <span>Printed on drawing: <b className="text-foreground">{room.labelled}</b>. Measured: <b className="text-foreground">{formatFtIn(room.w)} × {formatFtIn(room.h)}</b>. Type the exact size above to correct it.</span>
            </p>
          )}
        </Section>

        <Section title="Wall colour">
          <div className="grid grid-cols-6 gap-1.5">
            {WALL_COLORS.map((c) => (
              <button key={c.id} title={c.name} aria-label={c.name} onClick={() => update((p) => { p.rooms.find((r) => r.id === room.id)!.wallColor = c.id; return p; })}
                className={cn("aspect-square rounded-md border-2 transition-transform hover:scale-105", room.wallColor === c.id ? "border-primary ring-2 ring-primary/40" : "border-transparent")}
                style={{ background: c.hex }} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{WALL_COLORS.find((c) => c.id === room.wallColor)?.name}</p>
        </Section>

        <Section title="Floor">
          <div className="grid grid-cols-2 gap-1.5">
            {FLOORS.map((f) => (
              <button key={f.id} onClick={() => update((p) => { p.rooms.find((r) => r.id === room.id)!.floor = f.id; return p; })}
                className={cn("flex items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs transition-colors", room.floor === f.id ? "border-primary bg-primary/10" : "border-border hover:bg-secondary")}>
                <span className="size-4 shrink-0 rounded-sm border border-black/20" style={{ background: f.hex }} />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
          </div>
        </Section>

        <Section title="Add furniture">
          <div className="flex gap-2">
            <select value={addKind} onChange={(e) => setAddKind(e.target.value as FurnitureKind)} className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm">
              {Object.entries(FURNITURE_CATALOG).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
            <Button size="sm" className="h-9" onClick={() => update((p) => { const f = placeFurniture(addKind, p.rooms.find((r) => r.id === room.id)!); if (f) p.furniture.push(f); else alert("That item doesn't fit in this room with 150 mm clearance."); return p; })}>Add</Button>
          </div>
        </Section>

        <Section title="Cost for this room">
          <CostTable lines={lines} />
        </Section>
        {roomIssues.length > 0 && <Issues issues={roomIssues} />}
        <Button variant="destructive" size="sm" onClick={() => { update((p) => ({ ...p, rooms: p.rooms.filter((r) => r.id !== room.id), furniture: p.furniture.filter((f) => f.roomId !== room.id) })); select(null); }}><Trash2 /> Delete room</Button>
      </div>
    );
  }

  const totalSqft = plan.rooms.filter((r) => r.kind !== "garden").reduce((s, r) => s + roomAreaSqft(r), 0);
  return (
    <div className="space-y-6 p-4" data-testid="properties">
      <Section title="Project">
        <p className="font-medium" data-testid="plan-name">{plan.name}</p>
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background/50 p-3 font-mono text-sm">
          <span className="text-muted-foreground">Rooms</span><span className="text-right">{plan.rooms.length}</span>
          <span className="text-muted-foreground">Built-up*</span><span className="text-right text-accent">{totalSqft.toFixed(0)} sqft</span>
          <span className="text-muted-foreground">Plot</span><span className="text-right">{formatFtIn(plan.width)} × {formatFtIn(plan.height)}</span>
        </div>
        <p className="text-[11px] text-muted-foreground">*Sum of room areas, excluding garden.</p>
      </Section>
      <Section title="Finishing estimate">
        <div className="rounded-lg border border-primary/30 bg-primary/10 p-3">
          <p className="text-xs text-muted-foreground">Floors + wall paint, metro-India rates incl. labour</p>
          <p className="mt-1 font-mono text-lg font-semibold" data-testid="cost-total">{formatINR(cost.low)} – {formatINR(cost.high)}</p>
        </div>
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show every line ({cost.lines.length})</summary>
          <div className="mt-2"><CostTable lines={cost.lines} showRoom /></div>
        </details>
      </Section>
      <Issues issues={issues} />
      {plan.notes?.map((n) => <p key={n} className="rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">{n}</p>)}
      <Section title="Rooms">
        <ul className="space-y-1">
          {plan.rooms.map((r) => (
            <li key={r.id}>
              <button onClick={() => select(r.id)} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary">
                <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: WALL_COLORS.find((c) => c.id === r.wallColor)?.hex }} />{r.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{roomAreaSqft(r).toFixed(0)} sqft</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function CostTable({ lines, showRoom }: { lines: ReturnType<typeof costBreakdown>["lines"]; showRoom?: boolean }) {
  if (!lines.length) return <p className="text-xs text-muted-foreground">No costed items.</p>;
  return (
    <table className="w-full text-xs">
      <tbody>
        {lines.map((l, i) => (
          <tr key={i} className="border-b border-border/60 align-top last:border-0">
            <td className="py-1.5 pr-2">{showRoom && <span className="text-muted-foreground">{l.room} · </span>}{l.item}<div className="font-mono text-muted-foreground">{l.qty.toFixed(1)} {l.unit}</div></td>
            <td className="whitespace-nowrap py-1.5 text-right font-mono">{formatINR(l.low)}–{formatINR(l.high)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Issues({ issues }: { issues: ReturnType<typeof checkPlan> }) {
  return (
    <section className="space-y-2" data-testid="issues">
      <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Plan check <Badge variant={issues.length ? "secondary" : "accent"}>{issues.length ? `${issues.length} issue${issues.length > 1 ? "s" : ""}` : "all clear"}</Badge>
      </h3>
      {issues.map((i, k) => (
        <p key={k} className={cn("flex gap-2 rounded-md p-2 text-xs", i.level === "error" ? "bg-destructive/10 text-red-300" : "bg-amber-500/10 text-amber-200")}>
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {i.text}
        </p>
      ))}
    </section>
  );
}

"use client";
// "I already have floor plans": the client says how many floors, drops their plans (one image or
// DWG/DXF per floor, or one DWG with every floor on the sheet), arranges them floor by floor by
// dragging or with the arrows, sets the scale once for image plans, and we stack them into a model.
//
// The floor rows follow 21st.dev's "Sortable File List" (https://21st.dev/@sean0205/components/c-sortable-1):
// a drag handle, the file's icon, its name and a kind badge on each row, rebuilt with native drag
// and drop and this project's tokens. The step frame matches the guided setup (home-wizard.tsx).
import * as React from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, Copy, FileCode2, FileImage, GripVertical, Layers, Lightbulb, Ruler, UploadIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Chips } from "@/components/studio/wizard-controls";
import { Building } from "@/components/studio/wizard-plot";
import { floorLabel, levelName, MAX_FLOORS } from "@/lib/generator";
import { buildFloorLevels, cadFloors, placeFiles, swapFloors, type FloorFile, type FloorResult } from "@/lib/floorplans";
import { parseLength, formatFtIn } from "@/lib/units";
import type { Plan } from "@/lib/plan";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "floors", label: "Floors", title: "How many floors are in your plans?", sub: "Tap the building, up to G + 4." },
  { id: "place", label: "Arrange", title: "Put each plan on its floor", sub: "Drop all your plans at once or one per floor, then drag them to the right floor." },
  { id: "scale", label: "Scale", title: "Measure one length on your plan", sub: "Click both ends of a length you know, like the plot's front edge. Every image plan uses this scale." },
  { id: "build", label: "Build", title: "Ready to build your model", sub: "Check each floor, then build the 3D model." },
] as const;
type Slot = FloorFile | null;

const ACCEPT = "image/png,image/jpeg,image/webp,.dwg,.dxf";
const HEIGHTS = [{ v: 2743, label: "9 ft" }, { v: 3048, label: "10 ft" }, { v: 3353, label: "11 ft" }, { v: 3658, label: "12 ft" }];
const short = (i: number) => (i === 0 ? "G" : `G+${i}`);
const fileLabel = (f: FloorFile) => (f.kind === "cad" ? (f.viewName ? `${f.viewName}` : f.name) : f.kind === "image" ? f.name : "Same as the floor below");

async function readFile(f: File): Promise<FloorFile[]> {
  const n = f.name.toLowerCase();
  if (/\.(dwg|dxf)$/.test(n)) {
    if (f.size > 30 * 1024 * 1024) throw new Error(`${f.name} is larger than 30 MB.`);
    const { readCadFile } = await import("@/lib/cad");
    return cadFloors(await readCadFile(f), f.name);
  }
  if (/\.pdf$/.test(n)) throw new Error(`${f.name}: PDFs can't be read yet. Save each floor as a PNG or JPG, or use the DWG/DXF.`);
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) throw new Error(`${f.name} isn't a plan we can read. Use PNG, JPG, WebP, DWG or DXF.`);
  if (f.size > 8 * 1024 * 1024) throw new Error(`${f.name} is larger than 8 MB.`);
  const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(f); });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`${f.name} could not be opened.`)); i.src = src; });
  return [{ kind: "image", name: f.name.replace(/\.[^.]+$/, ""), src, pxW: img.naturalWidth, pxH: img.naturalHeight }];
}

export function FloorPlansFlow({ onExit, onDone }: { onExit: () => void; onDone: (levels: Plan[], results: FloorResult[], scaled: boolean) => void }) {
  const [step, setStep] = React.useState(0);
  const [slots, setSlots] = React.useState<Slot[]>([null, null]);
  const [mmPerPx, setMmPerPx] = React.useState<number | null>(null);
  const [height, setHeight] = React.useState(3048);
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const hasImages = slots.some((s) => s?.kind === "image");
  const steps = STEPS.filter((s) => s.id !== "scale" || hasImages);
  const cur = steps[Math.min(step, steps.length - 1)];
  const filled = slots.every(Boolean);
  const back = () => (step === 0 ? onExit() : setStep(step - 1));
  const next = () => setStep(Math.min(step + 1, steps.length - 1));

  const setFloors = (n: number) => setSlots((s) => (n < s.length ? s.slice(0, n) : [...s, ...Array<Slot>(n - s.length).fill(null)]));
  const addFiles = async (files: File[], at?: number) => {
    setError(null); setBusy(true);
    const errs: string[] = []; const got: FloorFile[] = [];
    for (const f of files) { try { got.push(...(await readFile(f))); } catch (e) { errs.push(e instanceof Error ? e.message : String(e)); } }
    setBusy(false);
    if (!got.length) { if (errs.length) setError(errs.join(" ")); return; }
    if (!name) { const first = got[0]; setName((first.kind === "image" || first.kind === "cad" ? first.name : "").replace(/\.[^.]+$/, "").replace(/\b(ground|first|second|third|fourth)\s*floor\b|\bplan\b/gi, "").trim()); }
    setSlots((s) => {
      let start = [...s];
      if (at != null && got.length === 1) { start[at] = got[0]; return start; }
      if (at != null) { start[at] = got[0]; const r = placeFiles(start, got.slice(1)); if (r.leftover.length) errs.push(`${r.leftover.length} more drawings than floors were left out.`); return r.slots; }
      const r = placeFiles(start, got);
      if (r.leftover.length) errs.push(`Only ${MAX_FLOORS} floors fit, so ${r.leftover.length} plan${r.leftover.length > 1 ? "s were" : " was"} left out.`);
      start = r.slots;
      return start;
    });
    if (errs.length) setError(errs.join(" "));
  };

  const built = React.useMemo(() => {
    if (!filled) return null;
    try { return buildFloorLevels(slots, { name: name.trim(), mmPerPx, wallHeight: height }); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [slots, filled, name, mmPerPx, height]);

  const canNext = cur.id === "place" ? filled : true;
  return (
    <div className="flex min-h-[22rem] flex-1 flex-col" data-testid="floor-plans-flow" data-step={cur.id}>
      <div className="shrink-0" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of ${steps.length}, ${cur.label}`}>
        <div aria-hidden className="flex gap-1">{steps.map((s, i) => <span key={s.id} className={cn("h-1 flex-1 rounded-full transition-colors", i <= step ? "bg-primary" : "bg-secondary")} />)}</div>
        <div className="mt-3 flex items-center gap-2">
          <button onClick={back} aria-label="Back" className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"><ChevronLeft className="size-4" /></button>
          <span className="text-[11px] tabular-nums text-muted-foreground">Step {step + 1} of {steps.length} · {cur.label}</span>
        </div>
        <h3 className="mt-2 text-lg font-semibold tracking-tight sm:text-2xl">{cur.title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">{cur.sub}</p>
      </div>

      <div className="mt-4 min-h-0 flex-1 overflow-y-auto pb-2 pr-1">
        {cur.id === "floors" && (
          <div>
            <Building floors={slots.length} lift={false} stilt={false} onFloors={setFloors} />
            <p className="mt-2 text-center text-sm font-medium" data-testid="fp-floors">{floorLabel(slots.length)}</p>
            <Tip>Have one DWG with every floor drawn side by side? Choose the number of floors in it, and on the next screen we split it onto the floors for you.</Tip>
          </div>
        )}
        {cur.id === "place" && <Arrange slots={slots} setSlots={setSlots} addFiles={addFiles} busy={busy} error={error} />}
        {cur.id === "scale" && <Scale slots={slots} mmPerPx={mmPerPx} setMmPerPx={setMmPerPx} />}
        {cur.id === "build" && (
          <div className="space-y-4">
            <label className="block"><span className="mb-1 block text-xs text-muted-foreground">Project name</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jain residence" data-testid="fp-name" /></label>
            <div><span className="mb-1.5 block text-xs text-muted-foreground">Height of each floor</span><Chips options={HEIGHTS} value={height} onChange={setHeight} testId="fp-height" /></div>
            {built && "error" in built ? <p className="text-sm text-destructive">{built.error}</p> : built && (
              <ul className="space-y-1.5" data-testid="fp-summary">
                {[...built.results].reverse().map((r) => (
                  <li key={r.level} className="flex items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                    <span className="grid h-7 w-10 shrink-0 place-items-center rounded-md bg-secondary text-[11px] font-semibold">{short(built.results.indexOf(r))}</span>
                    <span className="min-w-0 flex-1"><b className="block text-sm font-medium">{r.level}</b><span className="block truncate text-xs text-muted-foreground">{r.source}</span></span>
                    <span className={cn("shrink-0 text-right text-xs", r.ready ? "text-emerald-300" : "text-amber-200")}>{r.note}</span>
                  </li>
                ))}
              </ul>
            )}
            {built && !("error" in built) && !built.results.every((r) => r.ready) && (
              <Tip>DWG and DXF floors turn into rooms by themselves. Image floors open over their plan in the studio, where you trace the rooms with “Draw room”, and they then appear in 3D.</Tip>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-3 sm:pt-4">
        <Button variant="ghost" onClick={back}>Back</Button>
        {cur.id === "build"
          ? <Button disabled={!built || "error" in built} data-testid="fp-build" onClick={() => built && !("error" in built) && onDone(built.levels, built.results, mmPerPx != null)}><Layers className="size-4" />Build the model</Button>
          : <span className="flex items-center gap-2">
              {cur.id === "place" && !filled && <span className="hidden text-xs text-muted-foreground sm:inline">Every floor needs a plan</span>}
              {cur.id === "scale" && !mmPerPx && <Button variant="ghost" onClick={next} data-testid="fp-skip-scale">Set it later</Button>}
              <Button onClick={next} disabled={!canNext} data-testid="fp-next">Continue</Button>
            </span>}
      </div>
    </div>
  );
}

const Tip = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-4 flex gap-2.5 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground"><Lightbulb className="mt-px size-4 shrink-0 text-primary" /><span>{children}</span></p>
);

export function Arrange({ slots, setSlots, addFiles, busy, error }: {
  slots: Slot[]; setSlots: React.Dispatch<React.SetStateAction<Slot[]>>;
  addFiles: (files: File[], at?: number) => Promise<void>; busy: boolean; error: string | null;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const target = React.useRef<number | undefined>(undefined);
  const [over, setOver] = React.useState<number | "all" | null>(null);
  const [open, setOpen] = React.useState<number | null>(null);
  const [dragFrom, setDragFrom] = React.useState<number | null>(null);
  const pick = (at?: number) => { target.current = at; input.current?.click(); };
  const drop = (e: React.DragEvent, at?: number) => {
    e.preventDefault(); setOver(null);
    const from = e.dataTransfer.getData("text/x-floor");
    if (from !== "" && at != null) { setSlots((s) => swapFloors(s, Number(from), at)); setDragFrom(null); return; }
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length) addFiles(files, at);
  };
  const order = slots.map((_, i) => i).reverse(); // top floor first, like the building
  return (
    <div className="space-y-3">
      <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Choose plans" data-testid="fp-input"
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) addFiles(target.current != null ? f.slice(0, 1) : f, target.current); }} />
      <div onDragOver={(e) => { e.preventDefault(); setOver("all"); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e)}
        className={cn("flex items-center gap-3 rounded-xl border border-dashed p-3 transition-colors", over === "all" ? "border-primary bg-primary/10" : "border-input")} data-testid="fp-drop-all">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-background"><UploadIcon className={cn("size-4 opacity-70", busy && "animate-pulse")} /></span>
        <span className="min-w-0 flex-1 text-sm"><b className="block font-medium">{busy ? "Reading your plans…" : "Drop all your plans here"}</b><span className="text-xs text-muted-foreground">PNG, JPG, WebP, DWG or DXF. Files named “ground floor”, “first floor” go to that floor.</span></span>
        <Button variant="outline" size="sm" onClick={() => pick()} disabled={busy}>Choose files</Button>
      </div>
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      <ul className="space-y-1.5" data-testid="fp-floors-list">
        {order.map((i) => {
          const f = slots[i];
          const expanded = open === i && !!f && f.kind !== "same";
          return (
            <li key={i} data-testid={`fp-floor-${i}`}
              draggable={!!f} onDragStart={(e) => { e.dataTransfer.setData("text/x-floor", String(i)); e.dataTransfer.effectAllowed = "move"; setDragFrom(i); }} onDragEnd={() => setDragFrom(null)}
              onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver((o) => (o === i ? null : o))} onDrop={(e) => drop(e, i)}
              className={cn("rounded-xl border bg-background/40 transition-colors", over === i ? "border-primary bg-primary/10" : f ? "border-border" : "border-dashed border-input", dragFrom === i && "opacity-50")}>
              <div className="flex items-center gap-2 px-2 py-2">
                <GripVertical className={cn("size-4 shrink-0", f ? "cursor-grab text-muted-foreground" : "text-transparent")} aria-hidden />
                <span className="grid h-7 w-10 shrink-0 place-items-center rounded-md bg-secondary text-[11px] font-semibold">{short(i)}</span>
                {f ? (
                  <button type="button" onClick={() => setOpen((o) => (o === i ? null : i))} aria-expanded={expanded} disabled={f.kind === "same"} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    {f.kind === "cad" ? <FileCode2 className="size-4 shrink-0 text-primary" /> : f.kind === "image" ? <FileImage className="size-4 shrink-0 text-primary" /> : <Copy className="size-4 shrink-0 text-primary" />}
                    <span className="min-w-0 flex-1"><b className="block truncate text-sm font-medium">{fileLabel(f)}</b><span className="block truncate text-[11px] text-muted-foreground">{levelName(i)}{f.kind === "cad" && f.viewName ? ` · from ${f.name}` : ""}</span></span>
                    <span className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">{f.kind === "cad" ? "CAD" : f.kind === "image" ? "Image" : "Copy"}</span>
                    {f.kind !== "same" && <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")} />}
                  </button>
                ) : (
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
                    <span className="min-w-0 flex-1 truncate">{levelName(i)}: drop a plan</span>
                    <Button variant="outline" size="sm" onClick={() => pick(i)} data-testid={`fp-add-${i}`}>Add</Button>
                    {i > 0 && slots[i - 1] && <Button variant="ghost" size="sm" onClick={() => setSlots((s) => s.map((x, k) => (k === i ? { kind: "same" } : x)))} data-testid={`fp-same-${i}`}><Copy className="size-3.5" />Same as below</Button>}
                  </span>
                )}
                {f && (
                  <span className="flex shrink-0 items-center">
                    <IconBtn label="Move up a floor" disabled={i === slots.length - 1} onClick={() => setSlots((s) => swapFloors(s, i, i + 1))}><ArrowUp className="size-3.5" /></IconBtn>
                    <IconBtn label="Move down a floor" disabled={i === 0 || (i === 1 && slots[0]?.kind === "same")} onClick={() => setSlots((s) => swapFloors(s, i, i - 1))}><ArrowDown className="size-3.5" /></IconBtn>
                    <IconBtn label="Remove" onClick={() => setSlots((s) => s.map((x, k) => (k === i ? null : x)).map((x, k, a) => (x?.kind === "same" && !a[k - 1] ? null : x)))}><X className="size-3.5" /></IconBtn>
                  </span>
                )}
              </div>
              <div className={cn("grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!expanded}>
                <div className="overflow-hidden">{expanded && f && <div className="px-3 pb-3"><Preview f={f} /></div>}</div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">Drag a row onto another floor to swap them, or use the arrows. “Same as below” repeats a typical floor.</p>
    </div>
  );
}

const IconBtn = ({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30">{children}</button>
);

function Preview({ f }: { f: FloorFile }) {
  // eslint-disable-next-line @next/next/no-img-element -- a local data URL the client just dropped
  if (f.kind === "image") return <img src={f.src} alt={f.name} className="max-h-48 w-full rounded-lg bg-white object-contain" />;
  if (f.kind !== "cad") return null;
  const b = f.view ?? f.cad.bounds;
  const d: string[] = [];
  for (let k = 0; k < f.cad.segs.length && d.length < 6000; k += 5) {
    const [x1, y1, x2, y2] = f.cad.segs.slice(k, k + 4);
    if (Math.min(x1, x2) < b.minX - 1 || Math.max(x1, x2) > b.maxX + 1) continue;
    d.push(`M${x1} ${y1}L${x2} ${y2}`);
  }
  const w = b.maxX - b.minX, h = b.maxY - b.minY;
  return (
    <svg viewBox={`${b.minX} ${b.minY} ${w} ${h}`} className="max-h-48 w-full rounded-lg bg-white" preserveAspectRatio="xMidYMid meet" aria-label={`Preview of ${fileLabel(f)}`}>
      <path d={d.join("")} stroke="#1b1b22" strokeWidth={Math.max(w, h) / 600} fill="none" />
    </svg>
  );
}

export function Scale({ slots, mmPerPx, setMmPerPx }: { slots: Slot[]; mmPerPx: number | null; setMmPerPx: (v: number | null) => void }) {
  const idx = slots.findIndex((s) => s?.kind === "image");
  const f = slots[idx] as Extract<FloorFile, { kind: "image" }>;
  const [pts, setPts] = React.useState<{ x: number; y: number }[]>([]);
  const [text, setText] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const others = slots.filter((s): s is Extract<FloorFile, { kind: "image" }> => s?.kind === "image" && s !== f);
  const differs = others.some((o) => Math.abs(o.pxW - f.pxW) > f.pxW * 0.02);
  const click = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = { x: ((e.clientX - r.left) / r.width) * f.pxW, y: ((e.clientY - r.top) / r.height) * f.pxH };
    setPts((q) => (q.length >= 2 ? [p] : [...q, p])); setErr(null);
  };
  const apply = () => {
    if (pts.length < 2) { setErr("Click both ends of the length first."); return; }
    const mm = parseLength(text);
    if (mm == null) { setErr("Add a unit, like 30 ft, 9.14 m or 9144 mm."); return; }
    const px = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (px < 5) { setErr("The two points are too close. Click two points further apart."); return; }
    setMmPerPx(mm / px); setErr(null);
  };
  if (!f) return null;
  return (
    <div className="space-y-3" data-testid="fp-scale">
      <p className="text-xs text-muted-foreground">Measuring on the {levelName(idx).toLowerCase()} plan, {f.name}.</p>
      <div className="relative cursor-crosshair overflow-hidden rounded-lg bg-white" onClick={click} style={{ aspectRatio: `${f.pxW} / ${f.pxH}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL the client just dropped */}
        <img src={f.src} alt={f.name} className="absolute inset-0 size-full object-contain" draggable={false} />
        <svg viewBox={`0 0 ${f.pxW} ${f.pxH}`} className="pointer-events-none absolute inset-0 size-full">
          {pts.length === 2 && <line x1={pts[0].x} y1={pts[0].y} x2={pts[1].x} y2={pts[1].y} stroke="#ec4899" strokeWidth={f.pxW / 250} />}
          {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={f.pxW / 120} fill="#ec4899" />)}
        </svg>
      </div>
      <div className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply()} placeholder={`e.g. 30'-0" or 9.14 m`} className="h-9 font-mono" data-testid="fp-scale-input" />
        <Button onClick={apply} data-testid="fp-scale-set"><Ruler className="size-4" />Set scale</Button>
      </div>
      {err && <p className="text-xs text-destructive">{err}</p>}
      {mmPerPx && <p className="text-xs text-emerald-300" data-testid="fp-scale-done">Scale set: this plan is {formatFtIn(f.pxW * mmPerPx)} wide. {others.length ? "The other image plans use the same scale." : ""}</p>}
      {differs && <p className="text-xs text-amber-200">Some image plans are a different size from this one, so their scale may be off. You can set the scale again on that floor in the studio.</p>}
    </div>
  );
}

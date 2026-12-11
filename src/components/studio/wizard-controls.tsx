"use client";
// Shared input primitives for the New design question flow, adapted from 21st.dev references rather than
// hand-rolled from scratch:
//  - OptionCard / OptionGrid: structure and selected/unselected states from "Choicebox"
//    (https://21st.dev/@halaska-studio/components/choicebox), rebuilt with this project's own
//    Tailwind tokens instead of its inline theme-kit styles.
//  - Pills: the toggle-chip interaction (tap to select, animated check) from "Chip Group"
//    (https://21st.dev/@kuratlielia/components/chip-group), simplified to this app's own CSS
//    (the original ships its own motion-token/CSS-module system this codebase doesn't have).
import * as React from "react";
import { motion } from "motion/react";
import { Check, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseLength, formatFtIn } from "@/lib/units";

export function OptionCard({
  title, description, meta, selected, onClick, icon, testId,
}: { title: string; description?: string; meta?: string; selected: boolean; onClick: () => void; icon?: React.ReactNode; testId?: string }) {
  return (
    <button type="button" data-testid={testId} onClick={onClick} aria-pressed={selected}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors",
        selected ? "border-primary bg-primary/10" : "border-border bg-card/60 hover:bg-secondary",
      )}>
      {icon && <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg", selected ? "bg-primary/20 text-primary" : "bg-secondary text-muted-foreground")}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {description && <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>}
      </span>
      {meta && <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{meta}</span>}
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-border text-transparent")}>
        <Check className="size-3" strokeWidth={3} />
      </span>
    </button>
  );
}

export function OptionGrid<T extends string | number>({
  options, value, onChange, columns = 2, multiple,
}: { options: { value: T; label: string; sub?: string; swatch?: string[] }[]; value: T | T[]; onChange: (v: T) => void; columns?: 1 | 2 | 3; multiple?: boolean }) {
  const isOn = (v: T) => (multiple ? (value as T[]).includes(v) : value === v);
  return (
    <div className={cn("grid gap-2", columns === 1 ? "grid-cols-1" : columns === 3 ? "grid-cols-2 @md:grid-cols-3" : "grid-cols-2")}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" onClick={() => onChange(o.value)} aria-pressed={isOn(o.value)}
          className={cn("rounded-xl border p-3 text-left transition-colors", isOn(o.value) ? "border-primary bg-primary/10" : "border-border bg-card/60 hover:bg-secondary")}>
          {o.swatch && <span className="mb-2 flex h-5 overflow-hidden rounded">{o.swatch.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>}
          <span className="block text-sm font-medium">{o.label}</span>
          {o.sub && <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pills({ options, value, onChange, multiple = true, testId }: { options: string[]; value: string[]; onChange: (v: string[]) => void; multiple?: boolean; testId?: string }) {
  const toggle = (o: string) => {
    if (multiple) onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o]);
    else onChange(value.includes(o) ? [] : [o]);
  };
  return (
    <div data-testid={testId} className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" onClick={() => toggle(o)} aria-pressed={on}
            className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors", on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
            <motion.span initial={false} animate={{ width: on ? 12 : 0, opacity: on ? 1 : 0 }} transition={{ duration: 0.15 }} className="overflow-hidden">
              <Check className="size-3" strokeWidth={3} />
            </motion.span>
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function Counter({ label, hint, value, onChange, min = 0, max = 12, testId }: { label: string; hint?: string; value: number; onChange: (v: number) => void; min?: number; max?: number; testId?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-2.5">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-3">
        <button type="button" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)} className="grid size-7 place-items-center rounded-full border border-border text-foreground disabled:opacity-30"><Minus className="size-3.5" /></button>
        <span className="w-5 text-center text-sm font-semibold tabular-nums" data-testid={testId}>{value}</span>
        <button type="button" aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} className="grid size-7 place-items-center rounded-full border border-border text-foreground disabled:opacity-30"><Plus className="size-3.5" /></button>
      </span>
    </div>
  );
}

export function LengthField({ label, mm, onMm, testId }: { label: string; mm: number; onMm: (mm: number) => void; testId?: string }) {
  const [v, setV] = React.useState(formatFtIn(mm));
  const [err, setErr] = React.useState(false);
  React.useEffect(() => setV(formatFtIn(mm)), [mm]);
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      <input data-testid={testId} value={v} onChange={(e) => setV(e.target.value)}
        onBlur={() => { const p = parseLength(v); if (p == null || p < 3000 || p > 100000) { setErr(true); } else { setErr(false); onMm(Math.round(p)); } }}
        className={cn("h-11 w-full rounded-lg border bg-background px-3 font-mono text-sm", err ? "border-destructive" : "border-input")} />
    </label>
  );
}

/** One choice from a row of chips. The row stays on one line and scrolls sideways. */
export function Chips<T extends string | number>({ options, value, onChange, testId }: { options: { v: T; label: string }[]; value: T; onChange: (v: T) => void; testId?: string }) {
  return (
    <div data-testid={testId} role="radiogroup" className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {options.map((o) => (
        <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={cn("shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors", value === o.v ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Check2({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1.5 text-left text-sm">
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border", checked ? "border-primary bg-primary text-primary-foreground" : "border-border text-transparent")}><Check className="size-3" strokeWidth={3} /></span>
      {label}
    </button>
  );
}

/** A labelled on/off switch row. Layout from 21st.dev "Switch With Description"
 *  (https://21st.dev/@sean0205/components/switch-with-description), in this app's tokens. */
export function Switch({ label, hint, checked, onChange, testId }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} data-testid={testId}
      className="flex w-full items-center gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-2.5 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
      </span>
      <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-primary" : "bg-secondary")}>
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left]", checked ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

/** A picture card that can be ticked. Structure from 21st.dev "Checkbox Card"
 *  (https://21st.dev/@mahmoudilyan/components/checkbox-card-item), with a picture on top. */
export function PictureCard({ picture, title, sub, selected, onClick, testId, children }: { picture: React.ReactNode; title: string; sub?: string; selected: boolean; onClick: () => void; testId?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("relative overflow-hidden rounded-xl border transition-colors", selected ? "border-primary ring-1 ring-primary/40" : "border-border hover:border-muted-foreground/50")}>
      <button type="button" onClick={onClick} aria-pressed={selected} data-testid={testId} className="block w-full text-left">
        <span className="block aspect-[16/10] overflow-hidden bg-secondary">{picture}</span>
        <span className="block px-2.5 py-2">
          <span className="block truncate text-[13px] font-medium">{title}</span>
          {sub && <span className="block truncate text-[11px] text-muted-foreground">{sub}</span>}
        </span>
      </button>
      <span aria-hidden className={cn("pointer-events-none absolute right-2 top-2 grid size-5 place-items-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-white/60 bg-black/30 text-transparent")}>
        <Check className="size-3" strokeWidth={3} />
      </span>
      {children}
    </div>
  );
}

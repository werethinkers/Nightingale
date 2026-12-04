"use client";
// Create a plan three ways: (1) a form that asks how the family will use the home, (2) say or type
// a brief ("3BHK on 30×40, east facing, parents stay with us"), (3) a 5-step single-room flow.
// Everything is checked: rooms tile the plot exactly, NBC minimums, a door into every room.
import * as React from "react";
import { Check, Home, Mic, Sofa, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_BRIEF, generateHome, briefFromText, type HomeBrief, type GenReport } from "@/lib/generator";
import { STYLES, applyStyle, type StyleId } from "@/lib/styles";
import { RATE_CARDS } from "@/lib/library";
import { migrate, placeFurniture, addOpening, uid, type Plan, type RoomKind, type Side, type FurnitureKind } from "@/lib/plan";
import { parseLength, formatFtIn, MM_PER_FT } from "@/lib/units";
import { ColourDetect } from "@/components/studio/material-picker";
import { cn } from "@/lib/utils";

type Tab = "form" | "voice" | "room";

const Row = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 py-1.5 text-sm">
    <span>{label}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</span>
    <span>{children}</span>
  </label>
);
function Seg<T extends string | number>({ value, options, onChange, testId }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <span className="flex flex-wrap gap-1" data-testid={testId}>
      {options.map((o) => (
        <button type="button" key={String(o.v)} onClick={() => onChange(o.v)} className={cn("rounded-md border px-2.5 py-1 text-xs", value === o.v ? "border-pink-500 bg-pink-500/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{o.label}</button>
      ))}
    </span>
  );
}
const yn = [{ v: "yes", label: "Yes" }, { v: "no", label: "No" }] as const;
const sel = "h-8 w-full rounded-md border border-input bg-background px-2 text-xs";

function Report({ report }: { report: GenReport }) {
  return (
    <div className="space-y-2 text-xs" data-testid="gen-report">
      {report.errors.map((e) => <p key={e} className="rounded-md bg-red-500/10 p-2 text-red-300">{e}</p>)}
      {report.warnings.map((e) => <p key={e} className="rounded-md bg-amber-500/10 p-2 text-amber-200">{e}</p>)}
      <ul className="grid gap-1 sm:grid-cols-2">{report.checks.map((c) => <li key={c.label} className="flex gap-1.5">{c.ok ? <Check className="size-3.5 text-emerald-400" /> : <X className="size-3.5 text-red-400" />}<span><b>{c.label}</b> <span className="text-muted-foreground">{c.detail}</span></span></li>)}</ul>
      {!!report.vastu.length && <p className="text-muted-foreground">Vastu: {report.vastu.map((v) => `${v.ok ? "✓" : "✗"} ${v.label}`).join(" · ")}</p>}
    </div>
  );
}

export function NewProjectDialog({ open, onClose, onLevels, onPlan }: { open: boolean; onClose: () => void; onLevels: (levels: Plan[], report: GenReport) => void; onPlan: (p: Plan) => void }) {
  const [tab, setTab] = React.useState<Tab>("form");
  return (
    <Dialog open={open} onClose={onClose} title="New design" description="Answer a few questions, describe it in your own words, or start with one room." className="max-w-3xl">
      <div className="mb-4 flex gap-1 rounded-lg border border-border p-1" role="tablist">
        {([["form", Home, "Whole home (form)"], ["voice", Mic, "Describe it"], ["room", Sofa, "One room"]] as const).map(([t, Icon, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`new-${t}`} className={cn("flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm", tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}><Icon className="size-4" />{l}</button>
        ))}
      </div>
      {tab === "form" && <HomeForm onDone={(l, r) => { onLevels(l, r); onClose(); }} />}
      {tab === "voice" && <VoiceBrief onDone={(l, r) => { onLevels(l, r); onClose(); }} />}
      {tab === "room" && <RoomWizard onDone={(p) => { onPlan(p); onClose(); }} />}
    </Dialog>
  );
}

function LenInput({ mm, onMm, testId }: { mm: number; onMm: (mm: number) => void; testId?: string }) {
  const [v, setV] = React.useState(`${Math.round(mm / MM_PER_FT)} ft`);
  const [err, setErr] = React.useState(false);
  return <Input data-testid={testId} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { const p = parseLength(v); if (p == null || p < 3000 || p > 100000) setErr(true); else { setErr(false); onMm(Math.round(p)); } }} className={cn("h-8 font-mono text-xs", err && "border-destructive")} title="30 ft, 9.14 m or 9144 mm" />;
}

function HomeForm({ onDone }: { onDone: (levels: Plan[], r: GenReport) => void }) {
  const [b, setB] = React.useState<HomeBrief>(DEFAULT_BRIEF);
  const [report, setReport] = React.useState<GenReport | null>(null);
  const set = <K extends keyof HomeBrief>(k: K, v: HomeBrief[K]) => setB((x) => ({ ...x, [k]: v }));
  const go = () => {
    const g = generateHome(b);
    setReport(g.report);
    if (g.plans.length) onDone(g.plans, g.report);
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-x-6 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Plot</p>
          <Row label="Frontage (road side)"><LenInput testId="plot-w" mm={b.plotW} onMm={(v) => set("plotW", v)} /></Row>
          <Row label="Depth"><LenInput testId="plot-d" mm={b.plotD} onMm={(v) => set("plotD", v)} /></Row>
          <Row label="Road faces"><Seg value={b.facing} onChange={(v) => set("facing", v as Side)} options={[{ v: "n", label: "N" }, { v: "e", label: "E" }, { v: "s", label: "S" }, { v: "w", label: "W" }]} /></Row>
          <Row label="Floors"><Seg testId="floors" value={b.floors} onChange={(v) => set("floors", v as 1 | 2)} options={[{ v: 1, label: "Ground only" }, { v: 2, label: "G + 1" }]} /></Row>
          <Row label="Side setback" hint="each side, 0 for party walls"><select className={sel} value={b.sideSetback} onChange={(e) => set("sideSetback", +e.target.value)}>{[0, 600, 900, 1200, 1500].map((v) => <option key={v} value={v}>{v ? formatFtIn(v) : "None"}</option>)}</select></Row>
          <Row label="Rear setback"><select className={sel} value={b.rearSetback} onChange={(e) => set("rearSetback", +e.target.value)}>{[0, 600, 900, 1200, 1500, 2000].map((v) => <option key={v} value={v}>{v ? formatFtIn(v) : "None"}</option>)}</select></Row>
          <Row label="City" hint="sets the rate card"><select className={sel} value={b.city} onChange={(e) => set("city", e.target.value)}>{RATE_CARDS.map((c) => <option key={c.city}>{c.city}</option>)}</select></Row>
          <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Who lives here</p>
          <Row label="Adults / kids / elders"><span className="flex gap-1">{(["adults", "kids", "elderly"] as const).map((k) => <select key={k} aria-label={k} className={sel} value={b[k]} onChange={(e) => set(k, +e.target.value)}>{[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select>)}</span></Row>
          {b.elderly > 0 && <Row label="Elders on ground floor" hint="bedroom + attached bath, no stairs"><Seg value={b.elderlyGround ? "yes" : "no"} onChange={(v) => set("elderlyGround", v === "yes")} options={[...yn]} /></Row>}
          <Row label="Work from home" hint="adds a study"><Seg value={b.study ? "yes" : "no"} onChange={(v) => set("study", v === "yes")} options={[...yn]} /></Row>
        </div>
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Rooms</p>
          <Row label="Bedrooms"><Seg testId="bedrooms" value={b.bedrooms} onChange={(v) => set("bedrooms", v)} options={[1, 2, 3, 4, 5].map((n) => ({ v: n, label: String(n) }))} /></Row>
          <Row label="Bathrooms"><Seg value={b.bathrooms} onChange={(v) => set("bathrooms", v)} options={[1, 2, 3, 4].map((n) => ({ v: n, label: String(n) }))} /></Row>
          <Row label="Master with attached bath"><Seg value={b.attachedMaster ? "yes" : "no"} onChange={(v) => set("attachedMaster", v === "yes")} options={[...yn]} /></Row>
          <Row label="Kitchen"><Seg value={b.kitchen} onChange={(v) => set("kitchen", v)} options={[{ v: "closed", label: "Closed" }, { v: "open", label: "Open to dining" }]} /></Row>
          <Row label="Dining"><Seg value={b.dining ? "yes" : "no"} onChange={(v) => set("dining", v === "yes")} options={[...yn]} /></Row>
          <Row label="Puja room"><Seg value={b.puja ? "yes" : "no"} onChange={(v) => set("puja", v === "yes")} options={[...yn]} /></Row>
          <Row label="Utility / wash"><Seg value={b.utility ? "yes" : "no"} onChange={(v) => set("utility", v === "yes")} options={[...yn]} /></Row>
          <Row label="Store"><Seg value={b.store ? "yes" : "no"} onChange={(v) => set("store", v === "yes")} options={[...yn]} /></Row>
          <Row label="Parking"><Seg value={b.parking} onChange={(v) => set("parking", v)} options={[{ v: "none", label: "None" }, { v: "bike", label: "Bike" }, { v: "car", label: "1 car" }, { v: "two-cars", label: "2 cars" }]} /></Row>
          <Row label="Sit-out / garden"><span className="flex gap-1"><Seg value={b.sitout ? "yes" : "no"} onChange={(v) => set("sitout", v === "yes")} options={[{ v: "yes", label: "Sit-out" }, { v: "no", label: "No" }]} /><Seg value={b.garden ? "yes" : "no"} onChange={(v) => set("garden", v === "yes")} options={[{ v: "yes", label: "Garden" }, { v: "no", label: "No" }]} /></span></Row>
          <Row label="Follow Vastu"><Seg value={b.vastu ? "yes" : "no"} onChange={(v) => set("vastu", v === "yes")} options={[...yn]} /></Row>
          <Row label="Style"><select className={sel} value={b.style} onChange={(e) => set("style", e.target.value as StyleId)}>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Row>
        </div>
      </div>
      {report && !report.ok && <Report report={report} />}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">{formatFtIn(b.plotW)} × {formatFtIn(b.plotD)} plot · {b.bedrooms}BHK · {b.floors === 2 ? "G+1" : "ground floor"}</p>
        <Button onClick={go} data-testid="generate">Generate floor plan + 3D</Button>
      </div>
    </div>
  );
}

function VoiceBrief({ onDone }: { onDone: (levels: Plan[], r: GenReport) => void }) {
  const [text, setText] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [base, setBase] = React.useState<HomeBrief>(DEFAULT_BRIEF);
  const [report, setReport] = React.useState<GenReport | null>(null);
  const parsed = React.useMemo(() => (text.trim() ? briefFromText(text, base) : null), [text, base]);
  const listen = () => {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR(); r.lang = "en-IN"; r.interimResults = false;
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    r.onresult = (e: any) => setText((t) => (t ? t + ", " : "") + e.results[0][0].transcript);
    r.onend = () => setListening(false); r.start(); setListening(true);
  };
  const go = () => {
    if (!parsed) return;
    setBase(parsed.brief);
    const g = generateHome(parsed.brief); setReport(g.report);
    if (g.plans.length) onDone(g.plans, g.report);
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button onClick={listen} className={cn("grid size-11 shrink-0 place-items-center rounded-full bg-pink-500 text-white", listening && "animate-pulse")} aria-label="Speak the brief"><Mic className="size-5" /></button>
        <textarea data-testid="brief-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} className="flex-1 rounded-lg border border-input bg-background p-3 text-sm"
          placeholder="e.g. 3BHK on a 30 by 50 feet plot, north facing, G+1, my parents live with us, I work from home, car parking, Vastu please" />
      </div>
      {parsed && (
        <div className="rounded-lg border border-border p-3 text-xs" data-testid="brief-understood">
          <p className="mb-1 font-medium">Understood</p>
          <div className="flex flex-wrap gap-1">{parsed.understood.map((u) => <span key={u} className="rounded-md border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 text-pink-200">{u}</span>)}</div>
          {!!parsed.missing.length && <p className="mt-2 text-amber-200">Not said, so I&apos;ll use defaults: {parsed.missing.join(", ")}. Add them above if they matter.</p>}
        </div>
      )}
      {report && !report.ok && <Report report={report} />}
      <div className="flex justify-end"><Button onClick={go} disabled={!parsed} data-testid="generate-voice">Generate floor plan + 3D</Button></div>
    </div>
  );
}

// ------------------------------------------------------------------ 5-step room onboarding
const ROOM_TYPES: { kind: RoomKind; name: string; furniture: FurnitureKind[]; size: [number, number] }[] = [
  { kind: "living", name: "Living room", furniture: ["sofa", "coffee-table", "tv-unit", "rug", "armchair", "plant"], size: [4200, 4800] },
  { kind: "bedroom", name: "Bedroom", furniture: ["bed", "bedside-table", "bedside-table", "wardrobe", "rug"], size: [3600, 4200] },
  { kind: "dining", name: "Dining room", furniture: ["dining-table", "rug", "plant"], size: [3300, 3600] },
  { kind: "kitchen", name: "Kitchen", furniture: ["kitchen-counter"], size: [2700, 3300] },
  { kind: "study", name: "Study", furniture: ["desk", "bookshelf", "lounge-chair"], size: [3000, 3000] },
  { kind: "bedroom", name: "Kids room", furniture: ["single-bed", "desk", "wardrobe", "rug"], size: [3300, 3600] },
];

export function buildRoomPlan(t: (typeof ROOM_TYPES)[number], w: number, h: number, style: StyleId): Plan {
  let p = migrate({ version: 2, name: t.name, width: w, height: h, wallHeight: 2850, rooms: [], openings: [], furniture: [], lights: [], palette: {}, city: "Bengaluru", revision: "A" });
  const room = { id: uid("r"), name: t.name, kind: t.kind, x: 0, y: 0, w, h, wallColor: "warm-white", floor: "vitrified-tile" };
  p.rooms.push(room); p.footprint = { x: 0, y: 0, w, h };
  const door = addOpening(p, room.id, "door", "s"); if (door) p.openings.push(door);
  const win = addOpening(p, room.id, "window", w >= h ? "n" : "e"); if (win) p.openings.push(win);
  for (const k of t.furniture) { const f = placeFurniture(p, k, room); if (f) p.furniture.push(f); }
  p.lights.push({ id: uid("l"), roomId: room.id, x: w / 2, y: h / 2, kind: "ceiling", lumens: 2400, beam: 120, cct: 3000, mountH: 2700 });
  p = applyStyle(p, style);
  return p;
}

function RoomWizard({ onDone }: { onDone: (p: Plan) => void }) {
  const [step, setStep] = React.useState(0);
  const [type, setType] = React.useState(0);
  const [w, setW] = React.useState(ROOM_TYPES[0].size[0]);
  const [h, setH] = React.useState(ROOM_TYPES[0].size[1]);
  const [style, setStyle] = React.useState<StyleId>("warm-earthy");
  const [palette, setPalette] = React.useState<{ wall: string; accent: string; floor: string; fabric: string } | null>(null);
  // resume an unfinished wizard (no login needed before saving)
  React.useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem("nightingale:onboarding") ?? "null"); if (s) { setStep(s.step); setType(s.type); setW(s.w); setH(s.h); setStyle(s.style); setPalette(s.palette); } } catch { /* ignore */ }
  }, []);
  React.useEffect(() => { localStorage.setItem("nightingale:onboarding", JSON.stringify({ step, type, w, h, style, palette })); }, [step, type, w, h, style, palette]);
  const plan = React.useMemo(() => {
    const p = buildRoomPlan(ROOM_TYPES[type], w, h, style);
    if (palette) {
      p.palette["primary-wall"] = { ...p.palette["primary-wall"], materialId: palette.wall };
      p.palette["accent-wall"] = { ...p.palette["accent-wall"], materialId: palette.accent };
      p.palette.floor = { ...p.palette.floor, materialId: palette.floor };
      p.palette.fabric = { ...p.palette.fabric, materialId: palette.fabric };
    }
    return p;
  }, [type, w, h, style, palette]);
  const steps = ["Room type", "Dimensions", "Colours from a photo", "Style", "Preview"];
  return (
    <div className="space-y-4" data-testid="room-wizard">
      <ol className="flex gap-1">{steps.map((s, i) => <li key={s} className={cn("flex-1 rounded-full py-1 text-center text-[11px]", i === step ? "bg-pink-500 text-white" : i < step ? "bg-pink-500/20 text-pink-200" : "bg-secondary text-muted-foreground")}>{i + 1}. {s}</li>)}</ol>
      {step === 0 && <div className="grid grid-cols-3 gap-2">{ROOM_TYPES.map((t, i) => <button key={t.name} onClick={() => { setType(i); setW(t.size[0]); setH(t.size[1]); setStep(1); }} className={cn("rounded-xl border p-4 text-left text-sm", type === i ? "border-pink-500 bg-pink-500/10" : "border-border hover:bg-secondary")}>{t.name}<span className="block text-xs text-muted-foreground">{t.furniture.length} pieces placed for you</span></button>)}</div>}
      {step === 1 && (
        <div className="grid max-w-md gap-3">
          <Row label="Width"><RoomLen mm={w} onMm={setW} testId="room-w" /></Row>
          <Row label="Length"><RoomLen mm={h} onMm={setH} testId="room-h" /></Row>
          <p className="text-xs text-muted-foreground">Type 12 ft 6 in, 3.8 m or 3810 mm. A number without a unit is not accepted, so nothing is guessed.</p>
        </div>
      )}
      {step === 2 && <ColourDetect onApply={(s) => { setPalette({ wall: s.wall.id, accent: s.accent.id, floor: s.floor.id, fabric: s.fabric.id }); setStep(3); }} />}
      {step === 3 && <div className="grid grid-cols-3 gap-2">{STYLES.map((s) => <button key={s.id} onClick={() => { setStyle(s.id); setPalette(null); setStep(4); }} className={cn("rounded-xl border p-3 text-left text-xs", style === s.id ? "border-pink-500 bg-pink-500/10" : "border-border hover:bg-secondary")}><span className="mb-2 flex h-6 overflow-hidden rounded">{s.swatch.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span><b className="text-sm">{s.name}</b><span className="block text-muted-foreground">{s.blurb}</span></button>)}</div>}
      {step === 4 && <div className="rounded-lg border border-border p-3 text-sm"><p><b>{plan.name}</b> · {formatFtIn(w)} × {formatFtIn(h)} · {plan.furniture.length} pieces · {STYLES.find((s) => s.id === style)?.name}{palette ? " + your photo palette" : ""}</p><p className="mt-1 text-xs text-muted-foreground">Opens in the studio in 3D. Nothing is saved to the cloud until you choose to save.</p></div>}
      <div className="flex justify-between border-t border-border pt-3">
        <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
        {step < 4 ? <Button variant="outline" onClick={() => setStep((s) => s + 1)}>{step === 2 ? "Skip" : "Next"}</Button>
          : <Button data-testid="wizard-finish" onClick={() => { localStorage.removeItem("nightingale:onboarding"); onDone(plan); }}>Open in studio</Button>}
      </div>
    </div>
  );
}
function RoomLen({ mm, onMm, testId }: { mm: number; onMm: (v: number) => void; testId: string }) {
  const [v, setV] = React.useState(formatFtIn(mm));
  const [err, setErr] = React.useState(false);
  return <Input data-testid={testId} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { const p = parseLength(v); if (p == null || p < 1800 || p > 15000) setErr(true); else { setErr(false); onMm(Math.round(p)); } }} className={cn("h-8 font-mono text-xs", err && "border-destructive")} />;
}

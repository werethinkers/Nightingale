"use client";
// Start a design five ways (the fifth: floor plans the client already has, arranged floor by
// floor and stacked into a model, floor-plans-flow.tsx): (1) guided setup, one question at a time, ending in a written
// requirements brief (home-wizard.tsx), (2) say or type a brief, which fills those answers in for
// the client to check, (3) a site plan or drawing (the import dialog), (4) a 5-step single room.
// Everything generated is checked: rooms tile the plot exactly, NBC minimums, a door into every room.
import * as React from "react";
import { FileImage, Layers, ListChecks, Mic, Sofa } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readHomeRequest, reviewText } from "@/lib/brief-review";
import { runTask } from "@/lib/design-ai/client";
import { supabase } from "@/lib/supabase";
import type { BriefReview } from "@/lib/design-ai/contract";
import { type GenReport } from "@/lib/generator";
import { GuidedFlow, STEPS } from "@/components/studio/home-wizard";
import { FloorPlansFlow } from "@/components/studio/floor-plans-flow";
import type { FloorResult } from "@/lib/floorplans";
import { OptionCard } from "@/components/studio/wizard-controls";
import { DEFAULT_REQUIREMENTS, type Requirements } from "@/lib/requirements";
import { STYLES, applyStyle, type StyleId } from "@/lib/styles";
import { migrate, placeFurniture, addOpening, uid, type Plan, type RoomKind, type FurnitureKind } from "@/lib/plan";
import { parseLength, formatFtIn } from "@/lib/units";
import { ColourDetect } from "@/components/studio/material-picker";
import { cn } from "@/lib/utils";

type Mode = "start" | "guided" | "talk" | "room" | "plans";

const Row = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 py-1.5 text-sm">
    <span>{label}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</span>
    <span>{children}</span>
  </label>
);
export function NewProjectDialog({ open, onClose, onLevels, onPlan, onFloorPlans, onImport, startWith }: {
  open: boolean; onClose: () => void;
  /** Open straight on one way of starting (the import dialog sends multi-floor plans here). */
  startWith?: "plans";
  onLevels: (levels: Plan[], report: GenReport, requirements?: { text: string; fileName: string; type?: string }) => void;
  onPlan: (p: Plan) => void;
  /** The client's own floor plans, one per floor, stacked into a model. */
  onFloorPlans?: (levels: Plan[], results: FloorResult[], scaled: boolean) => void;
  /** Open the import dialog to start from a site plan, PDF or photo. */
  onImport?: () => void;
}) {
  const [mode, setMode] = React.useState<Mode>("start");
  const [req, setReq] = React.useState<Requirements>(DEFAULT_REQUIREMENTS);
  const [startAt, setStartAt] = React.useState(0);
  const close = () => { onClose(); setMode("start"); };
  React.useEffect(() => { if (open && startWith) setMode(startWith); }, [open, startWith]);
  const title = mode === "talk" ? "Talk to your architect" : mode === "room" ? "Start with one room" : mode === "plans" ? "Your floor plans" : "New design";
  return (
    <Dialog className={mode==="guided"?"ng-guided md:max-w-5xl":undefined} open={open} onClose={close} title={mode==="guided"?"Nightingale · Design your home":title} description={mode === "start" ? "How would you like to begin?" : undefined} sheet>
      {mode === "start" && (
        <div className="grid content-start gap-2 @xl:grid-cols-2 @xl:gap-3" data-testid="new-start">
          <OptionCard testId="new-guided" icon={<ListChecks className="size-4.5" />} title="Guided setup" description="Tap through visual choices, then review your requirements and floor plan" selected={false} onClick={() => { setStartAt(0); setMode("guided"); }} />
          <OptionCard testId="new-voice" icon={<Mic className="size-4.5" />} title="Talk to my architect" description="Say or type what you need. I fill in the answers for you to check." selected={false} onClick={() => setMode("talk")} />
          {onFloorPlans && <OptionCard testId="new-plans" icon={<Layers className="size-4.5" />} title="I already have floor plans" description="One plan per floor, or one DWG with every floor. Arrange them floor by floor and we build the model" selected={false} onClick={() => setMode("plans")} />}
          {onImport && <OptionCard testId="new-drawing" icon={<FileImage className="size-4.5" />} title="Use a site plan or drawing" description="Upload a plan, PDF or photo and trace it" selected={false} onClick={() => { close(); onImport(); }} />}
          <OptionCard testId="new-room" icon={<Sofa className="size-4.5" />} title="Start with one room" description="Pick a room, its size and a style" selected={false} onClick={() => setMode("room")} />
        </div>
      )}
      {mode === "guided" && <GuidedFlow key={startAt} req={req} setReq={setReq} startAt={startAt} onExit={() => setMode("start")} onDone={(l, r, text) => { onLevels(l, r, text); close(); }} />}
      {mode === "talk" && <VoiceBrief onBack={() => setMode("start")} onUnderstood={(b) => { setReq(b); setStartAt(STEPS.findIndex((s) => s.id === (!b.touched.includes("plotW") || !b.touched.includes("facing") ? "creating" : !b.touched.includes("bedrooms") || !b.touched.includes("floors") ? "floors" : "review"))); setMode("guided"); }} />}
      {mode === "plans" && onFloorPlans && <FloorPlansFlow onExit={() => setMode("start")} onDone={(l, r, scaled) => { onFloorPlans(l, r, scaled); close(); }} />}
      {mode === "room" && <RoomWizard onExit={() => setMode("start")} onDone={(p) => { onPlan(p); close(); }} />}
    </Dialog>
  );
}

function VoiceBrief({ onBack, onUnderstood }: { onBack: () => void; onUnderstood: (b: Requirements) => void }) {
  const [text, setText] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const parsed = React.useMemo(() => (text.trim() ? readHomeRequest(text) : null), [text]);
  const [busy,setBusy]=React.useState(false);
  const [feedback,setFeedback]=React.useState<{key:string;review?:BriefReview;error?:string}>();
  const cache=React.useRef(new Map<string,BriefReview>());
  const [language,setLanguage]=React.useState("en-IN");
  const key = reviewText(text);
  const review=feedback?.key===key ? feedback.review : undefined;
  const [speechError,setSpeechError]=React.useState("");
  async function refine() {
    if(!key || busy) return;
    const cached=cache.current.get(key);
    if(cached) { setFeedback({key,review:cached}); return; }
    setBusy(true);
    try {
      if(!(await supabase().auth.getSession()).data.session) throw new Error("Sign in to use Gemini. Your local brief is ready.");
      const result=await runTask<BriefReview>("refine_brief",{message:key},{},"Brief",{economy:true});
      const advice=result.env?.result;
      if(!advice) throw new Error("Gemini review unavailable. Continue with your local brief.");
      advice.evidence=advice.evidence.filter(s=>key.includes(s));
      cache.current.set(key,advice);
      setFeedback({key, review:advice});
    } catch(e) {
      setFeedback({key,error:e instanceof Error && e.message.startsWith("Sign in") ? e.message : "Gemini is unavailable. Your local brief is ready."});
    } finally { setBusy(false); }
  }
  const listen = () => {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SR) { setSpeechError("Voice input is unavailable here. Type or paste your brief below."); return; }
    setSpeechError("");
    const r = new SR(); r.lang = language; r.interimResults = false;
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    r.onresult = (e: any) => setText((t) => (t ? t + ", " : "") + e.results[0][0].transcript);
    r.onend = () => setListening(false);
    r.onerror = () => {setListening(false);setSpeechError("Could not hear you. Check microphone access or type below.");};
    try { r.start(); setListening(true); } catch { setSpeechError("Microphone unavailable."); }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" data-testid="voice-brief">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pb-3">
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[.22em] text-emerald-300">01 &nbsp; / &nbsp; Your brief</p>
          <h3 className="font-serif text-3xl leading-tight">How should home feel?</h3>
          <p className="mt-2 text-sm text-muted-foreground">Start with the plot and road. Tell us who lives here, what a typical day looks like and what you want to avoid.</p>
        </div>
        <div className="overflow-hidden rounded-2xl border border-border bg-background focus-within:border-emerald-300">
          <textarea data-testid="brief-text" aria-label="Your home requirements" value={text} maxLength={4000} onChange={e=>setText(e.target.value)} rows={5} className="block w-full resize-y bg-transparent px-4 py-3 text-base outline-none" placeholder="Indore, 30 by 50 feet, east road, G+1. Three bedrooms including one downstairs for my parents. No lift. We host six for dinner…" />
          <div className="flex flex-wrap items-center gap-2 border-t border-border p-2">
            <button onClick={listen} disabled={listening} className="flex min-h-10 items-center gap-2 rounded-full bg-secondary px-3 text-xs" aria-label="Speak the brief"><Mic className="size-4"/>{listening?"Listening…":"Dictate"}</button>
            <select aria-label="Voice language" className="rounded bg-card p-2 text-xs" value={language} onChange={e=>setLanguage(e.target.value)}><option value="en-IN">English</option><option value="hi-IN">हिन्दी</option></select>
            <button className="ml-auto p-2 text-xs text-muted-foreground underline" onClick={()=>setText("Indore, 30 by 50 feet, east road. G+1, 3 bedrooms. Mummy Papa ground pe. No lift. Puja, utility, one car. Budget 85 lakh.")} disabled={!!text}>Try an example</button>
          </div>
        </div>
        {speechError && <p role="alert" className="text-sm text-amber-200">{speechError}</p>}
        {parsed && <>
          <section className="space-y-3" aria-live="polite">
            <p className="text-[10px] font-bold uppercase tracking-[.22em] text-emerald-300">02 &nbsp; / &nbsp; From your words</p>
            <div className="flex flex-wrap gap-2">{parsed.facts.map(v=><span key={v} className="rounded-md border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1.5 text-sm text-emerald-100">{v}</span>)}</div>
            {parsed.questions[0] && <div className="rounded-xl border border-amber-300/20 bg-amber-200/5 p-4"><b className="text-sm text-amber-100">{parsed.questions[0]}</b><p className="mt-1 text-xs text-muted-foreground">Add this above or review it in setup. Unspecified fields start with editable defaults.</p></div>}
          </section>
          <div className="rounded-xl border border-border p-4 text-sm">
            <button className="font-semibold text-emerald-300 disabled:opacity-60" data-testid="refine-brief" onClick={refine} disabled={busy||!!review}>{busy?"Reviewing…":review?"Gemini review":"Review with Gemini →"}</button>
            <p className="mt-1 text-xs text-muted-foreground">Optional · Sends the brief for one text review. Suggestions stay separate from your answers.</p>
            {feedback?.key===key && feedback.error && <p className="mt-2 text-amber-200">{feedback.error}</p>}
            {review && <div className="mt-3 space-y-2"><p>{review.summary}</p>{review.questions.map((q,i)=><p key={i} className="text-amber-100">{q}</p>)}{review.suggestions.map((s,i)=><p key={i} className="border-l-2 border-emerald-400/40 pl-3">{s}</p>)}</div>}
          </div>
        </>}
      </div>
      <div className="flex shrink-0 justify-between border-t border-border pt-3">
        <Button variant="ghost" onClick={onBack}>Back</Button>
        <Button onClick={()=>parsed && onUnderstood(parsed.answers)} disabled={!parsed} data-testid="voice-review">Check my answers</Button>
      </div>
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

function RoomWizard({ onDone, onExit }: { onDone: (p: Plan) => void; onExit: () => void }) {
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
      {step === 0 && <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4">{ROOM_TYPES.map((t, i) => <button key={t.name} onClick={() => { setType(i); setW(t.size[0]); setH(t.size[1]); setStep(1); }} className={cn("rounded-xl border p-4 text-left text-sm", type === i ? "border-pink-500 bg-pink-500/10" : "border-border hover:bg-secondary")}>{t.name}<span className="block text-xs text-muted-foreground">{t.furniture.length} pieces placed for you</span></button>)}</div>}
      {step === 1 && (
        <div className="grid max-w-md gap-3">
          <Row label="Width"><RoomLen mm={w} onMm={setW} testId="room-w" /></Row>
          <Row label="Length"><RoomLen mm={h} onMm={setH} testId="room-h" /></Row>
          <p className="text-xs text-muted-foreground">Type 12 ft 6 in, 3.8 m or 3810 mm. A number without a unit is not accepted, so nothing is guessed.</p>
        </div>
      )}
      {step === 2 && <ColourDetect onApply={(s) => { setPalette({ wall: s.wall.id, accent: s.accent.id, floor: s.floor.id, fabric: s.fabric.id }); setStep(3); }} />}
      {step === 3 && <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4">{STYLES.map((s) => <button key={s.id} onClick={() => { setStyle(s.id); setPalette(null); setStep(4); }} className={cn("rounded-xl border p-3 text-left text-xs", style === s.id ? "border-pink-500 bg-pink-500/10" : "border-border hover:bg-secondary")}><span className="mb-2 flex h-6 overflow-hidden rounded">{s.swatch.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span><b className="text-sm">{s.name}</b><span className="block text-muted-foreground">{s.blurb}</span></button>)}</div>}
      {step === 4 && <div className="rounded-lg border border-border p-3 text-sm"><p><b>{plan.name}</b> · {formatFtIn(w)} × {formatFtIn(h)} · {plan.furniture.length} pieces · {STYLES.find((s) => s.id === style)?.name}{palette ? " + your photo palette" : ""}</p><p className="mt-1 text-xs text-muted-foreground">Opens in the studio in 3D. Nothing is saved to the cloud until you choose to save.</p></div>}
      <div className="flex justify-between border-t border-border pt-3">
        <Button variant="ghost" onClick={() => (step === 0 ? onExit() : setStep((s) => s - 1))}>Back</Button>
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

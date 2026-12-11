"use client";
// New design, asked one question at a time (the flow in the client's mockups): what you're
// creating, the plot and what's around it, floors, who lives here, the spaces, the key rooms,
// style, how spaces connect, Vastu, budget, then a written requirements brief to check and
// download before the house is generated floor by floor.
//
// The step frame takes its segmented progress bar and "Step n of N" line from 21st.dev's
// "Segmented Progress Questionnaire" (https://21st.dev/@sean0205/components/questionnaire-segmented-progress)
// and the slide between screens from "Wizard Steps" (https://21st.dev/@ddoemonn/components/wizard-steps),
// both rebuilt with this project's tokens.
import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronLeft, Download, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/logo";
import { OptionCard, Pills, Counter, Chips, Check2 } from "@/components/studio/wizard-controls";
import { generateHome, floorLabel, floorSummary, maxBedrooms, maxBathrooms, MAX_FLOORS, type GenReport, type FloorCount } from "@/lib/generator";
import {
  CREATING, HOUSEHOLD, KITCHEN, VASTU, PREFS, INCLUDE, TIMELINES, HOW, SPACE_NAMES, CONNECTION_IDEAS, lakhs,
  toBrief, requirementsDoc, requirementsText, requirementsFileName, downloadText,
  type Requirements, type Creating, type Household, type KitchenType, type VastuLevel, type Neighbour, type Rear, type Connection,
} from "@/lib/requirements";
import { STYLES } from "@/lib/styles";
import { RATE_CARDS } from "@/lib/library";
import { MM_PER_FT } from "@/lib/units";
import type { Plan, Side } from "@/lib/plan";
import { cn } from "@/lib/utils";

const EASE = [0.23, 1, 0.32, 1] as const;

export const STEPS = [
  { id: "creating", label: "Project", title: "What are you creating?" },
  { id: "property", label: "Plot", title: "Tell us about your plot" },
  { id: "surroundings", label: "Surroundings", title: "What is around the plot?" },
  { id: "floors", label: "Floors", title: "How many floors?" },
  { id: "household", label: "Household", title: "Who will live here?" },
  { id: "spaces", label: "Spaces", title: "Which spaces do you need?" },
  { id: "key", label: "Key spaces", title: "Tell us about the key spaces" },
  { id: "style", label: "Style", title: "Pick a design style" },
  { id: "connections", label: "Connections", title: "How should spaces connect?" },
  { id: "vastu", label: "Vastu", title: "Vastu and what matters to you" },
  { id: "budget", label: "Budget", title: "Budget and timeline" },
  { id: "review", label: "Review", title: "Your requirements" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

const SUBTITLE: Partial<Record<StepId, string>> = {
  property: "Frontage is the side that faces the road.",
  surroundings: "This decides how much open space is left at the sides and back.",
  floors: "Up to G + 4. The stair sits at the same place on every floor.",
  household: "So the right rooms go on the right floor.",
  spaces: "The living room and kitchen are always included.",
  connections: "Tell the architect which rooms should sit together.",
  budget: "Helps us suggest materials you can afford.",
  review: "Check everything, download it, then generate the house.",
};

export function GuidedFlow({ req, setReq, startAt = 0, onExit, onDone }: {
  req: Requirements;
  setReq: React.Dispatch<React.SetStateAction<Requirements>>;
  startAt?: number;
  onExit: () => void;
  onDone: (levels: Plan[], report: GenReport, requirements: { text: string; fileName: string }) => void;
}) {
  const [step, setStep] = React.useState(startAt);
  const [dir, setDir] = React.useState<1 | -1>(1);
  const [generating, setGenerating] = React.useState(false);
  const [report, setReport] = React.useState<GenReport | null>(null);
  const reduced = useReducedMotion();
  const set = React.useCallback(<K extends keyof Requirements>(k: K, v: Requirements[K]) => setReq((r) => {
    const next = { ...r, [k]: v };
    next.bedrooms = Math.min(next.bedrooms, maxBedrooms(next.floors, next.floorUse));
    next.bathrooms = Math.min(next.bathrooms, maxBathrooms(next.floors, next.floorUse));
    if (next.floors === 1) { next.lift = false; next.stilt = false; }
    return next;
  }), [setReq]);
  const go = (to: number) => { setDir(to > step ? 1 : -1); setStep(to); };
  const goTo = (id: string) => { const i = STEPS.findIndex((s) => s.id === id); if (i >= 0) go(i); };
  const back = () => (step === 0 ? onExit() : go(step - 1));
  const cur = STEPS[step];

  const generate = () => { setReport(null); setGenerating(true); };
  const finished = React.useCallback(() => {
    const g = generateHome(toBrief(req));
    setGenerating(false);
    if (!g.plans.length || !g.report.ok) { setReport(g.report); return; }
    onDone(g.plans, g.report, { text: requirementsText(req, { levels: g.plans }), fileName: requirementsFileName(req) });
  }, [req, onDone]);

  if (generating) return <Generating floors={req.floors} onDone={finished} />;

  return (
    <div className="flex h-[min(72vh,640px)] flex-col" data-testid="guided-flow" data-step={cur.id}>
      <div className="shrink-0" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of ${STEPS.length}, ${cur.label}`}>
        <div aria-hidden className="flex gap-1">
          {STEPS.map((s, i) => <span key={s.id} className={cn("h-1 flex-1 rounded-full transition-colors", i <= step ? "bg-primary" : "bg-secondary")} />)}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button onClick={back} aria-label="Back" className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground" data-testid="wizard-back"><ChevronLeft className="size-4" /></button>
          <span className="text-[11px] tabular-nums text-muted-foreground">Step {step + 1} of {STEPS.length} · {cur.label}</span>
        </div>
        <h3 className="mt-2 text-xl font-semibold tracking-tight">{cur.title}</h3>
        {SUBTITLE[cur.id] && <p className="mt-0.5 text-sm text-muted-foreground">{SUBTITLE[cur.id]}</p>}
      </div>

      <div className="relative mt-4 min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={cur.id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * 24 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: dir * -24, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: EASE }}
            className="absolute inset-0 overflow-y-auto pb-2 pr-1">
            <StepBody id={cur.id} req={req} set={set} setReq={setReq} goTo={goTo} report={report} />
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-4">
        <Button variant="ghost" onClick={back}>Back</Button>
        {cur.id === "review"
          ? <span className="flex gap-2">
              <Button variant="outline" onClick={() => downloadText(requirementsText(req), requirementsFileName(req))} data-testid="download-requirements"><Download className="size-4" />Download</Button>
              <Button onClick={generate} data-testid="generate">Generate {req.floors > 1 ? `all ${req.floors} floors` : "the plan"}</Button>
            </span>
          : <Button onClick={() => go(step + 1)} data-testid="wizard-next">Continue</Button>}
      </div>
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground first:mt-0">{children}</p>;
const sel = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

type Setter = <K extends keyof Requirements>(k: K, v: Requirements[K]) => void;

function StepBody({ id, req: r, set, setReq, goTo, report }: { id: StepId; req: Requirements; set: Setter; setReq: React.Dispatch<React.SetStateAction<Requirements>>; goTo: (id: string) => void; report: GenReport | null }) {
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  switch (id) {
    case "creating":
      return (
        <div className="space-y-2">
          {(Object.keys(CREATING) as Creating[]).map((k) => (
            <OptionCard key={k} testId={`creating-${k}`} title={CREATING[k].label} description={CREATING[k].sub} selected={r.creating === k} onClick={() => set("creating", k)} />
          ))}
          {r.creating !== "new-house" && <p className="rounded-lg bg-secondary/60 p-3 text-xs text-muted-foreground">I&apos;ll draw a fresh layout on your plot from these answers. To keep existing walls, choose Use a drawing on the first screen and trace your current plan.</p>}
        </div>
      );

    case "property": {
      const ft = (mm: number) => Math.round(mm / MM_PER_FT);
      const area = Math.round(ft(r.plotW) * ft(r.plotD));
      return (
        <div>
          <Label>Project name (optional)</Label>
          <Input value={r.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Sharma residence" data-testid="project-name" className="h-10" />
          <Label>Plot size</Label>
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <FeetField label="Frontage" mm={r.plotW} onMm={(v) => set("plotW", v)} testId="plot-w" />
            <span className="pb-2.5 text-muted-foreground">×</span>
            <FeetField label="Depth" mm={r.plotD} onMm={(v) => set("plotD", v)} testId="plot-d" />
          </div>
          <p className="mt-2 text-sm" data-testid="plot-area"><b>{area.toLocaleString("en-IN")} sq ft</b> <span className="text-muted-foreground">· {Math.round((r.plotW * r.plotD) / 1e6)} m² · {(area / 9).toFixed(0)} sq yd</span></p>
          <Label>The road faces</Label>
          <Chips testId="facing" value={r.facing} onChange={(v) => set("facing", v as Side)} options={[{ v: "n", label: "North" }, { v: "e", label: "East" }, { v: "s", label: "South" }, { v: "w", label: "West" }]} />
          <Label>City</Label>
          <select className={sel} value={r.city} onChange={(e) => set("city", e.target.value)} aria-label="City">{RATE_CARDS.map((c) => <option key={c.city}>{c.city}</option>)}</select>
        </div>
      );
    }

    case "surroundings": {
      const opts: { v: Neighbour; label: string }[] = [{ v: "house", label: "House" }, { v: "open", label: "Open land" }, { v: "road", label: "Road" }];
      return (
        <div>
          <Label>Left side</Label><Chips testId="left" value={r.left} onChange={(v) => set("left", v)} options={opts} />
          <Label>Right side</Label><Chips testId="right" value={r.right} onChange={(v) => set("right", v)} options={opts} />
          <Label>Rear</Label><Chips testId="rear" value={r.rear} onChange={(v) => set("rear", v as Rear)} options={[...opts, { v: "garden" as Rear, label: "Garden" }] as { v: Rear; label: string }[]} />
          <p className="mt-4 rounded-lg bg-secondary/60 p-3 text-xs text-muted-foreground">
            {r.left === "house" && r.right === "house" ? "Houses on both sides, so the walls go up to the side boundaries." : "Open on a side, so I leave 2 ft clear at each side for light and air."}{" "}
            {r.rear === "garden" ? "A 5 ft strip is kept at the back." : "A 3 ft strip is kept at the back."}
          </p>
        </div>
      );
    }

    case "floors": {
      const summary = floorSummary(toBrief(r));
      return (
        <div>
          <Chips testId="floors" value={r.floors} onChange={(v) => set("floors", v as FloorCount)} options={Array.from({ length: MAX_FLOORS }, (_, i) => ({ v: i + 1, label: floorLabel(i + 1) }))} />
          {multi && <>
            <Label>How are the floors used?</Label>
            <div className="space-y-2">
              <OptionCard testId="use-one-home" title="One home" description="The family lives across all the floors" selected={r.floorUse === "one-home"} onClick={() => set("floorUse", "one-home")} />
              <OptionCard testId="use-flats" title="A flat on each floor" description="Separate homes for family or tenants" selected={r.floorUse === "flats"} onClick={() => set("floorUse", "flats")} />
            </div>
            {flats && <><Label>Ground floor</Label><Chips testId="stilt" value={r.stilt ? "stilt" : "flat"} onChange={(v) => set("stilt", v === "stilt")} options={[{ v: "flat", label: "A flat" }, { v: "stilt", label: "Stilt parking" }]} /></>}
            <Label>Lift</Label>
            <Check2 label={r.floors >= 4 ? "A lift beside the stair (worth it from G + 3)" : "A lift beside the stair"} checked={r.lift} onChange={(v) => set("lift", v)} />
          </>}
          <Label>What goes on each floor</Label>
          <div className="space-y-1.5" data-testid="floor-summary">
            {summary.map((f) => <p key={f.level} className="rounded-lg border border-border bg-background/50 px-3 py-2 text-xs"><b className="mr-1.5 font-medium">{f.level}</b><span className="text-muted-foreground">{f.text}</span></p>)}
          </div>
        </div>
      );
    }

    case "household": {
      const pick = (h: Household) => setReq((x) => ({
        ...x, household: h,
        ...(h === "individual" ? { adults: 1, children: 0, elders: 0 } : h === "couple" ? { adults: 2, children: 0, elders: 0 } : h === "joint" ? { adults: Math.max(x.adults, 4), elders: Math.max(x.elders, 2) } : { elders: 0 }),
      }));
      const needs: [keyof Requirements["needs"], string][] = [["elderly", "Elderly-friendly"], ["childSafety", "Child safety"], ["wheelchair", "Wheelchair access"], ["wfh", "Work from home"]];
      return (
        <div>
          <Chips testId="household" value={r.household} onChange={pick} options={(Object.keys(HOUSEHOLD) as Household[]).map((k) => ({ v: k, label: HOUSEHOLD[k] }))} />
          <Label>How many people</Label>
          <div className="space-y-2">
            <Counter label="Parents or elders" value={r.elders} onChange={(v) => set("elders", v)} max={6} testId="count-elders" />
            <Counter label="Adults" hint="couples, siblings" value={r.adults} onChange={(v) => set("adults", v)} min={1} max={10} testId="count-adults" />
            <Counter label="Children" value={r.children} onChange={(v) => set("children", v)} max={8} testId="count-children" />
          </div>
          <Label>Special needs</Label>
          <Pills testId="needs" options={needs.map(([, l]) => l)} value={needs.filter(([k]) => r.needs[k]).map(([, l]) => l)}
            onChange={(on) => set("needs", Object.fromEntries(needs.map(([k, l]) => [k, on.includes(l)])) as Requirements["needs"])} />
        </div>
      );
    }

    case "spaces": {
      const toggles: [keyof Requirements, string, string][] = [
        ["drawingRoom", "Drawing room", "Formal room for guests, apart from family living"],
        ["dining", "Dining", "A dining area next to the kitchen"],
        ["mandir", "Mandir", "A puja room or unit"],
        ["sitout", "Sit-out", "A covered seat at the entrance"],
        ["garden", "Garden", "Open green space on the plot"],
        ["utility", "Utility and wash", "Washing machine, drying, cleaning"],
        ["study", "Study", "A quiet room to work"],
        ["store", "Store", "Storage for bulk and seasonal things"],
      ];
      const isOn = (k: keyof Requirements) => (k === "study" ? r.study || r.needs.wfh : !!r[k]);
      return (
        <div className="space-y-2" data-testid="spaces">
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {["Living room", "Kitchen", `${r.bedrooms} bedroom${r.bedrooms > 1 ? "s" : ""}`].map((t) => <span key={t} className="shrink-0 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs">✓ {t}</span>)}
          </div>
          {toggles.map(([k, t, d]) => (
            <OptionCard key={k} testId={`space-${k}`} title={t} description={k === "study" && r.needs.wfh ? "Included because someone works from home" : d} selected={isOn(k)}
              onClick={() => setReq((x) => ({ ...x, [k]: !isOn(k), ...(k === "study" && isOn(k) ? { needs: { ...x.needs, wfh: false } } : {}) }))} />
          ))}
          <OptionCard testId="space-parking" title="Parking" description={r.parking === "none" ? "No parking on the plot" : "Choose cars or bikes under Key spaces"} selected={r.parking !== "none"} onClick={() => set("parking", r.parking === "none" ? "car" : "none")} />
          {multi && <OptionCard testId="space-lift" title="Lift" description="Beside the stair, on every floor" selected={r.lift} onClick={() => set("lift", !r.lift)} />}
        </div>
      );
    }

    case "key": return <KeySpaces r={r} set={set} />;

    case "style":
      return (
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]" data-testid="styles">
          {STYLES.map((s) => (
            <button key={s.id} type="button" onClick={() => set("style", s.id)} aria-pressed={r.style === s.id} data-testid={`style-${s.id}`}
              className={cn("w-44 shrink-0 rounded-xl border p-3 text-left transition-colors", r.style === s.id ? "border-primary bg-primary/10" : "border-border bg-card/60 hover:bg-secondary")}>
              <span className="mb-3 flex h-20 overflow-hidden rounded-lg">{s.swatch.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span>
              <b className="block text-sm">{s.name}</b>
              <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{s.blurb}</span>
            </button>
          ))}
        </div>
      );

    case "connections": return <Connections r={r} set={set} />;

    case "vastu":
      return (
        <div>
          <div className="space-y-2">
            {(Object.keys(VASTU) as VastuLevel[]).map((k) => <OptionCard key={k} testId={`vastu-${k}`} title={VASTU[k].label} description={VASTU[k].sub} selected={r.vastu === k} onClick={() => set("vastu", k)} />)}
          </div>
          <Label>Also important to you</Label>
          <Pills testId="prefs" options={PREFS} value={r.prefs} onChange={(v) => set("prefs", v)} />
        </div>
      );

    case "budget": return <Budget r={r} set={set} />;

    case "review": return <Review r={r} goTo={goTo} report={report} />;
  }
}

function FeetField({ label, mm, onMm, testId }: { label: string; mm: number; onMm: (mm: number) => void; testId: string }) {
  const [v, setV] = React.useState(String(Math.round(mm / MM_PER_FT)));
  const n = Number(v), bad = !Number.isFinite(n) || n < 15 || n > 200;
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      <span className={cn("flex h-10 items-center rounded-lg border bg-background pr-3", bad ? "border-destructive" : "border-input")}>
        <input data-testid={testId} inputMode="decimal" value={v} onChange={(e) => { setV(e.target.value); const x = Number(e.target.value); if (Number.isFinite(x) && x >= 15 && x <= 200) onMm(Math.round(x * MM_PER_FT)); }}
          className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-sm outline-none" aria-label={`${label} in feet`} />
        <span className="text-xs text-muted-foreground">ft</span>
      </span>
      {bad && <span className="mt-1 block text-[11px] text-destructive">15 to 200 ft</span>}
    </label>
  );
}

function KeySpaces({ r, set }: { r: Requirements; set: Setter }) {
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  const tabs = ["bedrooms", "kitchen", ...(r.mandir ? ["mandir"] : []), ...(r.parking !== "none" ? ["parking"] : [])] as const;
  const [tab, setTab] = React.useState<string>("bedrooms");
  const names: Record<string, string> = { bedrooms: "Bedrooms", kitchen: "Kitchen", mandir: "Mandir", parking: "Parking" };
  const per = flats ? " per flat" : "";
  return (
    <div>
      <Chips testId="key-tabs" value={tab} onChange={setTab} options={tabs.map((t) => ({ v: t, label: names[t] }))} />
      <div className="mt-4 space-y-2">
        {tab === "bedrooms" && <>
          <Counter label={`Bedrooms${per}`} value={r.bedrooms} onChange={(v) => set("bedrooms", v)} min={1} max={maxBedrooms(r.floors, r.floorUse)} testId="count-bedrooms" />
          <Counter label={`Bathrooms${per}`} value={r.bathrooms} onChange={(v) => set("bathrooms", v)} min={1} max={maxBathrooms(r.floors, r.floorUse)} testId="count-bathrooms" />
          <Check2 label="Master bedroom with attached bath" checked={r.attachedMaster} onChange={(v) => set("attachedMaster", v)} />
          {r.elders > 0 && multi && !flats && <Check2 label="Elders' bedroom on the ground floor, with its own bath" checked={r.eldersOnGround} onChange={(v) => set("eldersOnGround", v)} />}
        </>}
        {tab === "kitchen" && (Object.keys(KITCHEN) as KitchenType[]).map((k) => <OptionCard key={k} testId={`kitchen-${k}`} title={KITCHEN[k].label} description={KITCHEN[k].sub} selected={r.kitchen === k} onClick={() => set("kitchen", k)} />)}
        {tab === "mandir" && <>
          <OptionCard testId="mandir-dedicated" title="A dedicated room" description="Its own room with a door" selected={r.mandirKind === "dedicated"} onClick={() => set("mandirKind", "dedicated")} />
          <OptionCard testId="mandir-integrated" title="An integrated unit" description="A mandir unit in the living or dining area" selected={r.mandirKind === "integrated"} onClick={() => set("mandirKind", "integrated")} />
          <Label>Preferences</Label>
          <Check2 label="On the ground or first floor only" checked={r.mandirPrefs.lowFloor} onChange={(v) => set("mandirPrefs", { ...r.mandirPrefs, lowFloor: v })} />
          <Check2 label="No toilet or bedroom above it" checked={r.mandirPrefs.nothingAbove} onChange={(v) => set("mandirPrefs", { ...r.mandirPrefs, nothingAbove: v })} />
          <Check2 label="Next to a garden or sit-out" checked={r.mandirPrefs.nearGarden} onChange={(v) => set("mandirPrefs", { ...r.mandirPrefs, nearGarden: v })} />
        </>}
        {tab === "parking" && <Chips testId="parking" value={r.parking} onChange={(v) => set("parking", v)} options={[{ v: "bike", label: "Two-wheelers" }, { v: "car", label: "One car" }, { v: "two-cars", label: "Two cars" }]} />}
      </div>
    </div>
  );
}

function Connections({ r, set }: { r: Requirements; set: Setter }) {
  const [a, setA] = React.useState("Living room");
  const [b, setB] = React.useState("Dining");
  const [how, setHow] = React.useState<Connection["how"]>("direct");
  const key = (c: Connection) => `${c.a}|${c.b}|${c.how}`;
  const has = (c: Connection) => r.connections.some((x) => key(x) === key(c));
  const add = (c: Connection) => { if (c.a !== c.b && !has(c)) set("connections", [...r.connections, c]); };
  const ideas = CONNECTION_IDEAS.filter((c) => !has(c));
  return (
    <div data-testid="connections">
      <div className="space-y-1.5">
        {r.connections.map((c) => (
          <p key={key(c)} className="flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm">
            <span className="flex-1"><b className="font-medium">{c.a}</b> <span className="text-muted-foreground">{HOW[c.how]}</span> <b className="font-medium">{c.b}</b></span>
            <button aria-label={`Remove ${c.a} and ${c.b}`} onClick={() => set("connections", r.connections.filter((x) => key(x) !== key(c)))} className="rounded p-1 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
          </p>
        ))}
        {!r.connections.length && <p className="text-sm text-muted-foreground">No preferences yet.</p>}
      </div>
      <Label>Add a preference</Label>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <div className="grid grid-cols-3 gap-2">
          <select className={sel} value={a} onChange={(e) => setA(e.target.value)} aria-label="First space">{SPACE_NAMES.map((n) => <option key={n}>{n}</option>)}</select>
          <select className={sel} value={how} onChange={(e) => setHow(e.target.value as Connection["how"])} aria-label="How">{(Object.keys(HOW) as Connection["how"][]).map((h) => <option key={h} value={h}>{HOW[h]}</option>)}</select>
          <select className={sel} value={b} onChange={(e) => setB(e.target.value)} aria-label="Second space">{SPACE_NAMES.map((n) => <option key={n}>{n}</option>)}</select>
        </div>
        <Button variant="outline" onClick={() => add({ a, b, how })} disabled={a === b} data-testid="add-connection"><Plus className="size-4" />Add</Button>
      </div>
      {!!ideas.length && <>
        <Label>Suggestions</Label>
        <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {ideas.map((c) => <button key={key(c)} onClick={() => add(c)} className="shrink-0 whitespace-nowrap rounded-full border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">+ {c.a} {HOW[c.how]} {c.b.toLowerCase()}</button>)}
        </div>
      </>}
    </div>
  );
}

function Budget({ r, set }: { r: Requirements; set: Setter }) {
  const [lo, hi] = r.budget;
  const top = (v: number) => (v >= 300 ? "₹3 Cr+" : lakhs(v));
  return (
    <div data-testid="budget">
      <p className="text-2xl font-semibold tracking-tight" data-testid="budget-range">{lakhs(lo)} to {top(hi)}</p>
      <div className="mt-3 space-y-2">
        <label className="block text-xs text-muted-foreground">From
          <input type="range" min={20} max={300} step={5} value={lo} onChange={(e) => { const v = +e.target.value; set("budget", [Math.min(v, hi - 5), hi]); }} className="w-full accent-pink-500" aria-label="Budget from" />
        </label>
        <label className="block text-xs text-muted-foreground">Up to
          <input type="range" min={25} max={300} step={5} value={hi} onChange={(e) => { const v = +e.target.value; set("budget", [lo, Math.max(v, lo + 5)]); }} className="w-full accent-pink-500" aria-label="Budget up to" />
        </label>
      </div>
      <Label>The budget covers</Label>
      <Pills testId="include" options={INCLUDE} value={r.include} onChange={(v) => set("include", v)} />
      <Label>When do you want to move in?</Label>
      <Chips testId="timeline" value={r.timeline} onChange={(v) => set("timeline", v)} options={TIMELINES.map((t) => ({ v: t, label: t }))} />
      <Label>Anything else the architect should know?</Label>
      <textarea value={r.notes} onChange={(e) => set("notes", e.target.value)} rows={3} data-testid="notes" placeholder="e.g. a big window facing the morning sun, space for a home gym later"
        className="w-full rounded-lg border border-input bg-background p-3 text-sm" />
    </div>
  );
}

function Review({ r, goTo, report }: { r: Requirements; goTo: (id: string) => void; report: GenReport | null }) {
  const doc = React.useMemo(() => requirementsDoc(r), [r]);
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="space-y-3">
      {report && !report.ok && (
        <div className="space-y-1.5 rounded-lg bg-red-500/10 p-3 text-xs text-red-200" data-testid="gen-errors">
          <p className="font-semibold">This doesn&apos;t fit yet. Change one of these and generate again:</p>
          {report.errors.map((e) => <p key={e}>{e}</p>)}
        </div>
      )}
      <article className="rounded-xl border border-border bg-background/60 p-5" data-testid="requirements-doc">
        <header className="border-b border-border pb-4 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-primary">Nightingale · Requirements</p>
          <h4 className="mt-1 font-serif text-2xl tracking-tight">{r.name.trim() || "Home requirements"}</h4>
          <p className="mt-1 text-xs text-muted-foreground">{CREATING[r.creating].label} · {floorLabel(r.floors)} · {r.city} · {date}</p>
        </header>
        {doc.map((s, i) => (
          <section key={s.id} className="border-b border-border/60 py-3.5 last:border-0">
            <div className="mb-2 flex items-center justify-between">
              <h5 className="text-sm font-semibold"><span className="mr-1.5 text-primary">{i + 1}.</span>{s.title}</h5>
              {s.step !== "review" && <button onClick={() => goTo(s.step)} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground" data-testid={`edit-${s.id}`}><Pencil className="size-3" />Edit</button>}
            </div>
            <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
              {s.rows.map(([k, v], j) => <React.Fragment key={j}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></React.Fragment>)}
            </dl>
            {s.notes?.map((n) => <p key={n} className="mt-2 text-xs italic text-muted-foreground">{n}</p>)}
          </section>
        ))}
      </article>
      <p className="text-[11px] text-muted-foreground">The downloaded file is plain text, and the generated floors are added to it once the house is made.</p>
    </div>
  );
}

function Generating({ floors, onDone }: { floors: number; onDone: () => void }) {
  const lines = ["Reading your requirements", `Planning ${floors > 1 ? `all ${floors} floors` : "the floor"}`, "Applying Vastu and NBC room sizes", "Building the 3D model", "Estimating cost"];
  const [at, setAt] = React.useState(0);
  const done = React.useRef(onDone);
  React.useEffect(() => { done.current = onDone; });
  React.useEffect(() => {
    const t = setInterval(() => setAt((i) => Math.min(i + 1, lines.length)), 380);
    const g = setTimeout(() => done.current(), lines.length * 380 + 200);
    return () => { clearInterval(t); clearTimeout(g); };
  }, [lines.length]);
  return (
    <div className="flex h-[min(72vh,640px)] flex-col items-center justify-center gap-6 text-center" data-testid="generating">
      <div className="grid size-20 place-items-center rounded-full bg-primary/15"><Logo className="size-10 animate-pulse" /></div>
      <p className="text-lg font-semibold">Designing your home</p>
      <div className="w-full max-w-xs space-y-2 text-left text-sm">
        {lines.map((l, i) => (
          <p key={l} className={cn("flex items-center gap-2", i < at ? "text-foreground" : "text-muted-foreground")}>
            {i < at ? <Check className="size-4 shrink-0 text-emerald-400" /> : <span className="size-4 shrink-0 rounded-full border border-border" />}{l}
          </p>
        ))}
      </div>
      <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${Math.round((at / lines.length) * 100)}%` }} /></div>
    </div>
  );
}

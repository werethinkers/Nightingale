"use client";
// The guided question flow: one question per screen, voice-first, ending in a real generated floor
// plan (the same generateHome() the studio's quick dialog uses — see src/lib/generator.ts).
import * as React from "react";
import { useRouter } from "next/navigation";
import { Home, Building2, Hammer, Sofa, Check, X, PartyPopper } from "lucide-react";
import { Logo } from "@/components/logo";
import { OnboardShell, ContinueButton, SectionLabel } from "@/components/onboard/shell";
import { OptionCard, OptionGrid, Pills, Counter, LengthField } from "@/components/onboard/controls";
import { DualRangeSlider } from "@/components/ui/dual-range-slider";
import { MicButton } from "@/components/onboard/mic-button";
import { PlanPreview } from "@/components/onboard/plan-preview";
import { DEFAULT_ANSWERS, answersToBrief, headcount, type WizardAnswers, type ProjectType, type VastuLevel } from "@/lib/wizard";
import { generateHome, type GenReport } from "@/lib/generator";
import { STYLES } from "@/lib/styles";
import { RATE_CARDS } from "@/lib/library";
import type { Side } from "@/lib/plan";
import type { Plan } from "@/lib/plan";
import { costPlan, formatINR } from "@/lib/cost";
import { formatFtIn } from "@/lib/units";
import { useStudio, saveLocal } from "@/lib/store";
import { cn } from "@/lib/utils";

const TITLES: { title: string; subtitle?: string }[] = [
  { title: "Let's design your home", subtitle: "Talk or tap — a few questions and we'll have a real, checked floor plan ready." },
  { title: "What would you like to create?" },
  { title: "Tell us about your property", subtitle: "This sets the plot your home will be generated to fit exactly." },
  { title: "What's around your property?", subtitle: "Helps plan which sides stay open." },
  { title: "Your household", subtitle: "Who will live here?" },
  { title: "Select the spaces you need", subtitle: "We'll generate only what you ask for." },
  { title: "Let's define key spaces" },
  { title: "Design style", subtitle: "Pick a look and feel you love." },
  { title: "Vastu & preferences" },
  { title: "Budget & timeline" },
  { title: "Spatial relationships", subtitle: "Optional — the generator already keeps these adjacent." },
  { title: "Review your brief", subtitle: "Here's what we've captured. Edit anything below." },
  { title: "Designing your home…" },
  { title: "Your home is ready" },
];
const TOTAL = TITLES.length;

const PROJECT_TYPES: { v: ProjectType; label: string; sub: string; icon: React.ReactNode }[] = [
  { v: "new-house", label: "Build a new house", sub: "On a plot — villa or G+ floors", icon: <Home className="size-4.5" /> },
  { v: "apartment", label: "Design an apartment", sub: "Flat, duplex or penthouse", icon: <Building2 className="size-4.5" /> },
  { v: "renovation", label: "Renovate existing home", sub: "Upgrade or remodel", icon: <Hammer className="size-4.5" /> },
  { v: "rooms", label: "Redesign selected rooms", sub: "Interiors for selected spaces", icon: <Sofa className="size-4.5" /> },
];
const SIDE_OPTS = [{ value: "house" as const, label: "House" }, { value: "open" as const, label: "Open / garden" }, { value: "road" as const, label: "Road" }];
const FACINGS: { v: Side; label: string }[] = [{ v: "n", label: "North" }, { v: "e", label: "East" }, { v: "s", label: "South" }, { v: "w", label: "West" }];
const TIMELINES: [number, number][] = [[6, 9], [9, 12], [12, 14], [14, 18], [18, 24]];
const ADJACENCY_OPTIONS = ["Kitchen ↔ Dining", "Mandir ↔ Garden", "Living ↔ Sit-out", "Bedrooms away from Living", "Guest toilet near entrance"];
const SPACE_TOGGLES: { key: keyof WizardAnswers; label: string }[] = [
  { key: "drawingRoom", label: "Drawing room" }, { key: "dining", label: "Dining" }, { key: "puja", label: "Mandir" },
  { key: "study", label: "Study / WFH" }, { key: "store", label: "Store" }, { key: "utility", label: "Utility / wash" },
  { key: "sitout", label: "Sit-out" }, { key: "garden", label: "Garden" },
];

function GenStep({ brief, onDone }: { brief: ReturnType<typeof answersToBrief>; onDone: (plans: Plan[], report: GenReport) => void }) {
  const lines = ["Planning space layout", "Applying Vastu & NBC rules", "Designing 3D model & elevation", "Estimating cost (BOQ)", "Preparing deliverables"];
  const [at, setAt] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setAt((i) => Math.min(i + 1, lines.length)), 420);
    const g = setTimeout(() => { const r = generateHome(brief); onDone(r.plans, r.report); }, lines.length * 420 + 250);
    return () => { clearInterval(t); clearTimeout(g); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
      <div className="relative grid size-20 place-items-center rounded-full bg-primary/15">
        <Logo className="size-10 animate-pulse" />
      </div>
      <div className="w-full max-w-xs space-y-2 text-left text-sm">
        {lines.map((l, i) => (
          <p key={l} className={cn("flex items-center gap-2", i < at ? "text-foreground" : "text-muted-foreground")}>
            {i < at ? <Check className="size-4 shrink-0 text-emerald-400" /> : <span className="size-4 shrink-0 rounded-full border border-border" />}
            {l}
          </p>
        ))}
      </div>
      <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${Math.round((at / lines.length) * 100)}%` }} />
      </div>
    </div>
  );
}

export default function OnboardPage() {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [dir, setDir] = React.useState<1 | -1>(1);
  const [a, setA] = React.useState<WizardAnswers>(DEFAULT_ANSWERS);
  const [result, setResult] = React.useState<{ plans: Plan[]; report: GenReport } | null>(null);
  const [genError, setGenError] = React.useState<string | null>(null);
  const set = <K extends keyof WizardAnswers>(k: K, v: WizardAnswers[K]) => setA((x) => ({ ...x, [k]: v }));

  const go = (next: number) => { setDir(next > step ? 1 : -1); setStep(Math.max(0, Math.min(TOTAL - 1, next))); };
  const next = () => go(step + 1);
  const back = step > 0 ? () => go(step - 1) : undefined;

  const brief = React.useMemo(() => answersToBrief(a), [a]);

  const onGenDone = (plans: Plan[], report: GenReport) => {
    if (!plans.length) { setGenError(report.errors.join(" ") || "Couldn't fit that brief on this plot."); return; }
    setGenError(null); setResult({ plans, report }); go(TOTAL - 1);
  };

  const openInStudio = () => {
    if (!result) return;
    useStudio.getState().setLevels(result.plans, result.report);
    saveLocal(result.plans[0]);
    router.push("/studio");
  };

  const { title, subtitle } = TITLES[step];
  const specialNeeds = [a.elderlyFriendly && "Elderly-friendly", a.wheelchair && "Wheelchair access", a.workFromHome && "Work from home"].filter(Boolean) as string[];
  const pujaPrefs = [a.pujaGroundOnly && "Mandir on ground / first floor only", a.noRoomAbovePuja && "No room above Mandir", a.pujaNearGarden && "Prefer garden near Mandir"].filter(Boolean) as string[];

  const showMic = step >= 1 && step <= 10;

  return (
    <>
      <OnboardShell step={step} total={TOTAL} title={title} subtitle={subtitle} onBack={step === 12 ? undefined : back} direction={dir}
        footer={
          step === 0 ? <ContinueButton onClick={next} testId="onboard-start">Get started</ContinueButton>
          : step === 12 ? undefined
          : step === 13 ? (
            <div className="flex flex-col gap-2">
              <ContinueButton onClick={openInStudio} testId="open-studio">Open in Studio</ContinueButton>
              <button onClick={() => { setA(DEFAULT_ANSWERS); setResult(null); go(0); }} className="text-center text-xs text-muted-foreground hover:text-foreground">Start another design</button>
            </div>
          ) : step === 11 ? <ContinueButton onClick={next} testId="generate">Generate My Home ✨</ContinueButton>
          : <ContinueButton onClick={next} testId={`continue-${step}`}>Continue</ContinueButton>
        }>

        {/* 0 — Get started */}
        {step === 0 && (
          <div className="space-y-4">
            <div className="aspect-[4/3] w-full rounded-2xl bg-[radial-gradient(circle_at_30%_20%,hsl(254_89%_30%),transparent_60%),radial-gradient(circle_at_80%_80%,hsl(186_78%_20%),transparent_55%)]" />
            <ul className="space-y-1.5 text-sm">
              {["Floor plan + 3D + renders", "Real Indian products & prices", "Vastu & NBC compliant", "BOQ & cost estimate", "All in one session"].map((l) => (
                <li key={l} className="flex items-center gap-2 text-muted-foreground"><Check className="size-4 shrink-0 text-emerald-400" />{l}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 1 — Project type */}
        {step === 1 && (
          <div className="space-y-2">
            {PROJECT_TYPES.map((t) => (
              <OptionCard key={t.v} title={t.label} description={t.sub} icon={t.icon} selected={a.projectType === t.v} onClick={() => set("projectType", t.v)} testId={`project-${t.v}`} />
            ))}
            {a.projectType !== "new-house" && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">This flow generates a new whole-home floor plan. For {PROJECT_TYPES.find((t) => t.v === a.projectType)?.label.toLowerCase()}, we&apos;ll use it as the closest starting brief — fine-tune the rest in the studio.</p>
            )}
          </div>
        )}

        {/* 2 — Plot & property */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <LengthField label="Frontage (road side)" mm={a.plotW} onMm={(v) => set("plotW", v)} testId="plot-w" />
              <LengthField label="Depth" mm={a.plotD} onMm={(v) => set("plotD", v)} testId="plot-d" />
            </div>
            <p className="text-xs text-muted-foreground">{formatFtIn(a.plotW)} × {formatFtIn(a.plotD)} plot</p>
            <SectionLabel>Road faces</SectionLabel>
            <OptionGrid columns={2} options={FACINGS.map((f) => ({ value: f.v, label: f.label }))} value={a.facing} onChange={(v) => set("facing", v)} />
            <SectionLabel>Floors</SectionLabel>
            <OptionGrid columns={2} options={[{ value: 1, label: "Ground only" }, { value: 2, label: "G + 1" }]} value={a.floors} onChange={(v) => set("floors", v as 1 | 2)} />
            <SectionLabel>City (sets the rate card)</SectionLabel>
            <select value={a.city} onChange={(e) => set("city", e.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm">
              {RATE_CARDS.map((c) => <option key={c.city}>{c.city}</option>)}
            </select>
          </div>
        )}

        {/* 3 — Surroundings */}
        {step === 3 && (
          <div className="space-y-4">
            {(["left", "right", "rear"] as const).map((side) => (
              <div key={side}>
                <SectionLabel>{side === "left" ? "Left side" : side === "right" ? "Right side" : "Rear"}</SectionLabel>
                <OptionGrid columns={3} options={SIDE_OPTS} value={a[side]} onChange={(v) => set(side, v)} />
              </div>
            ))}
          </div>
        )}

        {/* 4 — Household */}
        {step === 4 && (
          <div className="space-y-4">
            <OptionGrid columns={2} options={[{ value: "joint", label: "Joint family", sub: "Multiple family units" }, { value: "nuclear", label: "Nuclear family", sub: "Parents + children" }]} value={a.familyMode} onChange={(v) => set("familyMode", v)} />
            <SectionLabel>Who lives here</SectionLabel>
            <div className="space-y-2">
              <Counter label="Adults" value={a.adults} min={1} onChange={(v) => set("adults", v)} testId="adults" />
              <Counter label="Children" value={a.kids} onChange={(v) => set("kids", v)} testId="kids" />
              <Counter label="Elders" value={a.elderly} onChange={(v) => set("elderly", v)} testId="elderly" />
            </div>
            <p className="text-xs text-muted-foreground">{headcount(a)} people in total</p>
            <SectionLabel>Any special needs</SectionLabel>
            <Pills options={["Elderly-friendly", "Wheelchair access", "Work from home"]} value={specialNeeds} onChange={(vals) => {
              set("elderlyFriendly", vals.includes("Elderly-friendly")); set("wheelchair", vals.includes("Wheelchair access")); set("workFromHome", vals.includes("Work from home"));
            }} />
          </div>
        )}

        {/* 5 — Spaces */}
        {step === 5 && (
          <div className="space-y-4">
            <Counter label="Bedrooms" value={a.bedrooms} min={1} max={6} onChange={(v) => set("bedrooms", v)} testId="bedrooms" />
            <SectionLabel>Pick all that apply</SectionLabel>
            <Pills options={SPACE_TOGGLES.map((s) => s.label)} value={SPACE_TOGGLES.filter((s) => a[s.key]).map((s) => s.label)}
              onChange={(labels) => SPACE_TOGGLES.forEach((s) => set(s.key, labels.includes(s.label) as WizardAnswers[typeof s.key]))} />
            <SectionLabel>Parking</SectionLabel>
            <OptionGrid columns={2} options={[{ value: "none", label: "None" }, { value: "bike", label: "Bike" }, { value: "car", label: "1 car" }, { value: "two-cars", label: "2 cars" }]} value={a.parking} onChange={(v) => set("parking", v)} />
          </div>
        )}

        {/* 6 — Key spaces */}
        {step === 6 && (
          <div className="space-y-4">
            <SectionLabel>Kitchen</SectionLabel>
            <OptionGrid columns={2} options={[{ value: "closed", label: "Closed kitchen", sub: "Separate & private" }, { value: "open", label: "Open kitchen", sub: "Connected to dining" }]} value={a.kitchen} onChange={(v) => set("kitchen", v)} />
            <SectionLabel>Master bedroom</SectionLabel>
            <OptionGrid columns={2} options={[{ value: 1, label: "With attached bath" }, { value: 0, label: "Common bath" }]} value={a.attachedMaster ? 1 : 0} onChange={(v) => set("attachedMaster", v === 1)} />
            {a.puja && (<>
              <SectionLabel>Mandir / Puja room</SectionLabel>
              <Pills options={["Mandir on ground / first floor only", "No room above Mandir", "Prefer garden near Mandir"]} value={pujaPrefs}
                onChange={(vals) => { set("pujaGroundOnly", vals.includes("Mandir on ground / first floor only")); set("noRoomAbovePuja", vals.includes("No room above Mandir")); set("pujaNearGarden", vals.includes("Prefer garden near Mandir")); }} />
            </>)}
          </div>
        )}

        {/* 7 — Style */}
        {step === 7 && (
          <OptionGrid columns={2} options={STYLES.map((s) => ({ value: s.id, label: s.name, sub: s.blurb, swatch: s.swatch }))} value={a.style} onChange={(v) => set("style", v)} />
        )}

        {/* 8 — Vastu */}
        {step === 8 && (
          <div className="space-y-4">
            <OptionGrid columns={1} options={[
              { value: "strict", label: "Strict", sub: "Follow all key rules" },
              { value: "balanced", label: "Balanced", sub: "With practicality" },
              { value: "basic", label: "Basic directional preferences" },
              { value: "none", label: "Not required" },
            ]} value={a.vastu} onChange={(v) => set("vastu", v as VastuLevel)} />
            {a.vastu !== "none" && a.puja && (<>
              <SectionLabel>Key requirements</SectionLabel>
              <Pills options={["Mandir on ground / first floor only", "No room above Mandir", "Prefer garden near Mandir"]} value={pujaPrefs}
                onChange={(vals) => { set("pujaGroundOnly", vals.includes("Mandir on ground / first floor only")); set("noRoomAbovePuja", vals.includes("No room above Mandir")); set("pujaNearGarden", vals.includes("Prefer garden near Mandir")); }} />
            </>)}
          </div>
        )}

        {/* 9 — Budget & timeline */}
        {step === 9 && (
          <div className="space-y-6">
            <div>
              <SectionLabel>What is your approximate budget?</SectionLabel>
              <p className="mb-4 font-mono text-lg font-semibold">₹{a.budgetCr[0].toFixed(1)} – {a.budgetCr[1].toFixed(1)} Cr</p>
              <DualRangeSlider min={0.3} max={5} step={0.1} value={a.budgetCr} onValueChange={(v) => set("budgetCr", v as [number, number])} />
              <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>₹30L</span><span>₹5Cr+</span></div>
            </div>
            <div>
              <SectionLabel>What should it include?</SectionLabel>
              <Pills options={["Construction", "Interiors", "Furniture", "Appliances", "Landscape"]}
                value={[a.includeConstruction && "Construction", a.includeInteriors && "Interiors", a.includeFurniture && "Furniture", a.includeAppliances && "Appliances", a.includeLandscape && "Landscape"].filter(Boolean) as string[]}
                onChange={(vals) => { set("includeConstruction", vals.includes("Construction")); set("includeInteriors", vals.includes("Interiors")); set("includeFurniture", vals.includes("Furniture")); set("includeAppliances", vals.includes("Appliances")); set("includeLandscape", vals.includes("Landscape")); }} />
            </div>
            <div>
              <SectionLabel>Target timeline</SectionLabel>
              <OptionGrid columns={3} options={TIMELINES.map(([lo, hi]) => ({ value: `${lo}-${hi}`, label: `${lo}–${hi} mo` }))}
                value={`${a.timelineMonths[0]}-${a.timelineMonths[1]}`}
                onChange={(v) => { const [lo, hi] = (v as string).split("-").map(Number); set("timelineMonths", [lo, hi]); }} />
            </div>
          </div>
        )}

        {/* 10 — Spatial relationships */}
        {step === 10 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Nightingale&apos;s generator already keeps circulation-adjacent rooms together. Flag anything extra you care about and it&apos;s kept as a note on the plan.</p>
            <Pills options={ADJACENCY_OPTIONS} value={a.adjacency} onChange={(v) => set("adjacency", v)} />
          </div>
        )}

        {/* 11 — Review */}
        {step === 11 && (
          <div className="space-y-3 text-sm">
            {[
              { label: "Project", value: `${PROJECT_TYPES.find((t) => t.v === a.projectType)?.label}`, go: 1 },
              { label: "Plot / property", value: `${formatFtIn(a.plotW)} × ${formatFtIn(a.plotD)}, ${FACINGS.find((f) => f.v === a.facing)?.label}-facing, ${a.floors === 2 ? "G+1" : "ground floor"}`, go: 2 },
              { label: "Household", value: `${a.adults} adults, ${a.kids} kids, ${a.elderly} elders (${a.familyMode})`, go: 4 },
              { label: "Key spaces", value: `${a.bedrooms} bedrooms, ${SPACE_TOGGLES.filter((s) => a[s.key]).map((s) => s.label).join(", ") || "none extra"}`, go: 5 },
              { label: "Preferences", value: `${STYLES.find((s) => s.id === a.style)?.name} style, Vastu ${a.vastu}`, go: 7 },
              { label: "Budget", value: `₹${a.budgetCr[0].toFixed(1)}–${a.budgetCr[1].toFixed(1)} Cr · ${a.timelineMonths[0]}–${a.timelineMonths[1]} months`, go: 9 },
            ].map((row) => (
              <button key={row.label} onClick={() => go(row.go)} className="flex w-full items-start justify-between gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-2.5 text-left hover:bg-secondary">
                <span><span className="block text-xs text-muted-foreground">{row.label}</span><span className="block font-medium">{row.value}</span></span>
                <span className="shrink-0 pt-0.5 text-xs text-primary">Edit</span>
              </button>
            ))}
            {genError && (
              <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"><X className="mt-0.5 size-3.5 shrink-0" />{genError}</p>
            )}
          </div>
        )}

        {/* 12 — Generating */}
        {step === 12 && <GenStep brief={brief} onDone={onGenDone} />}

        {/* 13 — Results */}
        {step === 13 && result && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border">
              <PlanPreview plan={result.plans[0]} className="aspect-[4/3] w-full bg-background" />
            </div>
            <div className="flex items-center gap-2 text-sm">
              <PartyPopper className="size-4 text-primary" />
              <span className="font-medium">{result.plans[0].name}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-border bg-card/60 py-2.5"><p className="text-lg font-semibold">{a.bedrooms}</p><p className="text-[11px] text-muted-foreground">Bedrooms</p></div>
              <div className="rounded-xl border border-border bg-card/60 py-2.5"><p className="text-lg font-semibold">{result.report.vastu.length ? `${result.report.vastu.filter((v) => v.ok).length}/${result.report.vastu.length}` : "—"}</p><p className="text-[11px] text-muted-foreground">Vastu</p></div>
              <div className="rounded-xl border border-border bg-card/60 py-2.5"><p className="text-sm font-semibold">{formatINR(costPlan(result.plans[0]).total)}</p><p className="text-[11px] text-muted-foreground">Est. cost</p></div>
            </div>
            {!!result.report.warnings.length && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">{result.report.warnings.join(" ")}</p>}
            <p className="text-xs text-muted-foreground">Every room is checked against NBC 2016 minimums and tiles the plot exactly — open it in the studio to see it in 3D, adjust by voice, and get the BOQ.</p>
          </div>
        )}
      </OnboardShell>
      {showMic && <MicButton answers={a} onHeard={(next, understood) => { setA(next); if (understood.length) {/* chips shown by the mic panel itself */} }} />}
    </>
  );
}

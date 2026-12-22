"use client";
// New design, asked one question at a time (the flow in the client's mockups): what you're
// creating, the plot drawn with its neighbours and road, floors, the family as member cards, a
// "here's what I understood" check, the spaces as picture cards, the key rooms, style, how spaces
// connect, Vastu, budget and priorities, then a detailed requirements brief (with the generated
// room schedule, checks and estimate) to check and download before the house is generated.
//
// The step frame takes its segmented progress bar and "Step n of N" line from 21st.dev's
// "Segmented Progress Questionnaire" (https://21st.dev/@sean0205/components/questionnaire-segmented-progress)
// and the slide between screens from "Wizard Steps" (https://21st.dev/@ddoemonn/components/wizard-steps),
// both rebuilt with this project's tokens. Picture cards and switches are credited in wizard-controls.
import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Bath, BedDouble, BookOpen, Check, ChevronDown, Download, LayoutGrid, RotateCcw, Lightbulb, Minus, Pencil, Plus, Shirt, Sun, Upload, Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OptionCard, Pills, Counter, Chips, Check2, Switch, PictureCard } from "@/components/studio/wizard-controls";
import { RoomArt, Avatar, type ArtKind } from "@/components/studio/wizard-art";
import { PropertyArt, FloorArt } from "./guided-art";
import { PLOT_PRESETS, BUDGET_PRESETS, confirmFields, applyPlotPreset, applyBudgetRange } from "@/lib/guided-setup";
import { PlotMap, cycleNeighbour } from "@/components/studio/wizard-plot";
import { generateHome, parkingOptions, floorLabel, floorSummary, floorSpecs, bedroomsByFloor, levelName, maxBedrooms, maxBathrooms, MAX_FLOORS, BED_TYPES, type GenReport, type FloorCount, type FloorSpec, type SpaceKey, type BedSpec, type BedType, type Fix } from "@/lib/generator";
import {
  CREATING, KITCHEN, LIVING, VASTU, PREFS, PRIORITIES, INCLUDE, TIMELINES, HOW, MEMBER_KINDS,
  BEDROOM_EXTRAS, KITCHEN_EXTRAS, FACADES, FLOORING, lakhs, household, suggestedBedrooms, autoBedrooms, daylight, newMember, studioEstimate,
  HALL_USES, GYM_USES, FACADE_LIKES, ROAD_WIDTHS, chooseParking, setParkingAt, parkingLevel, lowerLevel,
  toBrief, customFloors, startFloorPlan, applyFix, amenityFloor, connectionSpaces, connectionIdeas, connectionFloors, sameFloor, syncFloorPlan, tidyFloor, toggleSpace, changeBeds, requirementsDoc, requirementsFileName, downloadText,
  type Requirements, type Creating, type KitchenType, type VastuLevel, type Neighbour, type Rear, type Connection, type LivingType, type MemberKind, type Generated,
} from "@/lib/requirements";
import { formatINR } from "@/lib/cost";
import { reviewIssues, resolveIssue, readiness, bedSlots, sleepers, suggestSleeps, MANDIR_ABOVE, type Issue } from "@/lib/discovery";
import { projectData, projectFileName } from "@/lib/project-data";
import { requirementsHtml } from "@/lib/requirements-html";
import { STYLES } from "@/lib/styles";
import { RATE_CARDS } from "@/lib/library";
import { MM_PER_FT, formatFtIn } from "@/lib/units";
import type { Plan, Side } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { PlanChoices, PlanPrint } from "./plan-choices";
import { GeminiHouseChoices } from "./gemini-house-choices";
import { logError } from "@/lib/error-log";
import { readRequirementsFile } from "@/lib/requirements-file";

const EASE = [0.23, 1, 0.32, 1] as const;

export const STEPS = [
  { id: "creating", label: "Site", title: "Tell us about your site" },
  { id: "property", label: "Plot", title: "Tell us about your plot" },
  { id: "surroundings", label: "Surroundings", title: "What surrounds the plot?" },
  { id: "household", label: "Family", title: "Who will live here?" },
  { id: "floors", label: "Floors", title: "How many levels?" },
  { id: "perfloor", label: "Rooms", title: "Make each floor yours" },
  { id: "understood", label: "Check", title: "Family and room summary" },
  { id: "vastu", label: "Vastu", title: "Vastu and what matters to you" },
  { id: "spaces", label: "Extras", title: "Anything extra you'd like?" },
  { id: "key", label: "Preferences", title: "Kitchen, furniture and seating" },
  { id: "style", label: "Look & budget", title: "What feels like home?" },
  { id: "connections", label: "Connections", title: "How should spaces connect?" },
  { id: "budget", label: "Budget", title: "Budget and priorities" },
  { id: "check", label: "Final check", title: "Remaining decisions" },
  { id: "review", label: "Review", title: "Your home brief" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

const SUBTITLE: Partial<Record<StepId, string>> = {
  property: "Frontage is the side that faces the road.",
  surroundings: "Tap a side of the map to change what is next to the plot.",
  floors: "Pick the number of levels. You can change access and parking below.",
  perfloor: "Start with the suggested rooms. Tap a picture to add or remove a space.",
  household: "Add everyone who will live here. It helps us suggest the floors and the right room on each.",
  understood: "Check these before we plan the rooms.",
  spaces: "Extras beyond the rooms you planned. Each one shows where it fits on your plot.",
  key: "The more you tell us, the better the plan.",
  connections: "Tell the architect which rooms should sit together.",
  budget: "Helps us suggest materials you can afford.",
  check: "Choose how to handle the remaining decisions.",
  review: "Select a floor to check its rooms before you generate.",
};

/** Generate the house for these answers; memoised on what the generator actually reads. */
function useGenerated(r: Requirements): Generated {
  const brief = toBrief(r);
  const key = JSON.stringify(brief);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return React.useMemo(() => r.creating==="new-house" ? {plans:[],report:{ok:false,errors:[],warnings:[],checks:[],vastu:[],brief}} : generateHome(brief), [key,r.creating]);
}

const UNTRACKED = new Set<keyof Requirements>(["touched", "resolved", "decisions"]);


export function GuidedFlow({ req, setReq, startAt = 0, onExit, onDone }: {
  req: Requirements;
  setReq: React.Dispatch<React.SetStateAction<Requirements>>;
  startAt?: number;
  onExit: () => void;
  onDone: (levels: Plan[], report: GenReport, requirements: { text: string; fileName: string; type?: string }) => void;
}) {
  const [step, setStep] = React.useState(startAt);
  const [dir, setDir] = React.useState<1 | -1>(1);
  const [generating, setGenerating] = React.useState(false);
  const reduced = useReducedMotion();
  // every answer the client changes is marked as theirs, so the brief can tell their answers from defaults
  const track = React.useCallback((u: React.SetStateAction<Requirements>) => setReq((prev) => {
    const next = typeof u === "function" ? u(prev) : u;
    const changed = (Object.keys(next) as (keyof Requirements)[]).filter((k) => !UNTRACKED.has(k) && next[k] !== prev[k] && !next.touched.includes(k));
    const out = changed.length ? { ...next, touched: [...next.touched, ...changed] } : next;
    return autoBedrooms(out, prev);
  }), [setReq]);
  const set = React.useCallback(<K extends keyof Requirements>(k: K, v: Requirements[K]) => track((r) => clampReq(confirmFields({ ...r, [k]: v }, k))), [track]);
  const go = (to: number) => { setDir(to > step ? 1 : -1); setStep(to); };
  const goTo = (id: string) => { const i = STEPS.findIndex((s) => s.id === id); if (i >= 0) go(i); };
  // a flat on each floor has no floor-by-floor rooms, so that screen is skipped
  const cur = STEPS[step];
  const flats=req.floors>1 && req.floorUse==="flats";
  const route:StepId[]=["creating","household","floors",...(flats?[]:["perfloor" as const]),"style","review"];
  const visible=route.map(id=>STEPS.find(s=>s.id===id)!);
  const parent:Partial<Record<StepId,StepId>>={property:"creating",surroundings:"creating",understood:"review",vastu:"style",budget:"style",key:"perfloor",spaces:"perfloor",connections:"perfloor",check:"review"};
  const group=flats && parent[cur.id]==="perfloor"?"floors":parent[cur.id]??cur.id;
  const position=Math.max(1,route.indexOf(group)+1);
  const back=()=>{if(group!==cur.id)goTo(group);else if(position===1)onExit();else goTo(route[position-2]);};
  const next=()=>goTo(group!==cur.id?"review":route[position]??"review");
  const [expanded,setExpanded]=React.useState<StepId[]>([]);
  const [requestAI,setRequestAI]=React.useState(false);
  const [selectedLevel,setSelectedLevel]=React.useState(0);
  const gen = useGenerated(req);
  const fits = gen.plans.length > 0 && gen.report.ok;

  if (generating && req.creating==="new-house") return <GeminiHouseChoices req={req} back={()=>setGenerating(false)} accept={generated=>{onDone(generated.plans,generated.report,{text:requirementsHtml(req,{generated}),fileName:requirementsFileName(req,"html"),type:"text/html;charset=utf-8"});}}/>;
  if (generating) return <PlanChoices req={req} gen={gen} requestAI={requestAI} back={()=>{setGenerating(false);setRequestAI(false)}} accept={generated=>{
    onDone(generated.plans,generated.report,{text:requirementsHtml(req,{generated}),fileName:requirementsFileName(req,"html"),type:"text/html;charset=utf-8"});
  }} />;

  const sections=visible.map(s=>[s.label,STEPS.indexOf(s)] as const);
  const section=position-1;
  const preview=gen.plans.find(p=>p.level===selectedLevel)??gen.plans.find(p=>!p.level)??gen.plans[0];
  const extras:Partial<Record<StepId,StepId[]>>={
    creating:["property","surroundings"],household:["understood"],
    floors:flats?["spaces","key","connections"]:[],
    perfloor:["spaces","key","connections"],style:["budget","vastu"]
  };
  const inline = new Set<StepId>(["property", "budget", "vastu"]);
  const detailNames: Partial<Record<StepId,string>> = { surroundings: "Surroundings & neighbours", understood: "Family summary", spaces: "Extra rooms & amenities", key: "Kitchen, furniture & seating", connections: "Room connections" };
  const props:BodyProps={requestAI,setRequestAI,req,set,setReq:track,goTo,next,gen,load:r=>{setReq(r);goTo("review");}};
  return (
    <div className="flex min-h-0 flex-1 gap-6" data-testid="guided-flow" data-step={cur.id}>
      <aside className="hidden w-[28%] shrink-0 overflow-y-auto rounded-2xl border border-border bg-secondary/70 p-4 md:block">
        <p className="text-xs font-semibold text-muted-foreground">Working brief</p>
        <h3 className="mt-2 break-words font-serif text-2xl">{req.name||req.city+" home"}</h3>
        <div className="my-4 rounded-xl bg-white/70 p-3">{preview?<PlanPrint compact plan={preview}/>:<p className="text-xs">{req.creating==="new-house"?"Gemini will design four concepts after you review the brief.":"Adjust the plot or rooms to see a new sketch."}</p>}</div>
        <p className="mb-2 text-xs">{preview?"Draft · "+levelName(preview.level??0):req.creating==="new-house"?"Awaiting Gemini":"Layout needs review"} · {req.touched.length?"Editable assumptions":"Sample values"}</p>
        {gen.plans.length>1 && <div className="mb-3 flex flex-wrap gap-1">{gen.plans.map(p=><button key={p.level} onClick={()=>setSelectedLevel(p.level??0)} aria-pressed={preview===p} className="rounded-md border border-black/10 px-2 py-1 text-xs aria-pressed:bg-[#163b32] aria-pressed:text-white">{p.level===-1?"B":p.level||"G"}</button>)}</div>}
        {sections.map(([label,at],i)=><button key={at} onClick={()=>go(at)} aria-current={i===section?"step":undefined} className="mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-black/5 aria-[current=step]:bg-[#163b32] aria-[current=step]:text-white"><span className="font-mono text-xs opacity-70">{i+1}</span>{label}</button>)}
        <div className="mt-4 divide-y divide-black/10 border-t border-black/15 text-xs">
          {[["Plot",formatFtIn(req.plotW)+" × "+formatFtIn(req.plotD),"property"],["Bedrooms",String(req.bedrooms),"floors"],["Floors",String(req.floors),"floors"],["Budget",req.budgetTarget?"₹"+req.budgetTarget+" lakh":"Review range","budget"]].map(([k,v,id])=><button key={k} className="flex w-full justify-between gap-2 py-3 text-left" onClick={()=>goTo(id)}><span>{k}</span><b>{v}</b></button>)}
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="shrink-0">
        <div className="flex items-center justify-between gap-2">
          <select aria-label="Jump to question" className="max-w-[62%] rounded-lg border border-border bg-card px-2 py-2 text-xs" value={group} onChange={e=>goTo(e.target.value)}>
            {visible.map((v,i)=><option key={v.id} value={v.id}>{i+1}. {v.label}</option>)}
          </select>
          <span className="text-xs text-muted-foreground">{sections[section][0]} · {position} / {visible.length}</span>
        </div>
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={visible.length} aria-valuenow={position} className="mt-3 flex gap-1.5">{visible.map((v,i)=><button key={v.id} type="button" aria-label={v.label} onClick={()=>goTo(v.id)} className="flex h-5 flex-1 items-center"><span className={cn("h-2 w-full rounded-full transition-colors",i<=section?"bg-primary":"bg-secondary")}/></button>)}</div>
        <h3 className="mt-4 font-serif text-2xl leading-tight sm:text-3xl">{cur.title}</h3>
        {SUBTITLE[cur.id] && <p className="mt-1 text-sm text-muted-foreground">{SUBTITLE[cur.id]}</p>}
      </div>

      <div className="relative mt-4 min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={cur.id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * 24 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: dir * -24, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: EASE }}
            className="absolute inset-0 overflow-y-auto pb-2 pr-1">
            <StepBody id={cur.id} {...props}/>
            {extras[cur.id]?.map(id=>inline.has(id)?<div key={id} className="mt-4"><StepBody id={id} {...props}/></div>:
              <details key={id} className="mt-3 rounded-xl border border-border bg-card/40 p-3" open={expanded.includes(id)} onToggle={e=>{
                  const on=e.currentTarget.open;
                  setExpanded(old=>on===old.includes(id)?old:on?[...old,id]:old.filter(v=>v!==id));
                }}>
                <summary className="cursor-pointer text-sm font-semibold">{detailNames[id]??STEPS.find(s=>s.id===id)?.title}</summary>
                {expanded.includes(id) && <div className="mt-3"><StepBody id={id} {...props}/></div>}
              </details>)}

          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-3 sm:pt-4">
        <Button variant="outline" className="h-11 rounded-xl px-3 sm:px-4" data-testid="wizard-back" onClick={back}>Back</Button>
        {cur.id !== "review" && <button className="ml-auto text-xs text-muted-foreground underline underline-offset-4" onClick={()=>goTo("review")}>Review brief</button>}
        {cur.id === "review"
          ? <span className="flex min-w-0 gap-1.5 sm:gap-2">
              <Button variant="outline" className="h-11 px-2 sm:px-3" onClick={() => downloadText(requirementsHtml(req, { generated: req.creating==="new-house"?null:gen }), requirementsFileName(req, "html"), "text/html;charset=utf-8")} data-testid="download-requirements"><Download className="size-4" /><span className="hidden sm:inline">Download</span></Button>
              <Button variant="outline" className="h-11 px-2 sm:px-3" onClick={() => downloadText(JSON.stringify(projectData(req, req.creating==="new-house"?null:gen), null, 2), projectFileName(req), "application/json")} data-testid="download-json" aria-label="Download the project data"><Download className="size-4" /><span className="hidden sm:inline">Data</span></Button>
              <Button className="h-11 rounded-xl px-3" onClick={() => setGenerating(true)} disabled={req.creating!=="new-house"&&!fits} data-testid="generate">{req.creating==="new-house"?"Generate 4 designs":requestAI?"Ask Gemini":"Compare plans"}</Button>
            </span>
          : <Button onClick={next} className="h-12 min-w-32 rounded-xl sm:min-w-40" data-testid="wizard-next">{cur.id === "understood" ? "Looks good, continue" : cur.id === "surroundings" ? "Yes, correct" : "Continue"}</Button>}
      </div>
      </div>
    </div>
  );
}

/** Start from a requirements sheet or project data file downloaded earlier. */
function UploadSheet({ onLoad }: { onLoad: (r: Requirements) => void }) {
  const [error, setError] = React.useState<string | null>(null);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 5_000_000) { setError("That file is too large to be a requirements sheet."); return; }
    const res = readRequirementsFile(await f.text());
    if (!res.ok) { setError(res.error); logError("page", `Upload of ${f.name} failed`, res.error); return; }
    setError(null);
    onLoad(res.requirements);
  };
  return (
    <div className="mt-4 rounded-xl border border-dashed border-border p-3">
      <label className="flex cursor-pointer items-center gap-3 text-sm" data-testid="upload-sheet">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary"><Upload className="size-4" /></span>
        <span className="flex-1"><span className="block font-medium">Start from a sheet you downloaded</span>
          <span className="block text-xs text-muted-foreground">Upload the requirements sheet (.html) or project data (.json) from an earlier design. Every answer comes back for you to check.</span></span>
        <input type="file" accept=".html,.htm,.json,text/html,application/json" className="sr-only" onChange={pick} data-testid="upload-sheet-input" />
      </label>
      {error && <p className="mt-2 text-xs text-destructive" role="alert" data-testid="upload-sheet-error">{error}</p>}
    </div>
  );
}

/** Keep counts inside what the building can hold. */
function clampReq(next: Requirements): Requirements {
  next.bedrooms = Math.min(next.bedrooms, maxBedrooms(next.floors, next.floorUse));
  next.bathrooms = Math.min(next.bathrooms, maxBathrooms(next.floors, next.floorUse));
  if (next.floors === 1) { next.lift = false; next.stilt = false; }
  return syncFloorPlan(next);
}

const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground first:mt-0">{children}</p>;
const Tip = ({ icon = <Lightbulb className="size-4" />, children, testId }: { icon?: React.ReactNode; children: React.ReactNode; testId?: string }) => (
  <p className="mt-4 flex gap-2.5 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground" data-testid={testId}><span className="mt-px shrink-0 text-primary">{icon}</span><span>{children}</span></p>
);
const sel = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

type Setter = <K extends keyof Requirements>(k: K, v: Requirements[K]) => void;
type BodyProps = { requestAI?:boolean; setRequestAI?:(value:boolean)=>void; req: Requirements; set: Setter; setReq: React.Dispatch<React.SetStateAction<Requirements>>; goTo: (id: string) => void; next: () => void; gen: Generated; load?: (r: Requirements) => void };

function StepBody({ id, ...p }: { id: StepId } & BodyProps) {
  const { req: r, set } = p;
  switch (id) {
    case "creating":
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {(Object.keys(CREATING) as Creating[]).map(k=><PictureCard key={k} picture={<PropertyArt kind={k}/>} title={({"new-house":"New house",apartment:"Apartment",renovate:"Renovation",redesign:"Redesign rooms"})[k]} selected={r.creating===k} onClick={()=>set("creating",k)} testId={"creating-"+k}/>)}
          </div>
          <details className="rounded-xl border border-border bg-card/60 p-3">
            <summary className="cursor-pointer text-sm font-semibold">Anything special about your home? <span className="font-normal text-muted-foreground">Optional</span></summary>
            <label htmlFor="routine" className="sr-only">What would make this home yours?</label>
            <textarea id="routine" value={r.notes} onChange={e=>set("notes",e.target.value)} rows={2} maxLength={3000} className="mt-2 w-full resize-y rounded-lg border border-border bg-background p-3 text-sm" placeholder="We host eight people on Sundays. Mum needs a quiet bedroom downstairs."/>
          </details>
          {r.creating !== "new-house" && <Tip>I&apos;ll draw a fresh layout on your plot from these answers. To keep existing walls, choose Use a drawing on the first screen and trace your current plan.</Tip>}

        </div>
      );

    case "property": {
      const area = Math.round(r.plotW * r.plotD / (MM_PER_FT * MM_PER_FT));
      return (
        <div>
          <Label>Plot size</Label>
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <FeetField label="Frontage" mm={r.plotW} onMm={(v) => set("plotW", v)} testId="plot-w" />
            <span className="pb-2.5 text-muted-foreground">×</span>
            <FeetField label="Depth" mm={r.plotD} onMm={(v) => set("plotD", v)} testId="plot-d" />
          </div>
          <p className="mt-2 text-sm" data-testid="plot-area"><b>{area.toLocaleString("en-IN")} sq ft</b> <span className="text-muted-foreground">· {Math.round((r.plotW * r.plotD) / 1e6)} m² · {(area / 9).toFixed(0)} sq yd</span></p>
          <div className="mt-2 flex flex-wrap gap-1.5">{PLOT_PRESETS.map(([w,d])=><button type="button" key={w+"-"+d} onClick={()=>p.setReq(x=>clampReq(applyPlotPreset(x,w,d)))} aria-pressed={Math.round(r.plotW/MM_PER_FT)===w && Math.round(r.plotD/MM_PER_FT)===d} className="min-h-10 rounded-full border border-border px-3 text-xs aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{w} × {d} ft</button>)}</div>
          <Label>The road faces</Label>
          <Chips testId="facing" value={r.facing} onChange={(v) => set("facing", v as Side)} options={[{ v: "n", label: "North" }, { v: "e", label: "East" }, { v: "s", label: "South" }, { v: "w", label: "West" }]} />
          <Label>City</Label>
          <Input list="city-rates" value={r.city} onChange={e=>set("city",e.target.value)} aria-label="City" placeholder="Enter your city"/>
          <datalist id="city-rates">{RATE_CARDS.map(c=><option key={c.city} value={c.city}/>)}</datalist>
          {!RATE_CARDS.some(c=>c.city===r.city) && <p className="mt-1 text-xs text-amber-200">Local rates unavailable. Check the reference city in your estimate.</p>}
          {r.creating !== "apartment" && <details className="mt-3 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Road width & setbacks <span className="font-normal text-muted-foreground">{r.setbackMm.verified?"· entered":"· confirm later"}</span></summary>
            <Label>Road in front</Label>
            <Chips testId="road" value={r.roadFt ?? 0} onChange={(v) => set("roadFt", v || null)} options={[...ROAD_WIDTHS.map((w) => ({ v: w, label: `${w} ft` })), { v: 0, label: "Not sure" }]} />
            <Switch testId="corner" label="Corner plot" hint="A road on two sides" checked={!!r.corner} onChange={(v) => set("corner", v)} />
            <Label>Setbacks from the approved plan (if you know them)</Label>
            <div className="grid grid-cols-3 gap-2" data-testid="setbacks">
              {(["front", "side", "rear"] as const).map((k) => <SetbackField key={k} label={k === "side" ? "Each side" : k === "front" ? "Front" : "Rear"} mm={r.setbackMm[k]} onMm={(v) => set("setbackMm", { ...r.setbackMm, [k]: v })} testId={`setback-${k}`} />)}
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">Leave blank if you don&apos;t know. Nothing is taken as zero; the footprint stays provisional until these are checked.</p>
            <Check2 label="These come from the approved layout or bye-laws" checked={r.setbackMm.verified} onChange={(v) => set("setbackMm", { ...r.setbackMm, verified: v })} />
          </details>}
          <details className="mt-3 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Project name & saved sheet</summary><Label>Project name (optional)</Label><Input value={r.name} onChange={(e)=>set("name",e.target.value)} placeholder="e.g. Sharma residence" data-testid="project-name" />{p.load && <UploadSheet onLoad={p.load}/>}</details>
        </div>
      );
    }

    case "surroundings": {
      const opts: { v: Neighbour; label: string }[] = [{ v: "house", label: "House" }, { v: "open", label: "Open land" }, { v: "road", label: "Road" }];
      return (
        <div>
          <div className="rounded-xl border border-border bg-background/60 p-2">
            <PlotMap r={r} onCycle={(e) => set(e, cycleNeighbour(e, r[e]) as never)} />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Size or road side wrong?</span>
            <button onClick={() => p.goTo("property")} className="flex items-center gap-1 rounded-md px-2 py-1 text-primary hover:bg-secondary" data-testid="edit-plot-size"><Pencil className="size-3" />Edit size</button>
          </div>
          <Label>Left side</Label><Chips testId="left" value={r.left} onChange={(v) => set("left", v)} options={opts} />
          <Label>Right side</Label><Chips testId="right" value={r.right} onChange={(v) => set("right", v)} options={opts} />
          <Label>Rear</Label><Chips testId="rear" value={r.rear} onChange={(v) => set("rear", v as Rear)} options={[...opts, { v: "garden" as Rear, label: "Garden" }] as { v: Rear; label: string }[]} />
          {(["left", "right", "rear"] as const).some((k) => r[k] === "house") && <>
            <Label>How tall are the neighbouring houses?</Label>
            <div className="space-y-2" data-testid="neighbour-floors">
              {(["left", "right", "rear"] as const).filter((k) => r[k] === "house").map((k) => (
                <div key={k} className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-xs capitalize text-muted-foreground">{k}</span>
                  <Chips testId={`nfloors-${k}`} value={r.nFloors[k] ?? -1} onChange={(v) => set("nFloors", { ...r.nFloors, [k]: v < 0 ? undefined : v })} options={[{ v: 0, label: "Ground" }, { v: 1, label: "G + 1" }, { v: 2, label: "G + 2" }, { v: 3, label: "G + 3" }, { v: 4, label: "G + 4 or more" }, { v: -1, label: "Not sure" }]} />
                </div>
              ))}
            </div>
            <Label>Which neighbours can see into the plot?</Label>
            <Pills testId="overlooks" options={(["left", "right", "rear"] as const).filter((k) => r[k] !== "road").map((k) => k[0].toUpperCase() + k.slice(1))} value={r.overlooks.map((k) => k[0].toUpperCase() + k.slice(1))} onChange={(v) => set("overlooks", v.map((x) => x.toLowerCase() as "left"))} />
          </>}
          {(["left", "right", "rear"] as const).some((k) => r[k] === "open") && <>
            <Label>Could someone build on the open land later?</Label>
            <Chips testId="open-future" value={r.openFuture} onChange={(v) => set("openFuture", v)} options={[{ v: "stays-open", label: "It stays open" }, { v: "may-build", label: "Someone may build" }, { v: "unknown", label: "Not sure" }]} />
          </>}
          <Tip icon={<Sun className="size-4" />} testId="sunlight"><b className="text-foreground">Sunlight and airflow (auto). </b>{daylight(r).text}</Tip>
        </div>
      );
    }

    case "floors": {
      const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
      const summary = floorSummary(toBrief(r));
      return (
        <div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" data-testid="floors">{Array.from({length:MAX_FLOORS},(_,i)=><PictureCard key={i} picture={<FloorArt levels={i+1}/>} title={i===0?"Ground only":floorLabel(i+1)} selected={r.floors===i+1} onClick={()=>set("floors",(i+1) as FloorCount)} testId={`floor-slot-${i+1}`}/>)}</div>
          {multi && <>
            <Label>How are the floors used?</Label>
            <div className="space-y-2">
              <OptionCard testId="use-one-home" title="One home" description="The family lives across all the floors" selected={r.floorUse === "one-home"} onClick={() => set("floorUse", "one-home")} />
              <OptionCard testId="use-flats" title="A flat on each floor" description="Separate homes for family or tenants" selected={r.floorUse === "flats"} onClick={() => set("floorUse", "flats")} />
            </div>
            {flats && <><Label>Ground floor</Label><Chips testId="stilt" value={r.stilt ? "stilt" : "flat"} onChange={(v) => set("stilt", v === "stilt")} options={[{ v: "flat", label: "A flat" }, { v: "stilt", label: "Stilt parking" }]} /></>}
            <Label>Lift</Label>
            <Switch testId="lift" label="A lift beside the stair" hint={r.floors >= 4 ? "Worth it from G + 3" : undefined} checked={r.lift} onChange={(v) => set("lift", v)} />
          </>}
          <ParkingCards r={r} setReq={p.setReq} />
          {r.creating !== "apartment" && <>
            <Label>Basement</Label>
            {parkingLevel(r) === "basement"
              ? <p className="text-xs text-muted-foreground" data-testid="basement-note">The basement holds the cars, the underground water tank and the pump room, with the stair{r.lift && multi ? " and lift" : ""} coming down to it.</p>
              : <Switch testId="basement" label="A basement under the house" hint="For staff quarters, the underground water tank, pump room and storage" checked={!!r.basement} onChange={(v) => set("basement", v)} />}
            {lowerLevel(r) === "basement" && <Switch testId="staff-basement" label="Staff quarters in the basement" hint="A staff room with its own toilet" checked={r.staffAt === "parking"} onChange={(v) => p.setReq(x=>({...x,staffAt:v?"parking":"home",staffToilet:v?"own":x.staffToilet}))} />}
          </>}
          <details className="mt-3 rounded-xl border border-border bg-secondary/50 p-3"><summary className="cursor-pointer text-sm font-semibold">Suggested room distribution</summary><div className="mt-2 space-y-1.5" data-testid="floor-summary">
            {summary.map((f) => <p key={f.level} className="rounded-lg border border-border bg-background/50 px-3 py-2 text-xs"><b className="mr-1.5 font-medium">{f.level}</b><span className="text-muted-foreground">{f.text}</span></p>)}
          </div></details>
        </div>
      );
    }

    case "perfloor": return <FloorPlanner {...p} />;
    case "household": return <Family {...p} />;
    case "understood": return <Understood {...p} />;
    case "spaces": return <Spaces {...p} />;
    case "key": return <KeySpaces {...p} />;

    case "style":
      return (
        <div>
          <Label>Inside</Label>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" data-testid="styles">
            {STYLES.map((s) => (
              <button key={s.id} type="button" onClick={() => set("style", s.id)} aria-pressed={r.style === s.id} data-testid={`style-${s.id}`}
                className={cn("relative min-w-0 rounded-xl border p-2.5 text-left transition-colors", r.style === s.id ? "border-primary bg-primary/10" : "border-border bg-card/60 hover:bg-secondary")}>
                <span className="mb-2 flex h-12 overflow-hidden rounded-lg">{s.swatch.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span>
                <b className="block text-sm">{s.name}</b>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{s.blurb}</span>{r.style===s.id && <Check className="absolute right-2 top-2 size-5 rounded-full bg-primary p-0.5 text-primary-foreground"/>}
              </button>
            ))}
          </div>
          <details className="mt-3 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Exterior & materials</summary><Label>Outside look</Label>
          <Chips testId="facade" value={r.facade} onChange={(v) => set("facade", v)} options={FACADES.map((f) => ({ v: f, label: f }))} />
          <Label>Materials you like on the outside</Label>
          <Pills testId="facade-likes" options={FACADE_LIKES} value={r.facadeLikes} onChange={(v) => set("facadeLikes", v)} />
          <Label>Main flooring</Label>
          <Chips testId="flooring" value={r.flooring} onChange={(v) => set("flooring", v)} options={FLOORING.map((f) => ({ v: f, label: f }))} /></details>
        </div>
      );

    case "connections": return <Connections r={r} set={set} gen={p.gen} />;

    case "vastu":
      return (
        <div>
          <Label>Vastu preference</Label><div className="grid grid-cols-2 gap-2">
            {(Object.keys(VASTU) as VastuLevel[]).map((k) => <OptionCard key={k} testId={`vastu-${k}`} title={VASTU[k].label} description={VASTU[k].sub} selected={r.vastu === k} onClick={() => set("vastu", k)} />)}
          </div>
          {r.vastu !== "none" && <>
            <Label>Any specific Vastu notes? (optional)</Label>
            <textarea value={r.vastuNotes} maxLength={200} onChange={(e) => set("vastuNotes", e.target.value)} rows={2} data-testid="vastu-notes" placeholder="e.g. main door in the north-east, kitchen in the south-east"
              className="w-full rounded-lg border border-input bg-background p-3 text-sm" />
            <p className="text-right text-[11px] tabular-nums text-muted-foreground">{r.vastuNotes.length}/200</p>
          </>}
          <Label>Also important to you</Label>
          <Pills testId="prefs" options={PREFS} value={r.prefs} onChange={(v) => set("prefs", v)} />
        </div>
      );

    case "budget": return <Budget {...p} />;
    case "check": return <CheckStep {...p} />;
    case "review": return <Review {...p} />;
  }
}

function FeetField({ label, mm, onMm, testId }: { label: string; mm: number; onMm: (mm: number) => void; testId: string }) {
  const [v, setV] = React.useState(String(+(mm / MM_PER_FT).toFixed(2)));
  React.useEffect(()=>setV(current=>Math.abs(Number(current)*MM_PER_FT-mm)<1?current:String(+(mm/MM_PER_FT).toFixed(2))),[mm]);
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

/** A setback in feet that may be left blank (not known yet). */
function SetbackField({ label, mm, onMm, testId }: { label: string; mm: number | null; onMm: (mm: number | null) => void; testId: string }) {
  const [v, setV] = React.useState(mm === null ? "" : String(+(mm / MM_PER_FT).toFixed(1)));
  const n = Number(v), bad = v.trim() !== "" && (!Number.isFinite(n) || n < 0 || n > 40);
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      <span className={cn("flex h-10 items-center rounded-lg border bg-background pr-2", bad ? "border-destructive" : "border-input")}>
        <input data-testid={testId} inputMode="decimal" value={v} placeholder="Not known" onChange={(e) => { setV(e.target.value); const x = Number(e.target.value); if (e.target.value.trim() === "") onMm(null); else if (Number.isFinite(x) && x >= 0 && x <= 40) onMm(Math.round(x * MM_PER_FT)); }}
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 font-mono text-sm outline-none placeholder:font-sans placeholder:text-xs" aria-label={`${label} setback in feet`} />
        <span className="text-xs text-muted-foreground">ft</span>
      </span>
    </label>
  );
}

/** Where the cars go, each choice tried on this plot with a full plan: porch in front, stilt or basement.
 *  Cards: https://21st.dev/@shadcn/components/card (rebuilt with the project's tokens). */
function ParkingCards({ r, setReq }: { r: Requirements; setReq: BodyProps["setReq"] }) {
  const brief = toBrief(r);
  const key = JSON.stringify({ ...brief, parkingAt: undefined });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opts = React.useMemo(() => r.creating==="new-house" ? ([{at:"ground",label:"Ground / porch",note:"Parking at ground level"},{at:"stilt",label:"Stilt parking",note:"Parking below the home"},{at:"basement",label:"Basement",note:"Underground parking"}] as const).map(o=>({...o,ok:true,cars:r.parking==="two-cars"?2:1,floors:r.floors,cost:"Gemini will check the layout"})) : parkingOptions({ ...brief, parkingAt: r.parkingAt }), [key, r.parkingAt,r.creating,r.floors,r.parking]);
  if (r.creating === "apartment") return null;
  const cars = r.parking === "car" || r.parking === "two-cars";
  return (
    <>
      <Label>How many vehicles need space?</Label>
      <Chips testId="vehicle-count" value={r.parking} onChange={v=>setReq(x=>chooseParking(x,v))} options={[{v:"none",label:"None"},{v:"bike",label:"Bike"},{v:"car",label:"1 car"},{v:"two-cars",label:"2 cars"}]}/>
      {cars && <Label>Where should the cars go?</Label>}
      <div className={cars?"grid gap-2 sm:grid-cols-3":"hidden"} data-testid="parking-at">
        {opts.map((o) => {
          const on = cars && r.parkingAt === o.at;
          return (
            <button key={o.at} type="button" onClick={() => setReq((x) => clampReq(setParkingAt(x, o.at)))} aria-pressed={on} data-testid={`parking-at-${o.at}`}
              className={cn("min-w-0 rounded-xl border p-3 text-left transition-colors", on ? "border-primary bg-primary/10" : "border-border bg-card/60 hover:bg-secondary")}>
              <span className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-sm">{o.label}</b>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium", o.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-200")}>{r.creating==="new-house"?"Preference":o.ok ? `About ${o.cars} car${o.cars === 1 ? "" : "s"}` : "Doesn't fit"}</span>
              </span>
              <span className="mt-1.5 block text-[11px] leading-snug text-muted-foreground">{o.note}</span>
              <span className="mt-1.5 block text-[11px] font-medium text-foreground/80">{o.cost}{o.floors !== r.floors ? `, ${floorLabel(o.floors)}` : ""}</span>
            </button>
          );
        })}
      </div>
      {!cars && <p className="text-[11px] text-muted-foreground">No car bay will be added. You can still include a service basement.</p>}
    </>
  );
}

/** The last look before the brief: conflicts first, then missing facts, then what a professional must check.
 *  One accordion row per check, closed to start, one open at a time.
 *  Accordion: https://21st.dev/@shadcn/components/accordion */
function CheckStep({ req: r, setReq, goTo, gen }: BodyProps) {
  const issues = React.useMemo(() => reviewIssues(r, r.creating==="new-house"?null:gen).filter(i=>!i.answer && !i.id.startsWith("re-") && i.kind!=="verify" && (i.blocks || i.kind==="conflict") && !(i.id==="staff-toilet" && !r.staffAt)), [r, gen]);
  const [open, setOpen] = React.useState<string | null>(null);
  const st = readiness(issues);
  const pick = (i: Issue, c: Issue["choices"][number]) => {
    if (c.goTo) { goTo(c.goTo); return; }
    setReq((x) => clampReq(resolveIssue(x, i, c)));
    setOpen(null);
  };
  if(!issues.length)return null;
  const KIND = { conflict: ["Choose", "bg-red-500/15 text-red-200"], missing: ["Not known yet", "bg-amber-500/15 text-amber-200"], verify: ["To verify", "bg-sky-500/15 text-sky-200"] } as const;
  return (
    <div data-testid="check-step">
      <div className={cn("mb-3 rounded-lg px-3 py-2 text-xs", st.ready ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-200")} data-testid="check-summary" data-ready={st.ready}>
        {issues.length===1?"One choice affects your layout":issues.length+" choices affect your layout"}
      </div>
      <div className="space-y-2">
        {issues.map((i) => {
          const on = (open??issues[0]?.id) === i.id;
          const done = !!i.answer;
          return (
            <div key={i.id} className={cn("overflow-hidden rounded-xl border bg-card/60", on ? "border-primary/60" : "border-border")} data-testid={`check-${i.id}`} data-kind={i.kind}>
              <button type="button" onClick={() => setOpen(on ? "" : i.id)} aria-expanded={on} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", done ? "bg-emerald-500/15 text-emerald-400" : "bg-secondary text-muted-foreground")}>{done ? <Check className="size-3" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{i.title}</span>
                  <span className="block text-xs text-muted-foreground">{done ? (i.answer === "later" ? "To confirm later" : i.answer) : i.question}</span>
                </span>
                <span className={cn("hidden shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium sm:inline", KIND[i.kind][1])}>{KIND[i.kind][0]}</span>
                <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} />
              </button>
              {on && (
                <div className="space-y-2 border-t border-border p-3">

                  <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Why this matters</summary>{i.why}</details>

                  <div className="space-y-1.5 pt-1">
                    {i.choices.map((c) => (
                      <button key={c.id} type="button" onClick={() => pick(i, c)} data-testid={`check-${i.id}-${c.id}`}
                        className={cn("flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs", i.answer === c.label || (i.answer === "later" && c.id === "later") ? "border-primary bg-primary/10" : "border-border bg-background/60 hover:border-primary/60")}>
                        <span className="flex-1">{c.label}</span>{c.goTo && <Pencil className="size-3 text-muted-foreground" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ family
function Family({ req: r, set, setReq }: BodyProps) {
  const h = household(r);
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  const upd = (id: string, patch: Partial<Requirements["members"][number]>) => set("members", r.members.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const add = (k: MemberKind) => {
    const same = r.members.filter((m) => m.kind === k).length;
    const label = k === "couple" ? (same ? `Brother ${same}'s family` : "You and spouse") : same ? `${MEMBER_KINDS[k].label} ${same + 1}` : MEMBER_KINDS[k].label;
    setReq((x) => ({ ...x, members: [...x.members, newMember(k, label)], needs: k === "elders" || k === "grandparent" ? { ...x.needs, elderly: true } : k === "child" ? { ...x.needs, childSafety: x.needs.childSafety } : x.needs }));
  };
  const beds = suggestedBedrooms(r);
  // the count is theirs only once they set it, or laid out bedrooms floor by floor
  const chosen = r.floorPlan ? r.floorPlan.reduce((t, f) => t + f.beds, 0) : r.touched.includes("bedrooms") ? r.bedrooms : 0;
  const needs: [keyof Requirements["needs"], string, string][] = [
    ["elderly", "Elderly friendly", "Grab bars, anti-skid floors, easy stairs"],
    ["childSafety", "Child safety", "Window grills, stair gates, safe sockets"],
    ["wheelchair", "Wheelchair access", "Wide doors, a ramp, step-free ground floor"],
    ["wfh", "Work from home", "A quiet study with good light"],
  ];
  return (
    <div>
      <div className="space-y-2" data-testid="members">
        {r.members.map(m=>{
          const elder=m.kind==="elders"||m.kind==="grandparent";
          return <div key={m.id} data-testid={`member-${m.kind}`} className="rounded-xl border border-border bg-card/70 p-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-14 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-secondary"><Avatar kind={m.kind}/></span>
              <div className="min-w-0 flex-1"><input value={m.label} onChange={e=>upd(m.id,{label:e.target.value})} aria-label="Who" className="w-full truncate rounded bg-transparent text-sm font-semibold outline-none focus:bg-secondary"/><button type="button" className="mt-1 min-h-7 text-xs text-muted-foreground underline underline-offset-2" aria-label={`Remove ${m.label}`} onClick={()=>set("members",r.members.filter(x=>x.id!==m.id))}>Remove</button></div>
              <div className="flex shrink-0 items-center gap-1 rounded-lg bg-secondary p-0.5">
                <button type="button" aria-label={`Fewer in ${m.label}`} disabled={m.people<=1} onClick={()=>upd(m.id,{people:m.people-1})} className="grid size-10 place-items-center rounded-md hover:bg-card disabled:opacity-30"><Minus className="size-4"/></button>
                <span className="w-5 text-center text-base font-semibold tabular-nums">{m.people}</span>
                <button type="button" aria-label={`More in ${m.label}`} disabled={m.people>=8} onClick={()=>upd(m.id,{people:m.people+1})} className="grid size-10 place-items-center rounded-md hover:bg-card disabled:opacity-30"><Plus className="size-4"/></button>
              </div>
            </div>
            {elder && !flats && <button type="button" aria-pressed={!!m.groundFloor} data-testid="elders-ground" onClick={()=>upd(m.id,{groundFloor:!m.groundFloor})} className="mt-2 flex min-h-10 w-full items-center justify-between rounded-lg border border-border px-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10">Bedroom on ground floor <span>{m.groundFloor?<Check className="size-4 text-primary"/>:<Plus className="size-4"/>}</span></button>}
          </div>;
        })}
      </div>
      <Label>Add family members</Label>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="member-kinds">
        {(["elders","child","couple","grandparent","man","woman","help"] as MemberKind[]).map(k=><button type="button" onClick={()=>add(k)} key={k} data-testid={`add-${k}`} className="relative flex min-h-20 flex-col items-center justify-center rounded-xl border border-border bg-card/70 px-1.5 py-2 text-center hover:border-primary">
          <span className="h-10 w-14"><Avatar kind={k}/></span><span className="text-xs font-semibold">{MEMBER_KINDS[k].label}</span><Plus className="absolute right-1.5 top-1.5 size-4 text-primary"/>
        </button>)}
      </div>
      <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-card/60 px-3.5 py-2.5">
        <span><span className="block text-sm font-medium">Total people living together</span><span className="block text-[11px] text-muted-foreground">{h.type}{h.help ? `, plus ${h.help} live-in help` : ""}</span></span>
        <span className="text-xl font-semibold tabular-nums" data-testid="total-people">{h.total}</span>
      </div>
      {chosen && beds !== chosen && (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-sm" data-testid="bed-suggestion">
          <span>Your family needs about <b>{beds} bedrooms</b>{flats ? " per flat" : ""}. You chose {chosen}{r.floorPlan ? " across your floors" : ""}.</span>
          {!r.floorPlan && <Button size="sm" variant="outline" onClick={() => set("bedrooms", beds)} data-testid="use-beds">Use {beds}</Button>}
        </div>
      )}
      {!chosen && r.members.length > 0 && (
        <p className="mt-2 rounded-xl border border-border bg-card/60 px-3.5 py-2.5 text-sm text-muted-foreground" data-testid="bed-suggestion" data-auto="true">
          I&apos;ll plan <b className="text-foreground">{r.bedrooms} bedroom{r.bedrooms === 1 ? "" : "s"}</b>{flats ? " per flat" : ""} for your family. You can choose where each one goes and change the count when you plan the floors.
        </p>
      )}

      <Label>Any special needs?</Label>
      <div className="grid gap-2 sm:grid-cols-2" data-testid="needs">
        {needs.map(([k, l, hint]) => <Switch key={k} testId={`need-${k}`} label={l} hint={hint} checked={r.needs[k]} onChange={(v) => set("needs", { ...r.needs, [k]: v })} />)}
      </div>
      {(h.elders > 0 || r.needs.elderly || r.needs.wheelchair) && <>
        <Label>To make the home easy for the elders</Label>
        <Pills testId="access" options={ACCESS.map((a) => a[1])} value={ACCESS.filter((a) => r.access[a[0]]).map((a) => a[1])}
          onChange={(v) => set("access", { ...r.access, set: true, ...Object.fromEntries(ACCESS.map((a) => [a[0], v.includes(a[1])])) })} />
      </>}
      {h.help > 0 && <>
        <Label>A toilet for the live-in help</Label>
        <Chips testId="staff-toilet" value={r.staffToilet} onChange={(v) => set("staffToilet", v)} options={[{ v: "own", label: "Their own toilet" }, { v: "shared", label: "Share a common one" }, { v: "undecided", label: "Not decided" }]} />
      </>}
      <Label>Guests staying over</Label>
      <Chips testId="guests" value={r.guests} onChange={(v) => set("guests", v)} options={[{ v: "often", label: "Often" }, { v: "sometimes", label: "Sometimes" }, { v: "rarely", label: "Rarely" }]} />
      <Label>Pets</Label>
      <Switch testId="pets" label="We have pets" checked={r.pets} onChange={(v) => set("pets", v)} />
    </div>
  );
}

const ACCESS: [Exclude<keyof Requirements["access"], "set">, string][] = [["stepFree", "Step-free entry"], ["grabBars", "Grab bars"], ["wideDoors", "Wide doors"], ["seatShower", "Shower seat"], ["nightLights", "Night lights"]];

function Understood({ req: r, goTo }: BodyProps) {
  const h = household(r);
  const rows: [string, string, string][] = [
    ["Project", `${CREATING[r.creating].label}${r.name.trim() ? `, ${r.name.trim()}` : ""}`, "creating"],
    ["Plot", `${Math.round(r.plotW / MM_PER_FT)} × ${Math.round(r.plotD / MM_PER_FT)} ft, road on the ${({ n: "North", s: "South", e: "East", w: "West" } as const)[r.facing]} side, ${r.city}`, "property"],
    ["Around it", `Left ${r.left === "house" ? "house" : r.left}, right ${r.right === "house" ? "house" : r.right}, rear ${r.rear}`, "surroundings"],
    ["Floors", `${floorLabel(r.floors)}${r.floors > 1 ? (r.floorUse === "flats" ? ", a flat on each floor" : ", one home") : ""}${r.lift && r.floors > 1 ? ", with a lift" : ""}`, "floors"],
    ["Family", `${h.type}, ${h.total} ${h.total === 1 ? "person" : "people"}: ${r.members.map((m) => m.label).join(", ") || "nobody added"}`, "household"],
    ["Bedrooms", `${r.bedrooms}${r.floors > 1 && r.floorUse === "flats" ? " per flat" : ""}, ${r.bathrooms} bathrooms`, r.floors > 1 && r.floorUse === "flats" ? "key" : "perfloor"],
  ];
  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-card/60" data-testid="understood">
      {rows.map(([k, v, step]) => (
        <div key={k} className="flex items-start gap-3 px-3.5 py-3">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-400"><Check className="size-3" strokeWidth={3} /></span>
          <span className="min-w-0 flex-1"><span className="block text-[11px] uppercase tracking-wider text-muted-foreground">{k}</span><span className="block text-sm">{v}</span></span>
          <button aria-label={`Edit ${k}`} onClick={() => goTo(step)} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" data-testid={`understood-edit-${step}`}><Pencil className="size-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ what goes on each floor
// Picture grid per floor, after the "Select the spaces you need" layout the client sent.
// Accordion rows: https://21st.dev/@shadcn/components/accordion
type SpaceCard = { k: SpaceKey; art: ArtKind; title: string; sub?: string };
const GROUND_CARDS: SpaceCard[] = [
  { k: "living", art: "living", title: "Living" }, { k: "drawing", art: "drawing", title: "Drawing", sub: "Formal, for guests" },
  { k: "kitchen", art: "kitchen-open", title: "Kitchen" }, { k: "dining", art: "dining", title: "Dining" },
  { k: "puja", art: "mandir", title: "Mandir" }, { k: "parking", art: "parking", title: "Parking" },
  { k: "sitout", art: "sitout", title: "Sit-out", sub: "At the entrance" }, { k: "garden", art: "garden", title: "Garden" },
  { k: "utility", art: "utility", title: "Utility", sub: "Washing and drying" }, { k: "study", art: "study", title: "Study" },
  { k: "lounge", art: "lounge", title: "Family lounge" }, { k: "store", art: "store", title: "Store" }, { k: "gym", art: "gym", title: "Home gym" },
];
const UPPER_CARDS: SpaceCard[] = [
  { k: "lounge", art: "lounge", title: "Family lounge" }, { k: "hall", art: "living-double", title: "Hall", sub: "Large, for gatherings" },
  { k: "living", art: "living", title: "Living" }, { k: "drawing", art: "drawing", title: "Drawing" },
  { k: "kitchen", art: "kitchen-closed", title: "Kitchen", sub: "A second kitchen" }, { k: "dining", art: "dining", title: "Dining" },
  { k: "puja", art: "mandir", title: "Mandir" }, { k: "study", art: "study", title: "Study" }, { k: "gym", art: "gym", title: "Home gym" },
  { k: "utility", art: "utility", title: "Utility" }, { k: "store", art: "store", title: "Store" },
  { k: "garden", art: "garden", title: "Garden", sub: "Open and planted, on this floor" },
  { k: "terrace", art: "garden", title: "Terrace garden", sub: "Open, with planters" },
];
const MAX_PER_FLOOR = 4;

/** Bedroom kinds with their picture and what is usually wanted with them. */
const BED_CHOICES: { t: BedType; art: ArtKind; sub: string; attached: boolean; dressing: boolean }[] = [
  { t: "master", art: "bedroom-master", sub: "King bed, attached bath and dressing", attached: true, dressing: true },
  { t: "parents", art: "bedroom-parents", sub: "Attached bath, no steps", attached: true, dressing: false },
  { t: "kids", art: "bedroom-kids", sub: "Room to play and study", attached: false, dressing: false },
  { t: "guest", art: "bedroom-guest", sub: "For visitors who stay over", attached: true, dressing: false },
  { t: "bedroom", art: "bedroom", sub: "A regular bedroom", attached: false, dressing: false },
];
const BED_ART = Object.fromEntries(BED_CHOICES.map((c) => [c.t, c.art])) as Record<BedType, ArtKind>;

/** A small building with this floor lit up. */


/** A yes/no pill that sits on a bedroom card. */
function Toggle({ on, onClick, icon: Icon, label, testId }: { on: boolean; onClick: () => void; icon: React.ElementType; label: string; testId: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} data-testid={testId}
      className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors", on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
      {on ? <Check className="size-3" strokeWidth={3} /> : <Icon className="size-3" />}{label}
    </button>
  );
}

/** Spaces the client names themselves for one floor, shown as chips they can take off. */
function OwnSpaces({ names, onChange, testId }: { names: string[]; onChange: (n: string[]) => void; testId: string }) {
  const [text, setText] = React.useState("");
  const add = () => { const n = text.trim().replace(/\s+/g, " "); if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase())) onChange([...names, n.charAt(0).toUpperCase() + n.slice(1)]); setText(""); };
  return (
    <div data-testid={testId}>
      {!!names.length && (
        <div className="mb-2 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" data-testid={`${testId}-list`}>
          {names.map((n) => (
            <span key={n} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-primary/50 bg-primary/10 py-1 pl-3 pr-1.5 text-xs">
              {n}<button type="button" aria-label={`Remove ${n}`} onClick={() => onChange(names.filter((x) => x !== n))} className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"><X className="size-3" /></button>
            </span>
          ))}
        </div>
      )}
      <div className="flex max-w-md gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="e.g. Terrace garden, bar, music room" className="h-9 text-sm" data-testid={`${testId}-input`} maxLength={40} />
        <Button type="button" size="sm" variant="outline" onClick={add} disabled={!text.trim()} data-testid={`${testId}-add`}>Add</Button>
      </div>
    </div>
  );
}

function BedroomCard({ name, spec, onChange, onRemove, testId }: { name: string; spec: BedSpec; onChange: (b: BedSpec) => void; onRemove: () => void; testId: string }) {
  return (
    <div className="flex overflow-hidden rounded-xl border border-border bg-background/50" data-testid={testId}>
      <span className="relative w-24 shrink-0 bg-secondary sm:w-28"><RoomArt kind={BED_ART[spec.type]} className="absolute inset-0" /></span>
      <div className="min-w-0 flex-1 p-2.5">
        <div className="flex items-start gap-2">
          <b className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</b>
          <button type="button" aria-label={`Remove ${name}`} onClick={onRemove} className="-mr-1 -mt-1 rounded p-1 text-muted-foreground hover:text-foreground" data-testid={`${testId}-remove`}><X className="size-3.5" /></button>
        </div>
        <div className="mt-1.5 flex flex-nowrap gap-1 overflow-x-auto [scrollbar-width:none]" data-testid={`${testId}-type`}>
          {BED_CHOICES.map((c) => (
            <button key={c.t} type="button" onClick={() => onChange({ ...spec, type: c.t })} aria-pressed={spec.type === c.t}
              className={cn("shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px]", spec.type === c.t ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground")}>
              {BED_TYPES[c.t].label.replace(" bedroom", "")}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none]">
          <Toggle on={spec.attached} onClick={() => onChange({ ...spec, attached: !spec.attached })} icon={Bath} label="Attached bath" testId={`${testId}-attached`} />
          <Toggle on={spec.dressing} onClick={() => onChange({ ...spec, dressing: !spec.dressing })} icon={Shirt} label="Dressing or walk-in" testId={`${testId}-dressing`} />
          <Toggle on={!!spec.balcony} onClick={() => onChange({ ...spec, balcony: !spec.balcony })} icon={Sun} label="Balcony" testId={`${testId}-balcony`} />
          <Toggle on={!!spec.study} onClick={() => onChange({ ...spec, study: !spec.study })} icon={BookOpen} label="Study table" testId={`${testId}-study`} />
        </div>
      </div>
    </div>
  );
}

/** Asked while adding a bedroom: which kind (picture cards, like the room types), then attached bath and dressing. */
function AddBedroom({ onAdd, onCancel, testId }: { onAdd: (b: BedSpec) => void; onCancel: () => void; testId: string }) {
  const [b, setB] = React.useState<BedSpec>({ type: "bedroom", attached: false, dressing: false });
  const yes = [{ v: "yes", label: "Yes" }, { v: "no", label: "No" }];
  return (
    <div className="mt-3 rounded-xl border border-primary/40 bg-primary/5 p-3 sm:p-4" data-testid={testId}>
      <p className="text-sm font-semibold">What kind of bedroom?</p>
      <div className="mt-2 flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {BED_CHOICES.map((c) => (
          <div key={c.t} className="w-36 shrink-0 sm:w-44">
            <PictureCard testId={`${testId}-${c.t}`} picture={<RoomArt kind={c.art} />} title={BED_TYPES[c.t].label} sub={c.sub} selected={b.type === c.t} onClick={() => setB({ type: c.t, attached: c.attached, dressing: c.dressing })} />
          </div>
        ))}
      </div>
      <div className="mt-3 grid gap-3 @md:grid-cols-2">
        <div><p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><Bath className="size-4 text-muted-foreground" />Attached bathroom?</p><Chips testId={`${testId}-attached`} value={b.attached ? "yes" : "no"} onChange={(v) => setB({ ...b, attached: v === "yes" })} options={yes} /></div>
        <div><p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><Shirt className="size-4 text-muted-foreground" />Dressing area?</p><Chips testId={`${testId}-dressing`} value={b.dressing ? "yes" : "no"} onChange={(v) => setB({ ...b, dressing: v === "yes" })} options={yes} /></div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" onClick={() => onAdd(b)} data-testid={`${testId}-add`}><Plus className="size-4" />Add bedroom</Button>
      </div>
    </div>
  );
}

const Section = ({ icon: Icon, title, note, children }: { icon: React.ElementType; title: string; note?: string; children: React.ReactNode }) => (
  <section>
    <div className="mb-2 flex items-baseline gap-2">
      <Icon className="size-4 shrink-0 translate-y-0.5 text-primary" />
      <h4 className="text-sm font-semibold">{title}</h4>
      {note && <span className="text-[11px] text-muted-foreground">{note}</span>}
    </div>
    {children}
  </section>
);

/** Whether the house fits, floor by floor, and what to change when it doesn't. Every suggestion was generated
 *  and checked before it is shown, so one tap makes the plan fit. */
const SQFT = 10.7639;
const sqft = (m2: number) => Math.round(m2 * SQFT);

/** Each room that comes out smaller than usual: its usual size, the size it gets, and the drop, floor by floor, with each floor's total. */
function SizeTable({ rows, testId }: { rows: NonNullable<GenReport["shrunk"]>; testId: string }) {
  const floors = [...new Set(rows.map((x) => x.li))];
  return (
    <div className="space-y-2" data-testid={testId}>
      {floors.map((li) => {
        const here = rows.filter((x) => x.li === li);
        const lost = here.reduce((t, x) => t + sqft(x.usual) - sqft(x.now), 0);
        return (
          <div key={li} className="overflow-x-auto rounded-lg border border-border/60">
            <p className="bg-background/40 px-2.5 py-1 text-[11px] font-semibold text-foreground">{levelName(li)}</p>
            <table className="w-full text-[11px]">
              <thead><tr className="text-muted-foreground"><th className="px-2.5 py-1 text-left font-normal">Room</th><th className="px-1 py-1 text-right font-normal">Usual</th><th className="px-1 py-1 text-right font-normal">Now</th><th className="px-2.5 py-1 text-right font-normal">Smaller by</th></tr></thead>
              <tbody>
                {here.map((x) => (
                  <tr key={x.name} className="border-t border-border/40">
                    <td className="px-2.5 py-1 text-foreground">{x.name}</td>
                    <td className="px-1 py-1 text-right tabular-nums">{sqft(x.usual)}</td>
                    <td className="px-1 py-1 text-right tabular-nums">{sqft(x.now)}</td>
                    <td className="px-2.5 py-1 text-right tabular-nums text-amber-200">{sqft(x.usual) - sqft(x.now)} sq ft</td>
                  </tr>
                ))}
                <tr className="border-t border-border/60 font-semibold text-foreground" data-testid={`${testId}-total-${li}`}>
                  <td className="px-2.5 py-1">Total on this floor</td>
                  <td className="px-1 py-1 text-right tabular-nums">{here.reduce((t, x) => t + sqft(x.usual), 0)}</td>
                  <td className="px-1 py-1 text-right tabular-nums">{here.reduce((t, x) => t + sqft(x.now), 0)}</td>
                  <td className="px-2.5 py-1 text-right tabular-nums text-amber-200">{lost} sq ft</td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="text-[11px] text-muted-foreground">Sizes in sq ft. Every room stays above the legal minimum (NBC 2016).</p>
    </div>
  );
}

/** Rooms made narrower than usual to fit, floor by floor: each room's size now, its area, and how its narrowest
 *  side compares with the usual one for that kind of room. */
function NarrowTable({ rows, testId }: { rows: NonNullable<GenReport["narrow"]>; testId: string }) {
  const floors = [...new Set(rows.map((x) => x.li))];
  return (
    <div className="space-y-2" data-testid={testId}>
      {floors.map((li) => {
        const here = rows.filter((x) => x.li === li);
        return (
          <div key={li} className="overflow-x-auto rounded-lg border border-border/60">
            <p className="flex items-center justify-between bg-background/40 px-2.5 py-1 text-[11px] font-semibold text-foreground"><span>{levelName(li)}</span><span className="font-normal text-muted-foreground">{here.length === 1 ? "1 room" : `${here.length} rooms`}</span></p>
            <table className="w-full text-[11px]">
              <thead><tr className="text-muted-foreground"><th className="px-2.5 py-1 text-left font-normal">Room</th><th className="px-1 py-1 text-right font-normal">Size now</th><th className="px-1 py-1 text-right font-normal">Area</th><th className="px-2.5 py-1 text-right font-normal">Narrow side, usual</th></tr></thead>
              <tbody>
                {here.map((x) => (
                  <tr key={x.name} className="border-t border-border/40">
                    <td className="px-2.5 py-1 text-foreground">{x.name}</td>
                    <td className="whitespace-nowrap px-1 py-1 text-right tabular-nums">{formatFtIn(x.w)} × {formatFtIn(x.h)}</td>
                    <td className="whitespace-nowrap px-1 py-1 text-right tabular-nums">{sqft((x.w * x.h) / 1e6)} sq ft</td>
                    <td className="whitespace-nowrap px-2.5 py-1 text-right tabular-nums"><span className="text-amber-200">{formatFtIn(Math.min(x.w, x.h))}</span><span className="text-muted-foreground">, {formatFtIn(x.usualSide)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="text-[11px] text-muted-foreground">Every room stays above the legal minimum (NBC 2016).</p>
    </div>
  );
}

function FitPanel({ r, gen, setReq, ok, testId = "floor-fit" }: { r: Requirements; gen: Generated; setReq: BodyProps["setReq"]; ok: string; testId?: string }) {
  const fits = gen.plans.length > 0 && gen.report.ok;
  const smaller = gen.report.smaller ?? [];
  const shrunk = gen.report.shrunk ?? [];
  const errors = gen.report.errors.filter((e) => !e.startsWith("These would make it fit"));
  const fixes = gen.report.fixes ?? [];
  const advice = gen.report.advice ?? [];
  const apply = (fix: Fix) => setReq((x) => clampReq(applyFix(x, fix)));
  const fixButton = (f: { label: string; fix: Fix }, i: number, id: string) => (
    <button key={f.label} type="button" onClick={() => apply(f.fix)} data-testid={`${id}-${i}`}
      className="flex w-full items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-left text-xs text-foreground hover:border-primary/60">
      <Wand2 className="size-3.5 shrink-0 text-primary" /><span className="flex-1">{f.label}</span>
    </button>
  );
  // The house fits, but one wish from the brief isn't met yet: say so plainly and offer the fixes, each already checked to fit.
  if (fits && advice.length) return (
    <div className="mb-3 space-y-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-100" data-testid={testId} data-fits="true" data-advice="true">
      <p className="text-emerald-300">✓ Everything fits on the plot{shrunk.length || smaller.length ? `, with ${(shrunk.length || smaller.length) === 1 ? "one room" : `${shrunk.length || smaller.length} rooms`} smaller than usual` : ""}.</p>
      {advice.map((a, ai) => (
        <div key={a.label} className="space-y-1.5" data-testid={`${testId}-advice-${ai}`}>
          <p className="font-semibold text-amber-200">One thing to decide: {a.label.charAt(0).toLowerCase() + a.label.slice(1)}.</p>
          <p className="text-amber-100/80">{a.detail}</p>
          {a.id === "smaller" && !!shrunk.length && (
            <details className="group rounded-lg bg-background/30 px-2.5 py-1.5" data-testid={`${testId}-sizes`}>
              <summary className="flex cursor-pointer list-none items-center gap-2 text-amber-100"><span className="flex-1">See each room&apos;s size, before and after</span><ChevronDown className="size-3.5 shrink-0 transition-transform group-open:rotate-180" /></summary>
              <div className="mt-2"><SizeTable rows={shrunk} testId={`${testId}-size-table`} /></div>
            </details>
          )}
          <div className="space-y-1.5">{a.fixes.map((f, i) => fixButton(f, i, `${testId}-advice-${ai}-fix`))}</div>
        </div>
      ))}
    </div>
  );
  if (fits && !smaller.length && !shrunk.length) return <div className="mb-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300" data-testid={testId} data-fits="true">✓ {ok}</div>;
  // smaller rooms the client has applied (or chose floor by floor): say by how much, room by room
  if (fits) {
    const n = shrunk.length || smaller.length;
    const lost = shrunk.reduce((t, x) => t + sqft(x.usual) - sqft(x.now), 0);
    return (
      <details className="group mb-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200" data-testid={testId} data-fits="true" data-smaller="true">
        <summary className="flex cursor-pointer list-none items-start gap-2">
          <span className="flex-1">✓ Everything fits, with {n === 1 ? "one room" : `${n} rooms`} smaller than usual{lost ? ` (${lost} sq ft less in all)` : ""}. Every room stays above the legal minimum.</span>
          <ChevronDown className="mt-0.5 size-3.5 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2">{shrunk.length ? <SizeTable rows={shrunk} testId={`${testId}-size-table`} /> : gen.report.narrow?.length ? <NarrowTable rows={gen.report.narrow} testId={`${testId}-smaller`} /> : <ul className="list-disc space-y-0.5 pl-4 text-emerald-100/80" data-testid={`${testId}-smaller`}>{smaller.map((x) => <li key={x}>{x}</li>)}</ul>}</div>
        {r.smallerOk && <button type="button" onClick={() => setReq((x) => ({ ...x, smallerOk: false }))} className="mt-2 text-[11px] text-muted-foreground underline" data-testid={`${testId}-undo-smaller`}>Ask me again before making rooms smaller</button>}
      </details>
    );
  }
  const failed = gen.report.checks.filter((c) => !c.ok && !c.soft);
  const full = (gen.report.floorFit ?? []).flatMap((f, li) => (f === "full" ? [li] : []));
  return (
    <div className="mb-3 space-y-2 rounded-lg bg-red-500/10 p-3 text-xs text-red-200" data-testid={testId} data-fits="false">
      <p className="font-semibold" data-testid={`${testId}-head`}>{!full.length && !errors.length && failed.length ? "Every floor fits, but one check on the drawing failed. The architect can fix it on the drawing." : "This doesn't fit on the plot yet."}</p>
      {errors.map((e) => <p key={e}>{e}</p>)}
      {!errors.length && failed.map((c) => <p key={c.label}>{c.label}: {c.detail}.</p>)}
      {!!fixes.length && <>
        <p className="pt-1 font-medium text-foreground">Any one of these makes it fit. Tap to apply it:</p>
        <div className="space-y-1.5" data-testid={`${testId}-fixes`}>
          {fixes.map((f, i) => fixButton(f, i, `${testId}-fix`))}
        </div>
      </>}
      {!fixes.length && (full.length
        ? <p className="text-muted-foreground">Open {full.map((li) => levelName(li).toLowerCase()).join(" and ")} and take a room off it, or move a room to a floor marked Fits.</p>
        : <p className="text-muted-foreground">Try one floor more, a bigger plot, or fewer bedrooms on the Floors screen.</p>)}
    </div>
  );
}

/** Room sizes on one floor: make them about 15% smaller (never below the legal minimum). Before applying, it shows
 *  each room's usual size, the smaller size and the drop, with the floor's total, and whether the house then fits. */
function FloorSizes({ r, li, gen, compact, fit, onApply }: { r: Requirements; li: number; gen: Generated; compact: boolean; fit?: "ok" | "tight" | "full"; onApply: (on: boolean) => void }) {
  const [look, setLook] = React.useState(false);
  const preview = React.useMemo(() => {
    if (compact || !look) return null;
    const next = applyFix(r, { kind: "compact", li, on: true });
    return generateHome({ ...toBrief(next), quick: true });
  }, [r, li, compact, look]);
  const rows = (compact ? gen.report.shrunk : preview?.report.shrunk)?.filter((x) => x.li === li) ?? [];
  const fitsThen = !!preview && preview.plans.length > 0 && preview.report.ok;
  const tid = `floor-${li}-sizes`;
  return (
    <Section icon={Minus} title="Room sizes" note={compact ? "Smaller than usual on this floor" : fit === "full" ? "This floor is too full at the usual sizes" : "Usual sizes"}>
      {compact ? (
        <div className="space-y-2" data-testid={tid} data-compact="true">
          <p className="text-xs text-muted-foreground">The rooms on this floor are planned about 15% smaller, and every room stays above the legal minimum.</p>
          {rows.length ? <SizeTable rows={rows} testId={`${tid}-table`} /> : <p className="text-xs text-muted-foreground">No room here needed to shrink.</p>}
          <button type="button" onClick={() => onApply(false)} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:border-primary/60" data-testid={`${tid}-undo`}>Back to the usual sizes</button>
        </div>
      ) : !look ? (
        <button type="button" onClick={() => setLook(true)} className="flex w-full items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-left text-xs hover:border-primary/60" data-testid={`${tid}-look`}>
          <Wand2 className="size-3.5 shrink-0 text-primary" /><span className="flex-1">See how much smaller the rooms and baths here would be</span>
        </button>
      ) : (
        <div className="space-y-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-100" data-testid={tid} data-compact="false">
          {rows.length ? <>
            <p className="font-semibold text-amber-200">If you make the rooms on this floor smaller, {rows.length === 1 ? "one room shrinks" : `${rows.length} rooms shrink`} by {rows.reduce((t, x) => t + sqft(x.usual) - sqft(x.now), 0)} sq ft in all.</p>
            <SizeTable rows={rows} testId={`${tid}-table`} />
          </> : <p>The rooms here already fit at their usual sizes, so none of them would get smaller.</p>}
          <p className={fitsThen ? "text-emerald-300" : "text-red-200"} data-testid={`${tid}-fits`}>{fitsThen ? "✓ Everything fits on the plot then." : "The house still won't fit with only this floor smaller."}</p>
          <div className="flex gap-2">
            {!!rows.length && <Button size="sm" onClick={() => { onApply(true); setLook(false); }} data-testid={`${tid}-apply`}>Apply the smaller sizes</Button>}
            <Button size="sm" variant="ghost" onClick={() => setLook(false)}>Keep the usual sizes</Button>
          </div>
        </div>
      )}
    </Section>
  );
}

const FIT_BADGE = { ok: ["Fits", "bg-emerald-500/15 text-emerald-300"], tight: ["Smaller rooms", "bg-amber-500/15 text-amber-200"], full: ["Too full", "bg-red-500/15 text-red-200"] } as const;

/** Plan each floor: one accordion row per floor (closed to start, one open at a time). Inside, the
 *  bedrooms as cards with their kind, attached bath and dressing, the common bathrooms, and the other
 *  spaces as the picture grid from the client's "Select the spaces you need" mockup.
 *  Accordion: https://21st.dev/@shadcn/components/accordion */
function FloorPlanner({ req: r, set, setReq, gen,goTo }: BodyProps) {
  const [open, setOpen] = React.useState<number | null>(0);
  const [adding, setAdding] = React.useState<number | null>(null);
  const brief = toBrief(r);
  const specs = r.floorPlan ?? floorSpecs(brief);
  const named = bedroomsByFloor(brief);
  const edit = (li: number, fn: (f: FloorSpec) => FloorSpec) => set("floorPlan", (r.floorPlan ?? startFloorPlan(r)).map((f, i) => (i === li ? tidyFloor(fn(f)) : f)));
  const flip = (li: number, k: SpaceKey) => edit(li, (f) => ({ ...f, spaces: f.spaces.includes(k) ? f.spaces.filter((x) => x !== k) : [...f.spaces, k] }));
  const setRoom = (li: number, i: number, b: BedSpec) => edit(li, (f) => {
    const rooms = [...(f.rooms ?? [])], was = rooms[i];
    rooms[i] = b;
    return { ...f, rooms, baths: f.baths + (b.attached === was.attached ? 0 : b.attached ? 1 : -1) };
  });
  const dropRoom = (li: number, i: number) => edit(li, (f) => ({ ...f, rooms: (f.rooms ?? []).filter((_, j) => j !== i), baths: f.baths - (f.rooms?.[i]?.attached ? 1 : 0) }));
  const warn = gen.report.warnings.find((w) => /No floor has/.test(w));
  const fitOf = gen.report.floorFit ?? [];
  const totals = { beds: specs.reduce((t, f) => t + f.beds, 0), baths: specs.reduce((t, f) => t + Math.max(0, f.baths), 0) };
  const stilt = r.parkingAt === "stilt" && r.floors > 1 && (r.parking === "car" || r.parking === "two-cars");
  return (
    <div data-testid="floor-editor">
      {(r.creating!=="new-house" && (!gen.report.ok || warn)) ? <FitPanel r={r} gen={gen} setReq={setReq} ok={warn??""}/> : <div className="mb-3 rounded-xl bg-secondary p-3 text-sm"><b>{totals.beds} bedrooms · {totals.baths} bathrooms</b><span className="mt-1 block text-xs text-muted-foreground">Suggested across {floorLabel(r.floors)} · Gemini will propose the room sizes</span></div>}
      {r.floorPlan && <div className="-mt-1 mb-2 flex justify-end"><button type="button" onClick={() => set("floorPlan", null)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" data-testid="floor-reset"><RotateCcw className="size-3" />Reset to suggested</button></div>}
      {lowerLevel(r)==="basement" && <button onClick={()=>goTo("floors")} type="button" className="mb-2 flex w-full items-center gap-3 rounded-xl border border-border bg-card/60 px-3 py-2 text-left text-xs" data-testid="basement-summary">
        <span className="h-14 w-[23%] max-w-28 overflow-hidden rounded-lg"><RoomArt kind={parkingLevel(r)==="basement"?"parking":"utility"}/></span>
        <span className="flex-1"><b className="block text-sm">Basement</b>{parkingLevel(r)==="basement"?(r.parking==="two-cars"?"2 cars":"1 car"):"Services"}{r.staffAt==="parking"?" · Staff room + WC":""}</span>
        <span className="text-primary">Edit</span>
      </button>}
      <div role="group" aria-label="Choose floor" className="mb-3 flex flex-wrap gap-2" data-testid="floor-tabs">
        {specs.map((f,li)=><button type="button" key={li} data-testid={`floor-toggle-${li}`} aria-pressed={Math.min(open??0,specs.length-1)===li} onClick={()=>{setOpen(li);setAdding(null);}} className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl border border-border px-2.5 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{levelName(li)} <span className="text-xs opacity-80">· {f.beds} bed</span></button>)}
      </div>
      <div className="space-y-2" data-testid="floor-summary">
        {specs.map((f, li) => {
          const on = Math.min(open??0,specs.length-1) === li;
          if(!on) return null;
          const rooms = f.rooms ?? [];
          const attached = rooms.filter((x) => x.attached).length;
          const common = Math.max(0, f.baths - attached);
          const cards = li === 0 ? GROUND_CARDS.filter(c=>c.k!=="parking" || parkingLevel(r)!=="basement") : UPPER_CARDS;
          const spaces = cards.filter((c) => f.spaces.includes(c.k));
          return (
            <div key={li} className={cn("overflow-hidden rounded-xl border bg-card/60 transition-colors", on ? "border-primary/60" : "border-border")} data-testid={`floor-row-${li}`}>
              <div className="flex w-full items-center gap-3 px-3 py-3 text-left sm:px-4">
                <span className="h-16 w-[23%] max-w-28 shrink-0 overflow-hidden rounded-lg">
                  <RoomArt kind={spaces.find(c=>["drawing","living","gym","kitchen"].includes(c.k))?.art??(rooms.length?"bedroom":spaces[0]?.art??"study")}/>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{levelName(li)}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {[`${rooms.length} bedroom${rooms.length === 1 ? "" : "s"}`, f.baths > 0 ? `${f.baths} bath${f.baths > 1 ? "s" : ""}` : "No bath", ...spaces.map((c) => c.title), ...(f.own ?? [])].map((t) => <span key={t} className="shrink-0 whitespace-nowrap rounded-md bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">{t}</span>)}
                  </span>
                </span>
                {fitOf[li] && <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium", FIT_BADGE[fitOf[li]][1])} data-testid={`floor-${li}-fit`}>{FIT_BADGE[fitOf[li]][0]}</span>}
              </div>
              {on && stilt && li === 0 && (
                <div className="border-t border-border p-3 text-xs text-muted-foreground sm:p-4" data-testid="floor-0-stilt">
                  The ground floor is stilt parking: {gen.report.parking?.note.toLowerCase() ?? "parking for the cars"}, with a toilet for the driver and the stair{r.lift ? " and lift" : ""}. The home starts on the first floor. To use the ground floor for rooms, choose another place for the cars on the Floors screen.
                </div>
              )}
              {on && !(stilt && li === 0) && (
                <div className="space-y-5 border-t border-border p-3 sm:p-4" data-testid={`floor-grid-${li}`}>
                  {fitOf[li] === "full" && (
                    <div className="space-y-1.5 rounded-lg bg-red-500/10 p-3 text-xs text-red-200" data-testid={`floor-${li}-full`}>
                      <p>{gen.report.errors.find((e) => e.startsWith(levelName(li))) ?? "This floor has more rooms than fit."}</p>
                      {(gen.report.fixes ?? []).filter((f) => f.label.toLowerCase().includes(levelName(li).toLowerCase()) || r.floors === 1).slice(0, 3).map((f) => (
                        <button key={f.label} type="button" onClick={() => setReq((x) => clampReq(applyFix(x, f.fix)))} className="flex w-full items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-left text-foreground hover:border-primary/60">
                          <Wand2 className="size-3.5 shrink-0 text-primary" /><span className="flex-1">{f.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <Section icon={LayoutGrid} title="Other spaces" note="Tap to add or remove">
                    <div className="grid grid-cols-3 gap-2 @2xl:grid-cols-4">
                      {cards.map((c) => (
                        <PictureCard key={c.k} testId={`floor-${li}-${c.k}`} picture={<RoomArt kind={c.art} />} title={c.title} sub={c.sub} selected={f.spaces.includes(c.k)} onClick={() => flip(li, c.k)} />
                      ))}
                    </div>
                  </Section>
                  <Section icon={BedDouble} title="Bedrooms" note={rooms.length ? `${rooms.length} on this floor` : "None on this floor"}>
                    <div className="grid gap-2 @xl:grid-cols-2">
                      {rooms.map((b, i) => <BedroomCard key={i} testId={`floor-${li}-bed-${i}`} name={named[li]?.rooms[i]?.name ?? BED_TYPES[b.type].label} spec={b} onChange={(x) => setRoom(li, i, x)} onRemove={() => dropRoom(li, i)} />)}
                      {rooms.length < MAX_PER_FLOOR && adding !== li && (
                        <button type="button" onClick={() => setAdding(li)} className="flex min-h-20 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm text-muted-foreground hover:border-primary/60 hover:text-foreground" data-testid={`floor-${li}-add-bed`}>
                          <Plus className="size-4" />Add a bedroom
                        </button>
                      )}
                    </div>
                    {adding === li && <AddBedroom testId={`floor-${li}-new-bed`} onCancel={() => setAdding(null)} onAdd={(b) => { edit(li, (x) => ({ ...x, rooms: [...(x.rooms ?? []), b], baths: x.baths + (b.attached ? 1 : 0) })); setAdding(null); }} />}
                  </Section>
                  <Section icon={Bath} title="Bathrooms" note={f.baths ? `${attached} attached to bedrooms, ${common} common` : "None on this floor"}>
                    <div className="max-w-md">
                      <Counter label="Common bathrooms" hint="Shared, off the passage or living" value={common} min={0} max={3} onChange={(v) => edit(li, (x) => ({ ...x, baths: attached + v }))} testId={`floor-${li}-common`} />
                    </div>
                  </Section>
                  {r.creating!=="new-house"&&<FloorSizes r={r} li={li} gen={gen} compact={!!f.compact} fit={fitOf[li]} onApply={(on) => edit(li, (x) => ({ ...x, compact: on || undefined }))} />}
                  <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Custom rooms on this floor</summary><Section icon={Plus} title="Anything else on this floor?" note="A garden, a bar, a music room: name it and we'll fit it in">
                    <OwnSpaces testId={`floor-${li}-own`} names={f.own ?? []} onChange={(own) => edit(li, (x) => ({ ...x, own }))} />
                  </Section></details>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {gen.report.ok && !warn && <details className="mt-3 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Room fit & design considerations</summary><FitPanel r={r} gen={gen} setReq={setReq} ok="Provisional design fits the entered dimensions."/></details>}
      <WhoSleepsWhere r={r} setReq={setReq} />
    </div>
  );
}

/** Each family member and the bedroom they sleep in. A suggestion is offered, never applied on its own; anyone
 *  left without a bedroom is flagged. Accordion: https://21st.dev/@shadcn/components/accordion */
function WhoSleepsWhere({ r, setReq }: { r: Requirements; setReq: BodyProps["setReq"] }) {
  const [on, setOn] = React.useState(false);
  const slots = bedSlots(r);
  const people = sleepers(r);
  if (!slots.length || !people.length) return null;
  const sug = suggestSleeps(r);
  const missing = people.filter((m) => !r.sleeps[m.id]);
  const homeless = people.filter((m) => !r.sleeps[m.id] && !sug[m.id]);
  const assign = (id: string, v: string) => setReq((x) => { const sleeps = { ...x.sleeps }; if (v) sleeps[id] = v; else delete sleeps[id]; return { ...x, sleeps }; });
  return (
    <div className={cn("mt-3 overflow-hidden rounded-xl border bg-card/60", on ? "border-primary/60" : "border-border")} data-testid="who-sleeps">
      <button type="button" onClick={() => setOn(!on)} aria-expanded={on} className="flex w-full items-center gap-3 px-3 py-3 text-left sm:px-4">
        <BedDouble className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Who sleeps where</span>
          <span className={cn("block text-[11px]", homeless.length ? "text-red-300" : "text-muted-foreground")}>
            {homeless.length ? `${homeless.map((m) => m.label).join(", ")} ${homeless.length === 1 ? "has" : "have"} no bedroom yet` : missing.length ? `${missing.length} not set yet` : "Everyone has a bedroom"}
          </span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} />
      </button>
      {on && (
        <div className="space-y-2 border-t border-border p-3 sm:p-4">
          {people.map((m) => {
            const taken = new Set(Object.entries(r.sleeps).filter(([id]) => id !== m.id).map(([, k]) => k));
            return (
              <div key={m.id} className="flex items-center gap-2" data-testid={`sleeps-${m.id}`}>
                <span className="w-32 shrink-0 truncate text-sm">{m.label}</span>
                <select className={sel} value={r.sleeps[m.id] ?? ""} onChange={(e) => assign(m.id, e.target.value)} aria-label={`Bedroom for ${m.label}`}>
                  <option value="">{sug[m.id] ? `Not set (suggested: ${slots.find((x) => x.key === sug[m.id])?.name})` : "Not set: no bedroom free"}</option>
                  {slots.map((x) => <option key={x.key} value={x.key} disabled={taken.has(x.key)}>{x.name}{r.floors > 1 ? `, ${x.floor.toLowerCase()}` : ""}{x.type === "guest" ? " (guest room)" : ""}</option>)}
                  {people.filter((o) => o.id !== m.id).map((o) => <option key={o.id} value={`share:${o.id}`}>Shares with {o.label}</option>)}
                </select>
              </div>
            );
          })}
          {missing.some((m) => sug[m.id]) && <Button size="sm" variant="outline" onClick={() => setReq((x) => ({ ...x, sleeps: suggestSleeps(x) }))} data-testid="use-sleeps">Use the suggestion</Button>}
          {homeless.length > 0 && <p className="text-xs text-red-200">Add a bedroom on a floor above, or choose who they share with. The guest room is never given to someone without asking.</p>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ extras
const EXTRA_CARDS: { k: SpaceKey; art: ArtKind; title: string }[] = [
  { k: "gym", art: "gym", title: "Home gym" }, { k: "pool", art: "garden", title: "Swimming pool" },
  { k: "theatre", art: "lounge", title: "Home theatre" }, { k: "terrace", art: "garden", title: "Terrace garden" },
  { k: "library", art: "study", title: "Library" }, { k: "playroom", art: "bedroom-kids", title: "Play room" },
  { k: "staff", art: "bedroom", title: "Staff room" },
];

/** Extras beyond the rooms planned floor by floor. Before you pick one, it says where it fits on this plot (each
 *  answer is a full plan with it added), or that there's no room for it. */
function Extras(p: BodyProps) {
  const { req: r, set, setReq, gen } = p;
  const [msg, setMsg] = React.useState("");
  const [custom, setCustom] = React.useState("");
  const [addOpen, setAddOpen] = React.useState(false);
  const key = JSON.stringify(toBrief(r));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const where = React.useMemo(() => Object.fromEntries(EXTRA_CARDS.map((c) => {if(r.creating!=="new-house")return [c.k,amenityFloor(r,c.k)];const plan=r.floorPlan??startFloorPlan(r),li=plan.findIndex(f=>f.spaces.includes(c.k));return [c.k,{li:li>=0?li:c.k==="terrace"||c.k==="pool"?plan.length-1:0,already:li>=0}];})) as Record<string, ReturnType<typeof amenityFloor>>, [key]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const liftFits = React.useMemo(() => r.floors > 1 && (r.creating==="new-house" || r.lift || generateHome({ ...toBrief({ ...r, lift: true }), quick: true }).report.ok), [key]);
  const floorName = (li: number) => (r.floors > 1 ? levelName(li).toLowerCase() : "plot");
  const toggle = (k: SpaceKey, title: string) => {
    const w = where[k];
    if (!w) { setMsg(`Sorry, a ${title.toLowerCase()} doesn't fit on this plot with the rooms you planned. Taking a room off a floor would make space for it.`); return; }
    setMsg(w.already ? "" : `${title} added on the ${floorName(w.li)}.`);
    setReq((x) => {
      const plan = x.floorPlan && customFloors(x) ? x.floorPlan : startFloorPlan(x);
      const next = w.already ? plan.map((f) => ({ ...f, spaces: f.spaces.filter((s2) => s2 !== k) })) : plan.map((f, i) => (i === w.li ? { ...f, spaces: [...f.spaces, k] } : f));
      return clampReq({ ...x, floorPlan: next });
    });
  };
  return (
    <div data-testid="spaces">
      {r.creating!=="new-house"&&<FitPanel r={r} gen={gen} setReq={setReq} ok={`Everything fits on your ${Math.round(r.plotW / MM_PER_FT)} × ${Math.round(r.plotD / MM_PER_FT)} ft plot over ${floorLabel(r.floors)}.`} testId="fit-badge" />}
      <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4">
        {EXTRA_CARDS.map((c) => {
          const w = where[c.k];
          return <PictureCard key={c.k} testId={`space-${c.k}`} picture={<span className={cn("block size-full", !w && "opacity-40 grayscale")}><RoomArt kind={c.art} /></span>} title={c.title}
            sub={!w ? "No room on this plot" : w.already ? `On the ${floorName(w.li)}` : r.creating==="new-house" ? "Add to brief" : `Fits on the ${floorName(w.li)}`} selected={!!w?.already} onClick={() => toggle(c.k, c.title)} />;
        })}
        {r.floors > 1 && <PictureCard testId="space-lift" picture={<span className={cn("block size-full", !liftFits && "opacity-40 grayscale")}><RoomArt kind="lift" /></span>} title="Lift" sub={r.lift ? "Beside the stair" : r.creating==="new-house"?"Add to brief": liftFits ? "Fits beside the stair" : "No room for a lift"} selected={r.lift}
          onClick={() => { if (!r.lift && !liftFits) { setMsg("Sorry, a lift doesn't fit with the rooms you planned. Taking a room off the fullest floor would make space for it."); return; } setMsg(""); set("lift", !r.lift); }} />}
        {r.customSpaces.map((c) => (
          <div key={c} className="relative flex flex-col justify-between rounded-xl border border-primary p-2.5 ring-1 ring-primary/40" data-testid="custom-space">
            <span className="text-[13px] font-medium">{c}</span><span className="text-[11px] text-muted-foreground">For the architect to place</span>
            <button aria-label={`Remove ${c}`} onClick={() => set("customSpaces", r.customSpaces.filter((x) => x !== c))} className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setAddOpen((o) => !o)} aria-expanded={addOpen} className="grid min-h-24 place-items-center rounded-xl border border-dashed border-border text-xs text-muted-foreground hover:text-foreground" data-testid="add-custom-space">
          <span className="flex flex-col items-center gap-1"><Plus className="size-5" />Something else</span>
        </button>
      </div>
      {msg && <Tip testId="extra-msg">{msg}</Tip>}
      {addOpen && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = custom.trim(); if (t && !r.customSpaces.includes(t)) set("customSpaces", [...r.customSpaces, t]); setCustom(""); setAddOpen(false); }}>
          <Input autoFocus value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Jacuzzi, Bar, Pet room" className="h-10" data-testid="custom-space-input" />
          <Button type="submit" variant="outline" disabled={!custom.trim()}>Add</Button>
        </form>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ spaces (a flat on each floor: no floor-by-floor plan, so the usual rooms are picked here)
function Spaces(p: BodyProps) {
  return p.req.floors > 1 && p.req.floorUse === "flats" ? <FlatSpaces {...p} /> : <Extras {...p} />;
}
function FlatSpaces({ req: r, set, setReq, gen }: BodyProps) {
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  const [custom, setCustom] = React.useState("");
  const [addOpen, setAddOpen] = React.useState(false);
  type Item = { key: string; art: ArtKind; title: string; sub?: string; on: boolean; fixed?: boolean; toggle?: () => void };
  const byFloor = customFloors(r);
  const KEY: Record<string, SpaceKey> = { drawingRoom: "drawing", dining: "dining", mandir: "puja", garden: "garden", sitout: "sitout", utility: "utility", store: "store", study: "study", parking: "parking" };
  // When the rooms were chosen floor by floor, a toggle here adds the space to its usual floor or takes it off every floor.
  const viaPlan = (k: string, on: boolean) => set("floorPlan", toggleSpace(r.floorPlan!, KEY[k], on));
  const flip = (k: "drawingRoom" | "dining" | "mandir" | "garden" | "sitout" | "utility" | "store") => () => (byFloor ? viaPlan(k, !r[k]) : set(k, !r[k]));
  const studyOn = r.study || r.needs.wfh;
  const beds = (d: 1 | -1) => (byFloor ? set("floorPlan", changeBeds(r.floorPlan!, d)) : set("bedrooms", r.bedrooms + d));
  const items: Item[] = [
    { key: "living", art: "living", title: "Living", sub: "Always included", on: true, fixed: true },
    { key: "kitchen", art: "kitchen-open", title: "Kitchen", sub: "Always included", on: true, fixed: true },
    { key: "drawingRoom", art: "drawing", title: "Drawing", sub: "Formal, for guests", on: r.drawingRoom, toggle: flip("drawingRoom") },
    { key: "dining", art: "dining", title: "Dining", on: r.dining, toggle: flip("dining") },
    { key: "mandir", art: "mandir", title: "Mandir", on: r.mandir, toggle: flip("mandir") },
    { key: "garden", art: "garden", title: "Garden", on: r.garden, toggle: flip("garden") },
    { key: "sitout", art: "sitout", title: "Sit-out", sub: "Covered seat at the entrance", on: r.sitout, toggle: flip("sitout") },
    { key: "parking", art: "parking", title: "Parking", sub: r.parking === "none" ? undefined : ({ bike: "Two-wheelers", car: "One car", "two-cars": "Two cars", none: "" } as const)[r.parking], on: r.parking !== "none", toggle: () => (byFloor ? viaPlan("parking", r.parking === "none") : set("parking", r.parking === "none" ? "car" : "none")) },
    { key: "utility", art: "utility", title: "Utility", sub: "Washing and drying", on: r.utility, toggle: flip("utility") },
    { key: "study", art: "study", title: "Study", sub: r.needs.wfh ? "For working from home" : undefined, on: studyOn, toggle: () => setReq((x) => clampReq({ ...x, study: !studyOn, needs: studyOn ? { ...x.needs, wfh: false } : x.needs, floorPlan: byFloor && x.floorPlan ? toggleSpace(x.floorPlan, "study", !studyOn) : x.floorPlan })) },
    { key: "store", art: "store", title: "Store", on: r.store, toggle: flip("store") },
    ...(multi ? [{ key: "lift", art: "lift" as ArtKind, title: "Lift", sub: "Beside the stair", on: r.lift, toggle: () => set("lift", !r.lift) }] : []),
  ];
  const fits = gen.plans.length > 0 && gen.report.ok;
  return (
    <div data-testid="spaces">
      {r.creating!=="new-house"&&<div className={cn("mb-3 rounded-lg px-3 py-2 text-xs", fits ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-200")} data-testid="fit-badge" data-fits={fits}>
        {fits ? `✓ Everything fits on your ${Math.round(r.plotW / MM_PER_FT)} × ${Math.round(r.plotD / MM_PER_FT)} ft plot over ${floorLabel(r.floors)}.` : `This is more than the plot holds: ${gen.report.errors[0] ?? gen.report.checks.find((c) => !c.ok && !c.soft)?.label ?? "try fewer rooms or another floor"}`}
      </div>}
      {byFloor && <Tip testId="spaces-by-floor">You chose the rooms floor by floor. A change here goes on the floor where that space usually sits, and you can move it on the Plan each floor screen.</Tip>}
      <div className={cn("grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4", byFloor && "mt-3")}>
        <PictureCard testId="space-bedrooms" picture={<RoomArt kind="bedroom" />} title={`Bedrooms (${r.bedrooms})`} sub={flats ? "Per flat" : `${r.bathrooms} bathrooms`} selected onClick={() => undefined}>
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 p-0.5">
            <button type="button" aria-label="Fewer bedrooms" disabled={r.bedrooms <= 1} onClick={() => beds(-1)} className="grid size-5 place-items-center rounded-full text-white disabled:opacity-30" data-testid="beds-minus"><Minus className="size-3" /></button>
            <span className="text-[11px] tabular-nums text-white" data-testid="count-bedrooms">{r.bedrooms}</span>
            <button type="button" aria-label="More bedrooms" disabled={r.bedrooms >= maxBedrooms(r.floors, r.floorUse)} onClick={() => beds(1)} className="grid size-5 place-items-center rounded-full text-white disabled:opacity-30" data-testid="beds-plus"><Plus className="size-3" /></button>
          </span>
        </PictureCard>
        {items.map((it) => (
          <PictureCard key={it.key} testId={`space-${it.key}`} picture={<RoomArt kind={it.art} />} title={it.title} sub={it.sub} selected={it.on} onClick={() => it.toggle?.()} />
        ))}
        {r.customSpaces.map((c) => (
          <div key={c} className="relative flex flex-col justify-between rounded-xl border border-primary p-2.5 ring-1 ring-primary/40" data-testid="custom-space">
            <span className="text-[13px] font-medium">{c}</span><span className="text-[11px] text-muted-foreground">Custom space</span>
            <button aria-label={`Remove ${c}`} onClick={() => set("customSpaces", r.customSpaces.filter((x) => x !== c))} className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setAddOpen((o) => !o)} aria-expanded={addOpen} className="grid min-h-24 place-items-center rounded-xl border border-dashed border-border text-xs text-muted-foreground hover:text-foreground" data-testid="add-custom-space">
          <span className="flex flex-col items-center gap-1"><Plus className="size-5" />Add custom space</span>
        </button>
      </div>
      {addOpen && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = custom.trim(); if (t && !r.customSpaces.includes(t)) set("customSpaces", [...r.customSpaces, t]); setCustom(""); setAddOpen(false); }}>
          <Input autoFocus value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Home gym, Library, Servant quarter" className="h-10" data-testid="custom-space-input" />
          <Button type="submit" variant="outline" disabled={!custom.trim()}>Add</Button>
        </form>
      )}
    </div>
  );
}

/** Extras chosen bedroom by bedroom, since two rooms rarely want the same: own bath, dressing or walk-in
 *  wardrobe, a balcony, a study table. Nothing is on until the client turns it on (a master suite starts
 *  with its bath, as planned). Changing one sets the rooms floor by floor. */
function RoomExtras({ r, set }: { r: Requirements; set: Setter }) {
  const flats = r.floors > 1 && r.floorUse === "flats";
  if (flats) return <Pills testId="bedroom-extras" options={BEDROOM_EXTRAS} value={r.bedroomExtras} onChange={(v) => set("bedroomExtras", v)} />;
  const plan = r.floorPlan ?? startFloorPlan(r);
  const named = bedroomsByFloor(toBrief({ ...r, floorPlan: plan }));
  const setRoom = (li: number, i: number, b: BedSpec) => set("floorPlan", plan.map((f, j) => {
    if (j !== li) return f;
    const rooms = [...(f.rooms ?? [])], was = rooms[i];
    rooms[i] = b;
    return tidyFloor({ ...f, rooms, baths: f.baths + (b.attached === was.attached ? 0 : b.attached ? 1 : -1) });
  }));
  const multi = r.floors > 1;
  return (
    <div className="space-y-1.5" data-testid="room-extras">
      {plan.flatMap((f, li) => (f.rooms ?? []).map((b, i) => (
        <div key={`${li}-${i}`} className="rounded-lg border border-border bg-background/50 px-3 py-2" data-testid={`room-extras-${li}-${i}`}>
          <p className="text-sm font-medium">{named[li]?.rooms[i]?.name ?? BED_TYPES[b.type].label}{multi && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{levelName(li).toLowerCase()}</span>}</p>
          <div className="mt-1.5 flex flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none]">
            <Toggle on={b.attached} onClick={() => setRoom(li, i, { ...b, attached: !b.attached })} icon={Bath} label="Own bath" testId={`room-extras-${li}-${i}-attached`} />
            <Toggle on={b.dressing} onClick={() => setRoom(li, i, { ...b, dressing: !b.dressing })} icon={Shirt} label="Dressing or walk-in" testId={`room-extras-${li}-${i}-dressing`} />
            <Toggle on={!!b.balcony} onClick={() => setRoom(li, i, { ...b, balcony: !b.balcony })} icon={Sun} label="Balcony" testId={`room-extras-${li}-${i}-balcony`} />
            <Toggle on={!!b.study} onClick={() => setRoom(li, i, { ...b, study: !b.study })} icon={BookOpen} label="Study table" testId={`room-extras-${li}-${i}-study`} />
          </div>
        </div>
      )))}
    </div>
  );
}

function KeySpaces({ req: r, set, setReq, goTo }: BodyProps) {
  const byFloor = customFloors(r), vastu = r.vastu !== "none";
  const setReqAbove = (k: keyof typeof MANDIR_ABOVE) => setReq((x) => ({ ...x, mandirAbove: k, mandirPrefs: { ...x.mandirPrefs, nothingAbove: k !== "custom" } }));
  const multi = r.floors > 1, flats = multi && r.floorUse === "flats";
  const plan = flats ? [] : (r.floorPlan && byFloor ? r.floorPlan : floorSpecs(toBrief(r)));
  // the floor the family put the mandir on settles where it goes: no option to tick
  const mandirAt = byFloor && multi ? r.floorPlan!.findIndex((f) => f.spaces.includes("puja")) : -1;
  const has = (k: SpaceKey) => plan.some((f) => f.spaces.includes(k));
  const tabs = ["kitchen", "living", "bedrooms", ...(r.mandir ? ["mandir"] : []), ...(r.parking !== "none" ? ["parking"] : []), ...(has("gym") ? ["gym"] : []), ...(has("hall") ? ["hall"] : [])];
  const [tab, setTab] = React.useState<string>("kitchen");
  const names: Record<string, string> = { kitchen: "Kitchen", living: "Living", bedrooms: "Bedrooms", mandir: "Mandir", parking: "Parking", gym: "Gym", hall: "Hall" };
  const seats = (n: number[], v: number | null, on: (x: number | null) => void, id: string) => <Chips testId={id} value={v ?? 0} onChange={(x) => on(x || null)} options={[...n.map((x) => ({ v: x, label: String(x) })), { v: 0, label: "Not sure" }]} />;
  const per = flats ? " per flat" : "";
  const joint = household(r).type === "Joint family";
  const kitchens: KitchenType[] = ["open", "closed", "convertible", "dual"];
  return (
    <div>
      <Chips testId="key-tabs" value={tab} onChange={setTab} options={tabs.map((t) => ({ v: t, label: names[t] }))} />
      <div className="mt-4">
        {tab === "kitchen" && <>
          <p className="mb-2 text-sm font-medium">What kind of kitchen do you prefer?</p>
          <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
            {kitchens.map((k) => <PictureCard key={k} testId={`kitchen-${k}`} picture={<RoomArt kind={`kitchen-${k}`} />} title={KITCHEN[k].label} sub={KITCHEN[k].sub} selected={r.kitchen === k} onClick={() => set("kitchen", k)} />)}
          </div>
          <button type="button" onClick={() => set("kitchen", "architect")} aria-pressed={r.kitchen === "architect"} data-testid="kitchen-architect"
            className={cn("mt-2 w-full rounded-xl border px-3 py-2.5 text-sm font-medium", r.kitchen === "architect" ? "border-primary bg-primary/10" : "border-border hover:bg-secondary")}>
            {r.kitchen === "architect" ? "✓ " : ""}Architect decides
          </button>
          {joint && <Tip testId="joint-tip">For joint families, open or dual kitchens work well. A dual kitchen keeps heavy cooking in the wet kitchen and the main one clean.</Tip>}
          <Label>Kitchen must-haves</Label>
          <Pills testId="kitchen-extras" options={KITCHEN_EXTRAS} value={r.kitchenExtras} onChange={(v) => set("kitchenExtras", v)} />
        </>}
        {tab === "living" && <>
          <p className="mb-2 text-sm font-medium">What should the living room be like?</p>
          <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
            {(Object.keys(LIVING) as LivingType[]).map((k) => <PictureCard key={k} testId={`living-${k}`} picture={<RoomArt kind={`living-${k}`} />} title={LIVING[k].label} sub={LIVING[k].sub} selected={r.livingType === k} onClick={() => set("livingType", k)} />)}
          </div>
          {r.livingType === "formal" && <Tip>A formal living adds a drawing room for guests, apart from the family area.</Tip>}
          {r.dining && <><Label>Dining table seats</Label>{seats([4, 6, 8, 10, 12], r.diningSeats, (v) => set("diningSeats", v), "dining-seats")}</>}
          {(r.drawingRoom || r.livingType === "formal" || has("drawing")) && <><Label>Guests in the drawing room</Label>{seats([4, 6, 8, 10], r.drawingSeats, (v) => set("drawingSeats", v), "drawing-seats")}</>}
          {(r.livingType === "family" || has("lounge")) && <><Label>People in the family lounge</Label>{seats([4, 6, 8], r.loungeSeats, (v) => set("loungeSeats", v), "lounge-seats")}</>}
        </>}
        {tab === "bedrooms" && <div className="space-y-2">
          {byFloor ? (
            <p className="flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" data-testid="beds-by-floor">
              <span className="flex-1">{r.bedrooms} bedroom{r.bedrooms === 1 ? "" : "s"} and {r.bathrooms} bathroom{r.bathrooms === 1 ? "" : "s"}, set floor by floor.</span>
              <button type="button" onClick={() => goTo("perfloor")} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-xs text-primary hover:bg-secondary"><Pencil className="size-3" />Edit</button>
            </p>
          ) : <>
            <Counter label={`Bedrooms${per}`} value={r.bedrooms} onChange={(v) => set("bedrooms", v)} min={1} max={maxBedrooms(r.floors, r.floorUse)} testId="count-bedrooms-key" />
            <Counter label={`Bathrooms${per}`} value={r.bathrooms} onChange={(v) => set("bathrooms", v)} min={1} max={maxBathrooms(r.floors, r.floorUse)} testId="count-bathrooms" />
            <Check2 label="Master bedroom with attached bath" checked={r.attachedMaster} onChange={(v) => set("attachedMaster", v)} />
          </>}
          <Label>Each bedroom</Label>
          <RoomExtras r={r} set={set} />
          <Label>Bed size</Label>
          <Chips testId="bed-size" value={r.bedSize ?? "unset"} onChange={(v) => set("bedSize", v === "unset" ? null : v)} options={[{ v: "queen", label: "Queen" }, { v: "king", label: "King" }, { v: "mixed", label: "King in the master only" }, { v: "unset", label: "Not sure" }]} />
        </div>}
        {tab === "mandir" && <div className="space-y-2">
          <OptionCard testId="mandir-dedicated" title="A dedicated room" description="Its own room with a door" selected={r.mandirKind === "dedicated"} onClick={() => set("mandirKind", "dedicated")} />
          <OptionCard testId="mandir-integrated" title="An integrated unit" description="A mandir unit in the living or dining area" selected={r.mandirKind === "integrated"} onClick={() => set("mandirKind", "integrated")} />
          <Label>Preferences</Label>
          {vastu && <Tip testId="mandir-vastu">You chose Vastu, so the mandir already goes in the north-east with no toilet or bedroom above it.</Tip>}
          {r.floors > 1 && (mandirAt >= 0
            ? <p className="text-sm text-muted-foreground" data-testid="mandir-floor-fixed">On the {levelName(mandirAt).toLowerCase()}, where you placed it on the floor plan.</p>
            : <Check2 label="On the ground or first floor only" checked={r.mandirPrefs.lowFloor} onChange={(v) => set("mandirPrefs", { ...r.mandirPrefs, lowFloor: v })} />)}
          {!vastu && r.floors > 1 && <Check2 label="No toilet or bedroom above it" checked={r.mandirPrefs.nothingAbove} onChange={(v) => set("mandirPrefs", { ...r.mandirPrefs, nothingAbove: v })} />}
          <Check2 label="Next to a garden or sit-out" checked={r.mandirPrefs.nearGarden} onChange={(v) => set("mandirPrefs", { ...r.mandirPrefs, nearGarden: v })} />
          {r.floors > 1 && !flats && <>
            <Label>What may sit above the mandir?</Label>
            <div className="space-y-2" data-testid="mandir-above">
              {(Object.keys(MANDIR_ABOVE) as (keyof typeof MANDIR_ABOVE)[]).map((k) => <OptionCard key={k} testId={`mandir-above-${k}`} title={MANDIR_ABOVE[k].label} description={MANDIR_ABOVE[k].sub} selected={r.mandirAbove === k} onClick={() => setReqAbove(k)} />)}
            </div>
          </>}
        </div>}
        {tab === "gym" && <div><p className="mb-2 text-sm font-medium">What will you do in the gym?</p><Pills testId="gym-use" options={GYM_USES} value={r.gymUse} onChange={(v) => set("gymUse", v)} /></div>}
        {tab === "hall" && <div><p className="mb-2 text-sm font-medium">What is the hall for?</p><Pills testId="hall-use" options={HALL_USES} value={r.hallUse} onChange={(v) => set("hallUse", v)} /></div>}
        {tab === "parking" && <div className="space-y-3">
          <Chips testId="parking" value={r.parking} onChange={v=>setReq(x=>chooseParking(x,v))} options={[{ v: "bike", label: "Two-wheelers" }, { v: "car", label: "One car" }, { v: "two-cars", label: "Two cars" }]} />
          <Switch testId="ev" label="EV charging point" hint="A separate circuit by the parking" checked={r.ev} onChange={(v) => set("ev", v)} />
        </div>}
      </div>
    </div>
  );
}

function Connections({ r, set, gen }: { r: Requirements; set: Setter; gen: Generated }) {
  // only the spaces this house will have, so a study shows only if you chose one
  const names = React.useMemo(() => connectionSpaces(r), [r]);
  const floorsOf = React.useMemo(() => connectionFloors(r), [r]);
  const [a, setA] = React.useState(names[1] ?? names[0]);
  // the second space comes only from the floor (or floors) the first one is on
  const partners = names.filter((n) => n !== a && sameFloor(floorsOf, a, n));
  const [pickB, setB] = React.useState(names[2] ?? names[0]);
  const b = partners.includes(pickB) ? pickB : partners[0] ?? pickB;
  const aFloors = floorsOf[a] ?? [];
  const onFloor = aFloors.length === 1 ? levelName(aFloors[0]).toLowerCase() : null;
  const met = (c: Connection) => gen.report.connections?.find((x) => x.a === c.a && x.b === c.b && x.how === c.how);
  const [how, setHow] = React.useState<Connection["how"]>("direct");
  const key = (c: Connection) => `${c.a}|${c.b}|${c.how}`;
  const has = (c: Connection) => r.connections.some((x) => key(x) === key(c));
  const add = (c: Connection) => { if (c.a !== c.b && !has(c)) set("connections", [...r.connections, c]); };
  const ideas = connectionIdeas(r).filter((c) => !has(c));
  return (
    <div data-testid="connections">
      <div className="space-y-1.5">
        {r.connections.map((c) => (
          <p key={key(c)} className="flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm">
            <span className="flex-1"><b className="font-medium">{c.a}</b> <span className="text-muted-foreground">{HOW[c.how]}</span> <b className="font-medium">{c.b}</b>
              {(!names.includes(c.a) || !names.includes(c.b)) ? <span className="block text-[11px] text-amber-300">Not in your plan any more</span>
                : c.how !== "apart" && !sameFloor(floorsOf, c.a, c.b) ? <span className="block text-[11px] text-amber-300">These are on different floors, so they can&apos;t sit together</span>
                : met(c) && <span className={cn("block text-[11px]", met(c)!.ok ? "text-emerald-300" : "text-muted-foreground")}>{met(c)!.ok ? "✓ The plan does this" : c.how === "apart" ? "The architect keeps these apart on the final plan" : "The architect places these together on the final plan"}</span>}
            </span>
            <button aria-label={`Remove ${c.a} and ${c.b}`} onClick={() => set("connections", r.connections.filter((x) => key(x) !== key(c)))} className="rounded p-1 text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
          </p>
        ))}
        {!r.connections.length && <p className="text-sm text-muted-foreground">No preferences yet.</p>}
      </div>
      <Label>Add a preference</Label>
      <div className="grid gap-2 @md:grid-cols-[1fr_auto]">
        <div className="grid gap-2 @md:grid-cols-3">
          <select className={sel} value={a} onChange={(e) => setA(e.target.value)} aria-label="First space">{names.map((n) => <option key={n}>{n}</option>)}</select>
          <select className={sel} value={how} onChange={(e) => setHow(e.target.value as Connection["how"])} aria-label="How">{(Object.keys(HOW) as Connection["how"][]).map((h) => <option key={h} value={h}>{HOW[h]}</option>)}</select>
          <select className={sel} value={b} onChange={(e) => setB(e.target.value)} aria-label="Second space" data-testid="connection-b">{partners.map((n) => <option key={n}>{n}</option>)}</select>
        </div>
        <Button variant="outline" onClick={() => add({ a, b, how })} disabled={a === b || !partners.includes(b)} data-testid="add-connection"><Plus className="size-4" />Add</Button>
      </div>
      {onFloor && <p className="mt-1.5 text-[11px] text-muted-foreground" data-testid="connection-floor">{a} is on the {onFloor}, so only the rooms on that floor are listed.</p>}
      {!!ideas.length && <>
        <Label>Suggestions</Label>
        <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {ideas.map((c) => <button key={key(c)} onClick={() => add(c)} className="shrink-0 whitespace-nowrap rounded-full border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">+ {c.a} {HOW[c.how]} {c.b.toLowerCase()}</button>)}
        </div>
      </>}
    </div>
  );
}

function Budget({ req: r, set, setReq, gen }: BodyProps) {
  const [lo, hi] = r.budget;
  const top = (v: number) => (v >= 300 ? "₹3 Cr+" : lakhs(v));
  const fits = gen.plans.length > 0 && gen.report.ok;
  const est = React.useMemo(() => (fits ? studioEstimate(gen.plans) : null), [gen, fits]);
  return (
    <div data-testid="budget">
      <Label>Total budget</Label><div className="grid grid-cols-2 gap-2">{BUDGET_PRESETS.map(([a,b])=><button key={a} aria-pressed={lo===a&&hi===b} type="button" onClick={()=>setReq(x=>applyBudgetRange(x,a,b))} className="min-h-11 rounded-xl border border-border bg-card px-2 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground">{lakhs(a)} – {top(b)}</button>)}</div>
      <p className="mt-2 text-lg font-semibold tracking-tight" data-testid="budget-range">{lakhs(lo)} to {top(hi)}</p>
      <details className="mt-2 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Custom budget & target</summary><div className="mt-3 space-y-2">
        <label className="block text-xs text-muted-foreground">From
          <input type="range" min={20} max={300} step={5} value={lo} onChange={(e) => { const v = +e.target.value; setReq(x=>applyBudgetRange(x,Math.min(v,hi-5),hi)); }} className="w-full accent-primary" aria-label="Budget from" />
        </label>
        <label className="block text-xs text-muted-foreground">Up to
          <input type="range" min={25} max={300} step={5} value={hi} onChange={(e) => { const v = +e.target.value; setReq(x=>applyBudgetRange(x,lo,Math.max(v,lo+5))); }} className="w-full accent-primary" aria-label="Budget up to" />
        </label>
      </div>
      <Label>A target you&apos;d like to stay near (optional)</Label>
      <Chips testId="budget-target" value={r.budgetTarget ?? 0} onChange={(v) => set("budgetTarget", v || null)} options={[...[lo, Math.round((lo + hi) / 10) * 5, hi].filter((v, i, a) => a.indexOf(v) === i).map((v) => ({ v, label: lakhs(v) })), { v: 0, label: "No target" }]} /></details>
      {est && <Tip testId="estimate">For this design, finishes, doors, windows, furniture and lights come to about <b className="text-foreground">{formatINR(est.total)}</b> at {r.city} rates, GST included. The structure is extra.</Tip>}
      <Label>The budget covers</Label>
      <Pills testId="include" options={INCLUDE} value={r.include} onChange={(v) => set("include", v)} />
      <details className="mt-3 rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Priorities & timeline</summary><Label>Top priorities (select up to 3)</Label><Pills testId="priorities" options={PRIORITIES} value={r.priorities} onChange={(v)=>{if(v.length<=3)set("priorities",v)}}/>
      <Label>When do you want to move in?</Label>
      <Chips testId="timeline" value={r.timeline} onChange={(v) => set("timeline", v)} options={TIMELINES.map((t) => ({ v: t, label: t }))} />
      <Label>Anything else the architect should know?</Label>
      <textarea value={r.notes} onChange={(e) => set("notes", e.target.value)} rows={3} data-testid="notes" placeholder="e.g. a big window facing the morning sun, space for a home gym later"
        className="w-full rounded-lg border border-input bg-background p-3 text-sm" /></details>
    </div>
  );
}

function Review(p: BodyProps) {
  const {req:r,goTo,gen,setReq,requestAI,setRequestAI}=p;
  const [level,setLevel]=React.useState(0);
  const plan=gen.plans.find(p=>p.level===level)??gen.plans[0];
  const fits = gen.plans.length > 0 && gen.report.ok;
  const doc = React.useMemo(() => requirementsDoc(r, fits ? gen : null), [r, gen, fits]);
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const Rows = ({ rows }: { rows: [string, string][] }) => (
    <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([k, v], j) => <React.Fragment key={j}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></React.Fragment>)}
    </dl>
  );
  return (
    <div className="space-y-3">
      {plan && <div className="rounded-xl border border-border bg-card p-3"><div className="mb-2 flex flex-wrap gap-2">{gen.plans.map(f=><button key={f.level??0} onClick={()=>setLevel(f.level??0)} aria-pressed={f===plan} className="min-h-10 rounded-lg border border-border px-3 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground">{levelName(f.level??0)}</button>)}</div><div className="mx-auto max-w-sm"><PlanPrint compact plan={plan}/></div><p className="mt-1 text-center text-xs text-muted-foreground">Provisional sketch · verify measurements and site rules</p></div>}
      <div className="rounded-xl border border-border bg-secondary/60 p-3">
        <p className="mb-2 text-sm font-semibold">Confirm the essentials</p>
        <p className="mb-3 text-xs">Tap to edit. Review any suggested details.</p>
        <div className="grid grid-cols-2 gap-2">{[
          ["Plot",formatFtIn(r.plotW)+" × "+formatFtIn(r.plotD)+" · "+r.city,"property","plotW"],
          ["Family",household(r).total+" people","household","members"],
          ["Road",({n:"North",s:"South",e:"East",w:"West"})[r.facing],"property","facing"],
          ["Rooms",r.bedrooms+" bedrooms · "+r.bathrooms+" baths","perfloor","bedrooms"],
          ["Look",STYLES.find(s=>s.id===r.style)?.name??r.style,"style","style"],
          ["Parking",({none:"None",bike:"Bike",car:"1 car","two-cars":"2 cars"})[r.parking]+(r.parking==="none"?"":" · "+r.parkingAt),"floors","parking"],
          ["Home",floorLabel(r.floors)+(lowerLevel(r)==="basement"?" + basement":""),"floors","floors"],
          ["Budget",r.budgetTarget?"₹"+r.budgetTarget+" lakh":"₹"+r.budget.join("–")+" lakh","budget","budget"]
        ].map(([label,value,id,key])=><button key={label} className="min-h-20 rounded-lg border border-border bg-card p-2.5 text-left text-xs" onClick={()=>goTo(id==="perfloor" && r.floorUse==="flats"?"floors":id)}><span className="flex items-center justify-between gap-1 text-muted-foreground">{label}<Pencil className="size-3.5"/></span><b className="mt-1 block break-words text-sm">{value}</b><span className="mt-1 block text-[10px] text-muted-foreground">{r.touched.includes(key)?"Entered":"Suggested"}</span></button>)}</div>
        {r.notes && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{r.notes}</p>}
        {r.connections.length>0 && <details className="mt-3 text-xs"><summary className="cursor-pointer font-medium">Room connections · {r.connections.length}</summary>
          {r.connections.map(c=><div key={c.a+c.b} className="mt-1">{c.a} {c.how==="direct"?"↔":c.how==="near"?"near":"apart from"} {c.b}</div>)}
          <button className="mt-2 underline" onClick={()=>goTo("connections")}>Edit connections</button></details>}
      </div>
      {!r.setbackMm.verified && r.creating!=="apartment" && <button type="button" className="w-full rounded-xl bg-amber-100 p-3 text-left text-sm font-medium text-amber-950" onClick={()=>goTo("property")}>Setbacks: confirm with your architect <span className="float-right">›</span></button>}
      <CheckStep {...p}/>
      {r.creating==="new-house"?<div className="rounded-xl border border-primary/30 bg-secondary p-4 text-sm"><b>4 independent Gemini designs</b><p className="mt-1 text-xs text-muted-foreground">Your requirements are sent to Gemini 3.5 Flash-Lite in parallel. Compare editable floor plans and all four elevations for each concept. Smaller rooms and trade-offs will be flagged. Requires sign-in and may use AI credits.</p></div>:<div className="grid grid-cols-2 gap-2">
        {([false,true] as const).map(ai=><button key={String(ai)} aria-pressed={!!requestAI===ai} data-testid={ai?"plan-ai":"plan-free"} onClick={()=>setRequestAI?.(ai)} className="rounded-xl border border-border p-3 text-left text-sm aria-pressed:border-emerald-300 aria-pressed:bg-emerald-300/10">
          <b>{ai?"Include Gemini":"On this device"}</b><span className="mt-1 block text-xs text-muted-foreground">{ai?"Signed in · send brief for one additional layout. May cost credits.":"Free · compare local layouts"}</span>
        </button>)}
      </div>}
      <div className="divide-y divide-border rounded-xl border border-border px-3">
        {floorSummary(toBrief(r)).map(f=><button key={f.level} onClick={()=>goTo(f.level==="Basement" || r.floorUse==="flats"?"floors":"perfloor")} className="grid w-full grid-cols-[6rem_1fr] gap-2 py-3 text-left text-xs"><b className="text-emerald-200">{f.level}</b><span>{f.text}</span></button>)}
      </div>
      {r.creating!=="new-house" && !fits && <FitPanel r={r} gen={gen} setReq={setReq} ok="" testId="gen-errors" />}
      {fits && !!(gen.report.smaller?.length || gen.report.advice?.length) && <FitPanel r={r} gen={gen} setReq={setReq} ok="" testId="gen-smaller" />}

      <details><summary className="cursor-pointer text-sm text-muted-foreground">Full brief, assumptions and downloads</summary>
      <article className="mt-2 rounded-xl border border-border bg-background/60 p-5" data-testid="requirements-doc">
        <header className="border-b border-border pb-4 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-primary">Nightingale · Design brief</p>
          <h4 className="mt-1 font-serif text-2xl tracking-tight">{r.name.trim() || "Home requirements"}</h4>
          <p className="mt-1 text-xs text-muted-foreground">{CREATING[r.creating].label} · {floorLabel(r.floors)} · {r.city} · {date}</p>
        </header>
        <div className="py-3"><PlotMap r={r} className="mx-auto max-w-xs" /></div>
        {doc.map((s, i) => (
          <section key={s.id} className="border-t border-border/60 py-3.5" data-testid={`doc-${s.id}`}>
            <div className="mb-2 flex items-center justify-between">
              <h5 className="text-sm font-semibold"><span className="mr-1.5 text-primary">{i + 1}.</span>{s.title}</h5>
              {s.step !== "review" && <button onClick={() => goTo(s.step)} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground" data-testid={`edit-${s.id}`}><Pencil className="size-3" />Edit</button>}
            </div>
            {!!s.rows.length && <Rows rows={s.rows} />}
            {s.groups?.map((g) => !!g.rows.length && (
              <div key={g.title} className="mt-3">
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{g.title}</p>
                <Rows rows={g.rows} />
              </div>
            ))}
            {s.notes?.map((n) => <p key={n} className="mt-2 text-xs text-muted-foreground">• {n}</p>)}
          </section>
        ))}
      </article></details>
      <p className="text-[11px] text-muted-foreground">The download is a formatted brief that opens in any browser and prints well, with all of this, the room schedule and a drawing of every floor once a design is selected.</p>
    </div>
  );
}

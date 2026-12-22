"use client";
import * as React from "react";
import { Check, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generateFourHouseConcepts, generateHouseSlot, type HouseSlot, type HouseOption } from "@/lib/design-ai/house-concept";
import { type Requirements, type Generated } from "@/lib/requirements";
import { isOutdoor, isUnbuilt, type Plan, type Side, type Room } from "@/lib/plan";
import { levelName } from "@/lib/generator";
import { composeFront, frontOpenings, footprintOf } from "@/lib/road";
import { totals, formatInr } from "@/lib/design-ai/cost";
import { PlanPrint } from "./plan-choices";

const TITLES=["Daylight & courtyard","Maximum usable space","Privacy & quiet","Indoor–outdoor living"];
const init=():HouseSlot[]=>[1,2,3,4].map(number=>({number,status:"generating",attempt:0,records:[]}));
const front=(p:Plan[])=>p.find(x=>x.level===0)??p[0];

/** Scale drawing of the actual generated elevations, not AI marketing images. The room model supplies
 * the openings and the AI face supplies the colours, screens, cladding and massing. */
function ElevationPrint({plans,side,compact=false}:{plans:Plan[];side:Side;compact?:boolean}){
  const above=plans.filter(p=>(p.level??0)>=0),p=above[0],fp=footprintOf(p),face=p.facadeDesign?.sides?.[side];
  const run=side==="s"||side==="n"?fp.w:fp.h;
  const full=above.reduce((n,f)=>n+f.wallHeight+150,0);
  const base=(i:number)=>above.slice(0,i).reduce((n,f)=>n+f.wallHeight+150,0);
  const scale=Math.max(run,full)/360,pad=18*scale;
  const ops=frontOpenings(above,side);
  const horiz=side==="s"||side==="n";
  const projection=(r:Room)=>{const offset=horiz?r.x-fp.x:r.y-fp.y,w=horiz?r.w:r.h;return {x:side==="n"||side==="e"?run-offset-w:offset,w};};
  const moves=composeFront(above.map(x=>({...x,facing:side})),p.facade??"",face?.concept??{language:"",elements:[]}).elements;
  return <svg role="img" aria-label={face?.label??"Elevation"} viewBox={[-pad,-pad,run+2*pad,full+2*pad].join(" ")} className={compact?"h-28 w-full":"max-h-80 w-full"} xmlns="http://www.w3.org/2000/svg">
    {above.flatMap((f,i)=>f.rooms.filter(r=>!isOutdoor(r)&&!isUnbuilt(r)).map(r=>{
      const span=projection(r);return <rect key={r.id} x={span.x} y={full-base(i+1)} width={span.w} height={f.wallHeight+150} fill={face?.colors.main_wall??"#e7e1d5"} stroke="#39443d" strokeWidth={scale}/>;
    }))}
    {above.flatMap((f,i)=>f.rooms.filter(r=>r.kind==="balcony"&&!isUnbuilt(r)&&(f.level??0)>0).map(r=>{
      const span=projection(r);return <rect key={r.id} x={span.x} y={full-base(i)-1050} width={span.w} height={1050} fill="#a9c9cd" fillOpacity=".45" stroke="#566350" strokeWidth={scale}/>;
    }))}
    {moves.map((e,i)=>{
      const x0="x0" in e?e.x0*run:0,w="x1" in e?(e.x1-e.x0)*run:run;
      const y=full-base(e.to+1),h=base(e.to+1)-base(e.from),color="colour" in e?e.colour??"#a98968":"#a98968";
      if(e.t==="band")return <g key={i}>{above.slice(e.from,e.to+1).map((_,j)=><rect key={j} x={0} y={full-base(e.from+j+1)} width={run} height={120} fill={color}/>)}</g>;
      if(e.t==="clad"||e.t==="volume")return <rect key={i} x={x0} y={y} width={w} height={h} fill={color}/>;
      if(e.t==="screen"){const n=Math.min(80,Math.max(2,Math.ceil(w/(e.spacing*1000))));return <g key={i}>{Array.from({length:n},(_,j)=> <line key={j} x1={x0+w*j/n} x2={x0+w*j/n} y1={y} y2={y+h} stroke={color} strokeWidth={45}/>)}</g>;}
      if(e.t==="pergola")return <rect key={i} x={x0} y={-220} width={w} height={130} fill={color}/>;
      return null;
    })}
    {ops.map(o=><rect key={o.id} x={o.left} y={full-base(o.level)-o.sill-o.height} width={o.width} height={o.height} fill={o.kind==="window"?"#8eafb8":"#665b4c"} stroke={face?.colors.window_frame??"#39443d"} strokeWidth={1.5*scale}/>)}
    <path d={`M${-pad/2} ${full+scale*2} H${run+pad/2}`} stroke="#566350" strokeWidth={2*scale}/>
  </svg>
}

export function GeminiHouseChoices({req,back,accept}:{req:Requirements;back:()=>void;accept:(g:Generated)=>void}){
  const [slots,setSlots]=React.useState<HouseSlot[]>(init);
  const [selected,setSelected]=React.useState(1);
  const [floor,setFloor]=React.useState(0);
  const [view,setView]=React.useState<"plan"|"elevation">("plan");
  const [side,setSide]=React.useState<Side>(req.facing);
  const active=React.useRef(false);
  const seen=React.useRef(new Map<string,number>());
  const update=React.useCallback((slot:HouseSlot)=>setSlots(old=>old.map(x=>x.number===slot.number?slot:x)),[]);
  React.useEffect(()=>{
    let cancelled=false; active.current=true;
    const timer=window.setTimeout(()=>void generateFourHouseConcepts(req,{seen:seen.current,isCancelled:()=>cancelled,onUpdate:update}),0);
    return ()=>{cancelled=true;active.current=false;window.clearTimeout(timer);};
  },[req,update]);
  async function retry(slot:HouseSlot){
    if(slot.status!=="failed")return;
    await generateHouseSlot(req,slot.number,{seen:seen.current,isCancelled:()=>!active.current,onUpdate:s=>update({...s,records:[...slot.records,...s.records]})});
  }
  const ready=slots.filter(s=>s.status==="ready");
  const busy=slots.some(s=>s.status==="generating"||s.status==="retrying");
  const current=slots.find(s=>s.number===selected)?.option??ready[0]?.option;
  const currentNumber=current?.concept.design_number;
  const plan=current?.plans.find(p=>p.level===floor)??current?.plans.find(p=>p.level===0)??current?.plans[0];
  const total=totals(slots.flatMap(s=>s.records));
  const select=(o:HouseOption)=>{setSelected(o.concept.design_number);setFloor(0);setSide(req.facing);};
  const face=current?.plans[0].facadeDesign?.sides?.[side];
  return <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="gemini-house-choices">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <div><p className="flex items-center gap-1.5 text-xs font-semibold text-primary"><Sparkles className="size-4"/>Gemini 3.5 Flash-Lite</p><h3 className="font-serif text-2xl">Four ideas for your home</h3></div>
      <p role="status" className="rounded-full bg-secondary px-3 py-1.5 text-xs font-medium">{ready.length}/4 ready{busy?" · Designing":""}</p>
    </header>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-2">
      <div className="grid grid-cols-2 gap-2 @xl:grid-cols-4">
        {slots.map(s=><article key={s.number} className={"overflow-hidden rounded-xl border bg-card "+(currentNumber===s.number?"border-primary ring-1 ring-primary":"border-border")} data-testid={"concept-"+s.number}>
          {s.option?<button type="button" aria-pressed={currentNumber===s.number} onClick={()=>select(s.option!)} className="block w-full p-2 text-left">
            <div className="rounded-lg bg-[#f4efe3]"><ElevationPrint plans={s.option.plans} side={req.facing} compact/><div className="border-t border-black/10"><PlanPrint compact plan={front(s.option.plans)}/></div></div>
            <div className="mt-2 flex items-start gap-1"><b className="flex-1 text-sm leading-tight">{s.option.concept.archetype_name}</b>{currentNumber===s.number&&<Check className="size-4 text-primary"/>}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">View all {s.option.plans.length} levels</p>
          </button>:<div className="p-3">
            <div className="grid h-28 place-items-center rounded-lg bg-secondary/80 text-primary">
              {s.status==="failed"?<RotateCcw className="size-6"/>:<LoaderCircle className="size-6 animate-spin"/>}
            </div>
            <b className="mt-2 block text-sm">{TITLES[s.number-1]}</b>
            <p className="mt-1 text-xs text-muted-foreground">{s.status==="failed"?"Not ready":s.status==="retrying"?"Correcting geometry · "+s.attempt+"/3":"Designing…"}</p>
            {s.status==="failed"&&<><p className="mt-1 break-words text-xs text-amber-800">{s.errors?.[0]}</p><Button variant="outline" size="sm" className="mt-2 w-full" onClick={()=>void retry(s)}>Retry</Button></>}
          </div>}
        </article>)}
      </div>
      {!current&&<div className="rounded-xl border border-border bg-secondary/50 p-4 text-sm text-muted-foreground">{busy?"Gemini is arranging the rooms, entrances and cores independently. Invalid geometry is sent back for correction.":"No valid concept was returned. Retry individual options or edit the requirements."}</div>}
      {current&&plan&&<>
        <div><h4 className="font-serif text-xl">{current.concept.archetype_name}</h4><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{current.concept.design_philosophy}</p></div>
        <div className="flex rounded-xl bg-secondary p-1 text-sm font-semibold">
          <button className="flex-1 rounded-lg p-2 aria-pressed:bg-card aria-pressed:shadow-sm" aria-pressed={view==="plan"} onClick={()=>setView("plan")}>Floor plans</button>
          <button className="flex-1 rounded-lg p-2 aria-pressed:bg-card aria-pressed:shadow-sm" aria-pressed={view==="elevation"} onClick={()=>setView("elevation")}>Elevations</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {view==="plan"?current.plans.map(p=><button key={p.level} aria-pressed={p===plan} onClick={()=>setFloor(p.level??0)} className="min-h-10 rounded-lg border border-border px-3 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground">{levelName(p.level??0)}</button>):Object.entries(current.plans[0].facadeDesign?.sides??{}).map(([key,f])=><button key={key} aria-pressed={side===key} onClick={()=>setSide(key as Side)} className="min-h-10 rounded-lg border border-border px-3 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground">{f.label}</button>)}
        </div>
        <div className="grid min-h-64 place-items-center rounded-xl border border-border bg-[#faf7ed] p-3">
          {view==="plan"?<PlanPrint plan={plan}/>:<ElevationPrint plans={current.plans} side={side}/>}
        </div>
        {view==="plan"?<p className="text-xs text-muted-foreground">North up · road {({n:"north",s:"south",e:"east",w:"west"})[req.facing]} · editable plan, drawn from Gemini coordinates.</p>:face&&<div className="rounded-xl border border-border p-3 text-sm"><b>{face.label} · {side.toUpperCase()}</b><p className="mt-1 text-xs text-muted-foreground">{face.materials.join(" · ")}</p><ul className="mt-2 list-disc space-y-1 pl-4">{face.features.map((f,i)=><li key={i}>{f}</li>)}</ul></div>}
        {current.warnings.length>0&&<details className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><summary className="cursor-pointer font-semibold">Review {current.warnings.length} design considerations</summary><ul className="mt-2 list-disc space-y-1 pl-4">{current.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
        <p className="text-xs text-muted-foreground">Concept only. An architect must verify structural feasibility, access, daylight, dimensions and local building rules before construction.</p>
      </>}
      {total.calls>0&&<p className="text-xs text-muted-foreground">{total.calls} model responses · estimated API usage {formatInr(total.inr)}{busy?" so far":""}</p>}
    </div>
    <footer className="flex shrink-0 justify-between gap-2 border-t border-border pt-3"><Button variant="outline" onClick={back}>Edit brief</Button><Button data-testid="keep-plan" disabled={!current||busy} onClick={()=>current&&accept(current)}>Build this design</Button></footer>
  </div>;
}

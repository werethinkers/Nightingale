"use client";
import * as React from "react";
import {Button} from "@/components/ui/button";
import {openingGeom, isUnbuilt, type Plan} from "@/lib/plan";
import {toBrief,type Requirements,type Generated} from "@/lib/requirements";
import {choices,finishDesign,inspectOption,type DesignOption} from "@/lib/design-options";
import {levelName} from "@/lib/generator";
import {clientBrief} from "@/lib/design-ai/client-brief";
import {layoutHouse} from "@/lib/design-ai/client";
import {supabase} from "@/lib/supabase";
import {formatInr,totals} from "@/lib/design-ai/cost";
import {reviewText} from "@/lib/brief-review";

const colours:Record<string,string>={living:"#e5bda1",bedroom:"#e5dccc",kitchen:"#c0d0b5",dining:"#f3d5aa",toilet:"#bad3d2",utility:"#ccdbd4",stair:"#c9c4b9",garden:"#c8d6ae",balcony:"#e0e5cc",puja:"#e9bc83"};
export function PlanPrint({plan:p,compact=false,active}:{plan:Plan;compact?:boolean;active?:string}) {
  const s=Math.max(p.width,p.height)/420;
  return <svg aria-label={p.name} role="img" viewBox={[-15*s,-15*s,p.width+30*s,p.height+30*s].join(" ")} className={compact?"h-24 w-full":"h-full max-h-96 w-full"} xmlns="http://www.w3.org/2000/svg">
    {p.rooms.map(r=>{
      const size=Math.min(13*s,r.h*.3,r.w/Math.max(2,r.name.length*.59));
      return <g key={r.id}>
        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={active===r.id?"#88b399":isUnbuilt(r)?"#eef0df":colours[r.kind]??"#f6f0e5"} stroke="#2e423c" strokeWidth={compact?4*s:2*s}/>
        {!compact && !r.site && <text x={r.x+r.w/2} y={r.y+r.h/2} fontSize={size} fontWeight="600" textAnchor="middle" fill="#263e37">{r.name}
          {r.h>size*3 && <tspan x={r.x+r.w/2} dy={size*1.3} fontSize={size*.82} fontWeight="400">{(r.w/1000).toFixed(1)} × {(r.h/1000).toFixed(1)} m</tspan>}
        </text>}
      </g>})}
    {!compact&&p.architecture&&p.furniture.map(f=><rect key={f.id} x={f.x} y={f.y} width={f.w} height={f.h} rx={3*s} fill="#fffdf8" fillOpacity=".65" stroke="#857c6d" strokeWidth={s}><title>{f.kind}</title></rect>)}
    {p.openings.map(o=>{const g=openingGeom(p,o);return g && <line key={o.id} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={o.entrance?"#c04e28":o.kind==="window"?"#619897":"white"} strokeWidth={(o.entrance?7:3)*s}/>})}
  </svg>
}

export function PlanChoices({req,gen,back,accept,requestAI=false}:{requestAI?:boolean;req:Requirements;gen:Generated;back:()=>void;accept:(result:Generated)=>void}) {
  const [brief]=React.useState(()=>toBrief(req));
  const [local,setLocal]=React.useState(()=>choices(brief,gen,[...req.priorities,...req.prefs,...(/host|entertain|guests often|gatherings/i.test(req.notes)?["hosting"]:[])],req.budgetTarget));
  const [round,setRound]=React.useState(0);
  const [notice,setNotice]=React.useState("");
  const [ai,setAI]=React.useState<DesignOption>();
  const [selected,setSelected]=React.useState(0);
  const [floor,setFloor]=React.useState(Math.max(0,gen.plans.findIndex(p=>p.level===0)));
  const [busy,setBusy]=React.useState(false);
  const [message,setMessage]=React.useState("");
  const used=React.useRef(false);
  const list=ai?[...local,ai]:local, option=list[selected], current=option.plans[floor]??option.plans[0];
  const baseline=local.find(o=>o.label==="Balanced")??local[0];
  const delta=option.social-baseline.social, privateDelta=option.sleeping-baseline.sleeping;
  const metric=(d:number)=>Math.abs(d).toFixed(1)+" m² "+(d>0?"more":"less");
  const takeaways=[
    Math.abs(delta)>.1 && metric(delta)+" for living and dining",
    Math.abs(privateDelta)>.1 && metric(privateDelta)+" for bedrooms",
    option.windows!==baseline.windows && Math.abs(option.windows-baseline.windows)+(option.windows>baseline.windows?" more":" fewer")+" windows"
  ].filter(Boolean);
  function explore(){
    for(let n=round+1;n<=4;n++){
      const fresh=choices(brief,gen,[...req.priorities,...req.prefs],req.budgetTarget,n)
        .filter(o=>!list.some(prev=>prev.signature===o.signature));
      if(!fresh.length)continue;
      setRound(n);setSelected(local.length);setLocal([...local,...fresh]);
      setNotice(fresh.length+" more layouts passed the checks. Your earlier options are still available.");
      return;
    }
    setRound(4);setNotice("No other distinct layout passed for this brief. Try changing a room priority.");
  }
  async function assist() {
    if (used.current) return;
    used.current=true; setBusy(true);
    try {
      if(!(await supabase().auth.getSession()).data.session) {setMessage("Sign in for Gemini. You can keep any local plan below.");return;}
      const client={...clientBrief({...req,name:"",members:req.members.map(m=>({...m,label:m.kind})),notes:reviewText(req.notes),vastuNotes:reviewText(req.vastuNotes)}),
        explicit_fields:req.touched,
        previous_layouts:local.slice(-3).map(o=>o.plans.map(p=>p.rooms.filter(r=>!r.site).map(r=>[r.kind,Math.round(r.x/p.width*10),Math.round(r.y/p.height*10)]))),
        instruction:"Preserve the required programme. Offer a different circulation pattern from these normalised room positions."};
      const result=await layoutHouse({...brief,client},{economy:true});
      const cost=totals(result.records), suffix=cost.input ? " · Estimated "+formatInr(cost.inr) : "";
      if(!result.plans || !result.report) {setMessage((result.down && result.error ? result.error : "No usable layout returned.")+" Local options are unchanged."+suffix);return;}
      const proposal=inspectOption({plans:result.plans,report:result.report},brief,"Gemini","gemini");
      if(result.missing || proposal.issues.length || !proposal.report.ok) {
        setMessage("Gemini option withheld. "+(proposal.issues[0]??result.problems[0]??"Incomplete programme")+suffix);return;
      }
      if(local.some(o=>o.signature===proposal.signature)) { setMessage("Gemini returned an existing layout."+suffix);return; }
      setAI(proposal); setSelected(local.length);
      setMessage((result.concept||"An additional layout is ready for review.")+suffix);
    } catch { setMessage("Gemini unavailable. Your local options are ready."); }
    finally {used.current=false;setBusy(false);}
  }
  // One explicit request per comparison. Cancel the scheduled start on unmount,
  // including React's development remount. No generation on edits or navigation.
  React.useEffect(()=>{
    if(!requestAI)return;
    const task=window.setTimeout(()=>void assist(),0);
    return ()=>window.clearTimeout(task);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[requestAI]);
  return <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="plan-comparison">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-300">{req.city} · {req.bedrooms} bedrooms</p>
      <h3 className="font-serif text-2xl">Choose how to use the space</h3></div>
      <button disabled={busy||!!ai} onClick={assist} className="rounded-full border border-border px-3 py-2 text-xs font-semibold disabled:opacity-60">{busy?"Checking layout…":"Gemini alternative"}</button>
    </div>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-2">
      <div className="flex flex-wrap items-center gap-2">
        <button data-testid="more-layouts" className="rounded-full bg-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-950 disabled:opacity-50" disabled={busy||round>=4} onClick={explore}>Explore more · Free</button>
        <select aria-label="Compare a layout" className="max-w-full rounded-lg border border-border bg-card p-2 text-xs" value={selected} onChange={e=>setSelected(Number(e.target.value))}>
          {list.map((o,i)=><option value={i} key={o.label}>{i+1}. {o.label}</option>)}
        </select>
      </div>
      {notice && <p className="text-xs text-emerald-200">{notice}</p>}
      <p role="status" className="text-xs text-muted-foreground">{message || "Local options use no AI credits. Gemini receives the reviewed brief only if requested."}</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {list.map((o,i)=><button type="button" key={o.label} aria-pressed={i===selected} onClick={()=>setSelected(i)} className={"min-w-36 flex-1 rounded-xl border p-2 text-left "+(selected===i?"border-emerald-300 bg-emerald-400/10":"border-border")}>
          <div className="rounded-lg bg-[#faf7ed]"><PlanPrint compact plan={o.plans[floor]??o.plans[0]}/></div>
          <div className="mt-1.5 text-sm font-semibold">{o.label}</div>
          <div className="text-xs text-muted-foreground">{o.issues.length?"Review needed":o.social.toFixed(1)+" m² shared"}</div>
        </button>)}
      </div>
      <p className="text-sm leading-relaxed">{takeaways.length && option!==baseline?"Compared with "+baseline.label+" · "+takeaways.join(" · "):
        option.label==="Reverse orientation"?"The two wings swap sides. Compare the bedrooms and kitchen against sunlight and neighbours.":
        option.label==="Private retreat"?"Review the bedroom positions and the route from the living room.":
        option.label==="Gather together"?"Compare seating and the route from the kitchen to the dining table.":"Check the entrance, bedroom privacy and everyday routes on each floor."}</p>
      <div className="flex gap-2 overflow-x-auto">{option.plans.map((p,i)=><button aria-pressed={floor===i} key={i} className={"whitespace-nowrap rounded-full px-3 py-2 text-xs "+(floor===i?"bg-white text-black":"bg-secondary")} onClick={()=>setFloor(i)}>{levelName(p.level??i)}</button>)}</div>
      <div className="grid overflow-hidden rounded-2xl bg-[#faf7ed] text-[#203c30] @xl:grid-cols-[1fr_13rem]">
        <div className="grid h-[30vh] min-h-56 place-items-center p-2"><PlanPrint plan={current}/></div>
        <div className="flex flex-wrap content-center gap-3 p-4 @xl:flex-col">
          {[["Living + dining",option.social.toFixed(1)+" m²"],["Bedrooms",option.sleeping.toFixed(1)+" m²"],["Passages",option.passage+"%"],["Windows",option.windows]].map(([name,value])=><div key={name} className="min-w-20"><div className="text-xs opacity-75">{name}</div><b className="text-lg">{value}</b></div>)}
          <small>Whole home · north up · road to the {({e:"east",w:"west",s:"south",n:"north"})[brief.facing]}</small>
        </div>
      </div>
      <div className="rounded-xl border border-border p-3 text-xs">
        <p className="text-sm font-medium">Estimated finishes and furniture · ₹{(option.fitout/100000).toFixed(2)} lakh</p>
        <p className="mt-1 text-muted-foreground">{option.rateCity} reference rates · excludes the building structure and studio margin. {req.budgetTarget?("Your stated budget is ₹"+req.budgetTarget+" lakh."):""}</p>
        {req.budgetTarget && option.fitout>req.budgetTarget*100000 && <p className="mt-2 text-amber-200">This estimate alone exceeds your budget. Review room sizes and finishes.</p>}
      </div>
      {option.issues.length>0 && <div className="text-sm text-amber-200">{option.issues.join(" · ")}</div>}
      {option.warnings.length>0 && <details className="rounded-lg border border-border p-3 text-sm"><summary className="cursor-pointer text-amber-200">Review {option.warnings.length} design considerations</summary>{option.warnings.map((w,i)=><p className="mt-2" key={i}>{w}</p>)}</details>}
      <p className="text-xs text-muted-foreground">Concept design. Confirm site dimensions, light, access and local requirements with your architect.</p>
    </div>
    <div className="flex justify-between border-t border-border pt-3"><Button variant="ghost" onClick={back}>Edit brief</Button>
    <Button data-testid="keep-plan" onClick={()=>accept({plans:finishDesign(option,req.facade),report:option.report})} disabled={!!option.issues.length}>{option.origin==="gemini"?"Keep Gemini plan":"Keep this plan"}</Button></div>
  </div>;
}

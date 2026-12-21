import {generateHome, roomProgramme, reportFor, levelName, type HomeBrief} from "./generator";
import {roomAreaSqm, isUnbuilt, opensBetween, type Plan} from "./plan";
import {costPlan} from "./cost";
import {journeyProblems} from "./journeys";
import type {Generated} from "./requirements";
import {composeFront} from "./road";
import {facadeOf} from "./facade";

const norm=(s:string)=>s.toLowerCase().replace(/parking (?:\(more\)|\d+)$/,"parking").replace(/[^\p{L}\p{N}]/gu,"");
const area=(plans:Plan[],kinds:string[])=>plans.flatMap(p=>p.rooms).reduce((a,r)=>!isUnbuilt(r)&&kinds.includes(r.kind)?a+roomAreaSqm(r):a,0);

export function inspectOption(source: Generated, brief: HomeBrief, label:string, origin:"local"|"gemini"="local") {
  const {plans}=source;
  const report=reportFor(plans,brief);
  const issues=report.checks.filter(c=>!c.ok && !c.soft).map(c=>c.detail);
  const warnings=report.checks.filter(c=>!c.ok && c.soft).map(c=>c.detail);
  const programme=roomProgramme(brief);
  for (const f of programme) {
    const p=plans.find((p,i)=>(p.level??i)===f.floor);
    if (!p) {issues.push("Missing "+levelName(f.floor));continue;}
    const available=p.rooms.filter(r=>!isUnbuilt(r));
    for (const slot of f.rooms) {
      const index=available.findIndex(r=>r.kind===slot.kind && norm(r.name)===norm(slot.name));
      if(index<0) issues.push(levelName(f.floor)+" · missing "+slot.name);
      else available.splice(index,1);
    }
    for(const o of p.openings){
      if(o.kind==="window")continue;
      const pair=opensBetween(p,o);
      if(!pair || !pair.some(r=>r.kind==="bedroom") || !pair.some(r=>r.kind==="living" && /drawing/i.test(r.name)))continue;
      const bedroom=pair.find(r=>r.kind==="bedroom")!;
      const explicit=brief.connections?.some(c=>c.how==="direct" && [c.a,c.b].includes(bedroom.name) && [c.a,c.b].some(n=>/drawing/i.test(n)));
      if(!explicit)(origin==="gemini"?issues:warnings).push(bedroom.name+" opens directly into the drawing room. Review privacy.");
    }
    if(f.floor===-1 && brief.parkingAt==="basement"){
      const asked=brief.parking==="two-cars"?2:brief.parking==="car"?1:0;
      const cars=p.furniture.filter(f=>f.kind==="car").length;
      if(asked>cars)(origin==="gemini"?issues:warnings).push("Basement fits "+cars+" of "+asked+" requested cars in the furnished plan.");
    }
    for(const r of available) {
      if(!isUnbuilt(r) && (r.kind==="garden" || /^(terrace )?garden/i.test(r.name)))issues.push(levelName(f.floor)+" · unexpected garden");
      if(r.kind==="bedroom" || (!brief.lift && /^lift$/i.test(r.name))) issues.push("Unexpected "+r.name);
    }
  }
  if(brief.elderlyGround && !plans.find(p=>!p.level)?.rooms.some(r=>r.kind==="bedroom")) issues.push("Ground-floor bedroom requested");
  if(plans.length!==programme.length) issues.push("Level count differs from the brief");
  const links=report.connections?.filter(c=>!c.ok)??[];
  for(const link of links) warnings.push(link.a+" / "+link.b+" · "+link.detail);
  const rooms=plans.flatMap(p=>p.rooms);
  const social=area(plans,["living","dining"]), sleeping=area(plans,["bedroom"]);
  const passage=Math.round(100*area(plans,["passage"])/Math.max(1,area(plans,[...new Set(rooms.map(r=>r.kind))])));
  const windows=plans.reduce((n,p)=>n+p.openings.filter(o=>o.kind==="window").length,0);
  const journeys=journeyProblems(plans,brief);
  const estimates=plans.map(p=>costPlan(p));
  const fitout=estimates.reduce((sum,c)=>sum+c.total,0);
  const rateCity=estimates[0]?.city;
  const storage=plans.flatMap(p=>p.furniture).filter(f=>["wardrobe","sideboard","tall-unit","bookshelf"].includes(f.kind)).reduce((sum,f)=>sum+Math.max(f.w,f.h),0)/1000;
  for(const p of plans)for(const r of p.rooms){
    const pieces=p.furniture.filter(f=>f.roomId===r.id);
    let have=0,wanted=0;
    if(r.kind==="dining" && brief.diningSeats){wanted=brief.diningSeats;have=pieces.filter(f=>f.kind==="dining-chair").length;}
    if(r.kind==="living"){
      wanted=(/drawing/i.test(r.name)?brief.drawingSeats:brief.loungeSeats)??0;
      have=pieces.reduce((n,f)=>n+(f.kind==="sofa"?Number(f.params?.seats??3):["armchair","lounge-chair"].includes(f.kind)?1:0),0);
    }
    if(wanted>have)warnings.push(r.name+" fits "+have+" of "+wanted+" requested seats in this arrangement.");
    if(r.kind==="bedroom" && !pieces.some(f=>f.kind==="bed" || f.kind==="single-bed" || f.kind==="bunk-bed"))warnings.push(r.name+" needs a bed layout review.");
  }
  const rank=issues.length*1000+links.length*12+journeys.length*8+warnings.length*3+
    report.vastu.filter(v=>!v.ok).length*(brief.vastuLevel==="strict"?8:2)+passage/5;
  const signature=JSON.stringify(plans.map(p=>p.rooms.map(r=>[r.kind,r.x,r.y,r.w,r.h]).sort()));
  return { ...source, issues, warnings, rank, label, origin, signature, fitout, rateCity, storage, passage, windows, social, sleeping };
}
export type DesignOption=ReturnType<typeof inspectOption>;
export function choices(brief:HomeBrief, original:Generated, priorities:string[]=[],budgetLakh?:number|null,round=0) {
  const outcomes:DesignOption[]=round?[]:[inspectOption(original,brief,"Balanced")];
  const wanted=roomProgramme(brief).flatMap(f=>f.rooms.map(r=>({...r,floor:f.floor})));
  for (const arrangement of ["gather","retreat","mirror"] as const) {
    const extra=arrangement==="gather" ? ["living","dining","kitchen"] : ["study","bedroom"];
    const roomSizes=[...(brief.roomSizes??[])];
    if(round || arrangement!=="mirror") for(const slot of wanted) {
      const focus=round ? [
        ["living","kitchen","study"],["dining","bedroom","living"],["kitchen","study","bedroom"],["living","bedroom","kitchen"]
      ][(round-1)%4][["gather","retreat","mirror"].indexOf(arrangement)] : "";
      if(round ? slot.kind===focus : extra.includes(slot.kind))
        roomSizes.push({name:slot.name,floor:slot.floor,area:slot.area*(round?1.37+round*.09:1.22)});
    }
    const alt = generateHome({...brief,arrangement,roomSizes,quick:true});
    if(!alt.plans.length || !alt.report.ok) continue;
    const item=inspectOption({...alt,report:{...alt.report,brief}},brief,arrangement==="gather"?"Gather together":arrangement==="retreat"?"Private retreat":"Reverse orientation");
    if (item.issues.length || outcomes.some(o=>o.signature===item.signature)) continue;
    if(round)item.label="Study "+round+" · "+(arrangement==="mirror"?"Flipped":arrangement==="gather"?"Social":"Private");
    outcomes.push(item);
  }
  const priority=priorities.join(" ");
  for (const o of outcomes) {
    if(budgetLakh || /maintenance|budget/i.test(priority))o.rank+=o.fitout/250000;
    if(/storage/i.test(priority))o.rank-=o.storage;
    if(/spacious/i.test(priority))o.rank-=o.social*.03;
    if (/guest|host|living|social/i.test(priority)) o.rank-=o.social*.2;
    if (/privacy|quiet/i.test(priority)) o.rank-=o.sleeping*.2;
    if (/light|ventilation/i.test(priority)) o.rank-=o.windows*.5;
  }
  return outcomes.sort((a,b)=>a.rank-b.rank).slice(0,3);
}

export function finishDesign(option: DesignOption, facade:string) {
  const plans=option.plans;
  const style=facadeOf(facade==="Architect decides" ?
    plans[0].style==="traditional"?"Traditional with jaali":plans[0].facing==="w"?"Contemporary with louvers":"Modern box" : facade);
  const concept=composeFront(plans,style);
  return plans.map(p=>({...p,facade:style,facadeDesign:{style,concept,colors:{}}}));
}

import { describe, it, expect } from "vitest";
import {DEFAULT_REQUIREMENTS,toBrief} from "../src/lib/requirements";
import {generateHome} from "../src/lib/generator";
import {readHomeRequest,reviewText} from "../src/lib/brief-review";
import {choices,finishDesign,inspectOption} from "../src/lib/design-options";
import {frontAccess,frontOpenings} from "../src/lib/road";
import {designHouse,runTask} from "../src/lib/design-ai/client";
import {refreshRoom,restyleRoom} from "../src/lib/interior-room";
import {canStand,clearStep,walkRoute,tourFrame} from "../src/lib/walk";

const raw="Indore, 30 by 50 feet, east road. G+1, 3 bedrooms. Mummy Papa ground pe. No lift. Puja, utility, one car. Budget 85 lakh.";
const request=readHomeRequest(raw);
const brief=toBrief(request.answers);
const original=generateHome(brief);
const options=choices(brief,original);
const selected=finishDesign(options[0],"Traditional with jaali");

describe("From brief to a walkable house",()=>{
  it("keeps the family's text, plot, exclusions and budget",()=>{
    expect(request.answers.notes).toBe(raw);
    expect(brief).toMatchObject({plotW:9144,plotD:15240,elderlyGround:true,lift:false,bedrooms:3,floors:2,city:"Indore",facing:"e"});
    expect(request.answers.budgetTarget).toBe(85);
    expect(request.answers.touched).toContain("floors");
    expect(request.questions[0]).toMatch(/budget/);
    expect(readHomeRequest("30 x 50, 3 bedrooms").questions[0]).toMatch(/feet or metres/);
    expect(reviewText("hello 99876 54321 mail a@b.in")).toBe("hello [phone] mail [email]");
  });
  it("recognises Hindi numerals, exclusions and floors without introducing a garden",()=>{
    const req=readHomeRequest("इंदौर ३० बाई ५० फीट पूर्व रोड, तीन बेडरूम, दो मंजिल, लिफ्ट नहीं, मंदिर, ८५ लाख, no garden");
    expect(req.answers).toMatchObject({plotD:15240,floors:2,lift:false,mandir:true,garden:false,bedrooms:3,budgetTarget:85});
    expect(req.answers.touched).toContain("floors");
    expect(toBrief(req.answers).garden).toBe(false);
  });
  it("derives stated preferences without forcing a single facade",()=>{
    const req=readHomeRequest("Ground floor only, 2 BHK. 1.2 crore construction only. Low maintenance, privacy, traditional jaali, natural light and step-free access.");
    expect(req.answers).toMatchObject({floors:1,budgetTarget:120,include:["Construction"],facade:"Traditional with jaali",access:{stepFree:true}});
    expect(req.answers.priorities).toContain("Natural light");
    expect(req.answers.prefs).toContain("Privacy for family areas");
  });
  it("offers materially different, complete choices and checks actual room names",()=>{
    expect(options.length).toBeGreaterThan(1);
    expect(new Set(options.map(o=>o.signature)).size).toBe(options.length);
    for(const o of options){
      expect(o.issues).toEqual([]);
      expect(o.fitout).toBeGreaterThan(0);
      expect(o.plans[0].rooms.some(r=>r.kind==="bedroom")).toBe(true);
    }
    const draft=structuredClone(original);
    draft.plans[0].rooms.find(r=>r.kind==="bedroom")!.name="Unknown room";
    expect(inspectOption(draft,brief,"Missing programme").issues.join()).toContain("missing");
  });
  it.each(["stilt","basement"] as const)("recognises numbered parking bays on a %s level",parkingAt=>{
    const b=toBrief({...DEFAULT_REQUIREMENTS,parkingAt,plotW:12192,plotD:18288});
    const g=generateHome(b);
    expect(inspectOption(g,b,"Parking").issues).toEqual([]);
  });
  it("does not put screens, cladding or volumes across ground-level access",()=>{
    const p=selected[0],access=frontAccess(p);
    expect(access.length).toBeGreaterThan(0);
    for(const door of frontOpenings([p],p.facing!).filter(o=>o.kind==="door")){
      expect(access.some(g=>g.a<=door.left && g.b>=door.left+door.width)).toBe(true);
    }
    for(const e of p.facadeDesign!.concept!.elements){
      if(e.from!==0 || !("x0" in e))continue;
      for(const g of access)expect(e.x1*p.height<=g.a+.1 || e.x0*p.height>=g.b-.1).toBe(true);
    }
  });
  it("reaches every room in the family fixture, with open segments and stable stops",()=>{
    for(const p of selected){
      const route=walkRoute(p);
      expect(route.skipped).toEqual([]);
      expect(route.stops.length).toBeGreaterThan(2);
      for(let i=1;i<route.path.length;i++)expect(clearStep(p,route.path[i-1],route.path[i],new Set())).toBe(true);
      for(const s of route.stops) {
        const f=tourFrame(route,s.at+1100);
        expect(f.p).toEqual(route.path[s.index]);
        expect(Number.isFinite(f.yaw)).toBe(true);
        expect(canStand(p,f.p.x,f.p.y)).toBe(true);
      }
      const shut=walkRoute(p,new Set(p.openings.map(o=>o.id)));
      expect(shut.stops.length).toBeLessThan(route.stops.length);
    }
  });
  it("restyles a single room without changing protected pieces or the global palette",()=>{
    const p=structuredClone(selected[0]);
    const living=p.rooms.find(r=>r.kind==="living")!;
    p.furniture.find(f=>f.roomId===living.id)!.locked=true;
    const before=structuredClone(p);
    refreshRoom(p,living.id,{},true);
    restyleRoom(p,living.id,"eclectic");
    expect(p.palette).toEqual(before.palette);
    expect(p.furniture.filter(f=>f.locked||f.roomId!==living.id)).toEqual(before.furniture.filter(f=>f.locked||f.roomId!==living.id));
    expect(living.wallColor).toBe("sage-green");
    expect(p.openings).toEqual(before.openings);
    expect(p.lights).toEqual(before.lights);
  });
  it("keeps the coffee table in front of the sofa and aligns the hood with the hob",()=>{
    const items=selected[0].furniture;
    const sofa=items.find(f=>f.kind==="sofa")!,coffee=items.find(f=>f.kind==="coffee-table")!;
    const dx=coffee.x+coffee.w/2-sofa.x-sofa.w/2,dy=coffee.y+coffee.h/2-sofa.y-sofa.h/2;
    const gap=[dy,dx,-dy,-dx][sofa.rot/90]-(sofa.rot%180?(sofa.w+coffee.w):(sofa.h+coffee.h))/2;
    expect(gap).toBeGreaterThanOrEqual(325);
    expect(gap).toBeLessThanOrEqual(510);
    expect(items.some(f=>f.kind==="kitchen-counter")).toBe(true);
    const hob=items.find(f=>f.kind==="hob")!,hood=items.find(f=>f.kind==="chimney")!;
    expect(hood.rot).toBe(hob.rot);
    expect(hob.rot%180?hood.y+hood.h/2:hood.x+hood.w/2).toBe(hob.rot%180?hob.y+hob.h/2:hob.x+hob.w/2);
  });
  it("caps invalid AI requests and retains the local design",async()=>{
    let count=0;
    const call=async(body:Record<string,unknown>)=>{count++;expect(body.economy).toBe(true);return {ok:true,json:{}};};
    const r=await designHouse(brief,original.plans,original.report,{call,economy:true,ledger:()=>{}});
    expect(count).toBe(1);
    expect(r.levels).toEqual(original.plans);
    const check=await runTask("refine_brief",{},{},"test",{call,economy:true,ledger:()=>{}});
    expect(check.env).toBeNull();
    expect(count).toBe(2);
  });
});

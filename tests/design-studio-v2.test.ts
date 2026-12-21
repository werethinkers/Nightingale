import {it,expect} from "vitest";
import {routeModels,rejected} from "../supabase/functions/ng-design-ai/routing";
import {MODELS} from "../src/lib/design-ai/contract";
import {choices} from "../src/lib/design-options";
import {generateHome} from "../src/lib/generator";
import {readHomeRequest} from "../src/lib/brief-review";
import {toBrief} from "../src/lib/requirements";

it("orders configured economy candidates by both rates without premium escalation",()=>{
  const chain=routeModels(MODELS,MODELS[0],true);
  expect(chain.length).toBeGreaterThan(1);
  for(const [i,m] of chain.entries()){
    expect(m.tier).toBe("fast");
    expect(chain[0].input).toBeLessThanOrEqual(m.input);
    expect(chain[0].output).toBeLessThanOrEqual(m.output);
    if(i)expect(chain[i-1].input+chain[i-1].output).toBeLessThanOrEqual(m.input+m.output);
  }
  expect(routeModels(MODELS,MODELS[0],false)[0]).toBe(MODELS[0]);
});
it.each([
  [400,"API_KEY_INVALID","key"],[401,"","key"],[403,"","key"],[404,"","model"],
  [400,"thinkingLevel","format"],[400,"schema too large","format"],[400,"other","stop"],
  [429,"quota","stop"],[500,"upstream","stop"],[504,"timeout","stop"]
] as const)("classifies Gemini rejection %s %s",(code,details,action)=>{
  expect(rejected(code,details)).toBe(action);
});
it("explores different layouts without changing the site or family programme",()=>{
  const brief=toBrief(readHomeRequest("Indore 30 by 50 feet east road G+1, 3 bedrooms, parents on ground, no lift, puja, utility").answers);
  const source=generateHome(brief), before=JSON.stringify(source);
  const initial=choices(brief,source).map(o=>o.signature);
  const fresh=[1,2,3,4].flatMap(i=>choices(brief,source,[],null,i)).filter(o=>!initial.includes(o.signature));
  expect(fresh.length).toBeGreaterThan(0);
  for(const o of fresh){
    expect(o.issues).toEqual([]);
    expect(o.report.ok).toBe(true);
    expect(o.plans.flatMap(p=>p.rooms.filter(r=>r.kind==="bedroom"))).toHaveLength(3);
    expect(o.plans[0].width).toBe(source.plans[0].width);
  }
  expect(JSON.stringify(source)).toBe(before);
});

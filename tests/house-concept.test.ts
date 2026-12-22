import { describe, expect, it, vi } from "vitest";
import { decodeHouseConcept, generateFourHouseConcepts, generateHouseSlot, houseInput, housePoint, type HouseConcept } from "../src/lib/design-ai/house-concept";
import { HOUSE_MODEL, SCHEMAS } from "../src/lib/design-ai/contract";
import { DEFAULT_REQUIREMENTS, compass, type Requirements } from "../src/lib/requirements";
import { MM_PER_FT } from "../src/lib/units";
import { openingGeom } from "../src/lib/plan";

const req:Requirements={...DEFAULT_REQUIREMENTS,floors:1,bedrooms:1,bathrooms:1,facade:"Architect decides",plotW:30*MM_PER_FT,plotD:30*MM_PER_FT,facing:"s",parking:"none",mandir:false,utility:false,garden:false,sitout:false,dining:false,attachedMaster:false,connections:[],floorPlan:null,setbackMm:{front:0,rear:0,side:0,verified:true}};
type R=HouseConcept["floors"][number]["rooms"][number];
const room=(id:string,kind:R["kind"],x:number,y:number,w:number,d:number,doors:R["doors"]=[]):R=>({id,name:id,kind,zone:"Center",box:{x,y,w,d},flooring:"vitrified-tile",doors,windows:[],furniture:[],vastu_or_access_note:""});
const door=(wall:R["doors"][number]["wall"],offset_ft:number,entrance=false):R["doors"][number]=>({wall,offset_ft,width_ft:3,swing:"inward_left",entrance});
function concept(number=1,r=req):HouseConcept{
  const co=compass(r.facing),wall=(key:keyof typeof co)=>co[key].toUpperCase() as R["doors"][number]["wall"];
  const width=20+number; // independently different room dimensions
  return {design_number:number,archetype_name:"Concept "+number,design_philosophy:"Simple home",buildable_width_ft:30,buildable_depth_ft:30,conflict_resolutions:[],locked_core:{},
    floors:[{level_id:"L0",level_name:"Ground",slab_elevation_ft:0,floor_to_floor_ft:10,
      rooms:[room("Living","living",0,0,30,10,[door(wall("front"),5,true)]),
        room("Bedroom","bedroom",0,10,width,20,[door(wall("front"),1)]),
        room("Bath","toilet",width,10,30-width,20,[door(wall("front"),1)])],cantilever_balconies:[],open_cutouts:[]}],
    elevations:(["Front","Rear","Left","Right"] as const).map(side=>({side,compass_dir:wall(side.toLowerCase() as keyof typeof co),facade_materials:["Lime plaster"],architectural_features:["A quiet wall"],image_prompt:"Orthographic elevation",main_wall_color:"#abc123",window_frame_color:"#393939",elements:[]})),
    floor_plan_image_prompts:["Coordinate accurate plan"]};
}

describe("Gemini blank plot architecture",()=>{
  it("sends the actual review log and source requirements, not a predetermined plan",()=>{
    const r={...req,resolved:{"staff-toilet":"own"},decisions:[{id:"x",title:"Choose",answer:"Confirmed"}]};
    const input=houseInput(r);
    expect(input.requirements.review.log).toEqual(r.resolved);
    expect(input.requirements.source.requirements.decisions).toEqual(r.decisions);
    expect(input.geometry.buildable_width_ft).toBe(30);
    expect(SCHEMAS.house_concept).toBeDefined();
  });
  it.each(["n","s","e","w"] as const)("retains the actual geometry and compass openings facing %s",facing=>{
    const r={...req,facing};
    const c=concept(1,r),res=decodeHouseConcept(c,r,1);
    expect(res.errors).toEqual([]);
    const p=res.option!.plans[0];
    const entrance=p.openings.find(x=>x.entrance)!;
    expect(entrance.side).toBe(facing);
    expect(openingGeom(p,entrance)).not.toBeNull();
    expect(p.rooms).toHaveLength(3);
    expect(p.facadeDesign?.sides?.[facing]?.colors.main_wall).toBe("#abc123");
    expect(p.architecture?.floorImagePrompt).toBe("Coordinate accurate plan");
    expect(res.option?.report.ok).toBe(true);
    expect(housePoint(r,0,0)).not.toEqual(housePoint(r,30,30));
  });
  it("rejects room overlap, out-of-bounds furniture and unaligned locked core",()=>{
    const c=concept();c.floors[0].rooms[2].box.x=18;
    c.floors[0].rooms[1].furniture=[{label:"Bed",kind:"bed",box:{x:50,y:10,w:5,d:6},rotation_deg:0}];
    c.locked_core.staircase={x:1,y:1,w:7,d:11};
    const result=decodeHouseConcept(c,req,1);
    expect(result.option).toBeUndefined();
    expect(result.errors.join(" ")).toMatch(/overlaps/);
    expect(result.errors.join(" ")).toMatch(/furniture.*exceeds/);
    expect(result.errors.join(" ")).toMatch(/Staircase does not match/);
  });
  it("allows compact room dimensions as advisory instead of rewriting them",()=>{
    const c=concept();
    c.floors[0].rooms[1].box={x:0,y:10,w:4,d:20};
    c.floors[0].rooms[2].box={x:4,y:10,w:26,d:20};
    const res=decodeHouseConcept(c,req,1);
    expect(res.errors).toEqual([]);
    expect(res.option?.plans[0].rooms[1].w).toBeCloseTo(4*MM_PER_FT,0);
    expect(res.option?.warnings.some(w=>w.includes("needs")||w.includes("smaller"))).toBe(true);
  });
  it("checks real vertical alignment across levels, without a generated grid",()=>{
    const r:Requirements={...req,floors:2};
    const c=concept(1,r);
    const f=c.floors[0];
    f.rooms[0].box={x:6,y:0,w:24,d:10};
    f.rooms[1].doors=[door("S",7)];
    const stair=room("Staircase","stair",0,0,6,10,[door("E",1)]);
    stair.core_role="staircase";f.rooms.push(stair);
    c.locked_core.staircase={...stair.box};
    const upper=structuredClone(f);upper.level_id="L1";upper.level_name="First";upper.slab_elevation_ft=10;
    upper.rooms[0].doors=[];c.floors.push(upper);c.floor_plan_image_prompts.push("First floor");
    expect(decodeHouseConcept(c,r,1).errors).toEqual([]);
    upper.rooms[3].box.x=1;
    expect(decodeHouseConcept(c,r,1).errors.join(" ")).toMatch(/Staircase does not match locked_core/);
  });
  it("starts four independent calls before any one is resolved",async()=>{
    const resolvers: (()=>void)[]=[];
    const call=vi.fn(async body=>{
      const n=(body.input as {design_number:number}).design_number;
      await new Promise<void>(resolve=>resolvers.push(resolve));
      expect(body.model).toBe(HOUSE_MODEL);
      expect(body.task).toBe("house_concept");
      return {ok:true,json:concept(n),model:HOUSE_MODEL};
    });
    const promise=generateFourHouseConcepts(req,{call,ledger:()=>{}});
    expect(resolvers).toHaveLength(4);resolvers.forEach(resolve=>resolve());
    const results=await promise;
    expect(results.map(x=>x.status)).toEqual(["ready","ready","ready","ready"]);
    expect(new Set(results.map(x=>x.option?.signature)).size).toBe(4);
  });
  it("retries a malformed geometry with original JSON and exact errors, then refuses exhausted invalid options",async()=>{
    const bad=concept();bad.floors[0].rooms[2].box.x=19;
    const call=vi.fn().mockResolvedValueOnce({ok:true,json:bad}).mockResolvedValueOnce({ok:true,json:concept()});
    const s=await generateHouseSlot(req,1,{call,ledger:()=>{}});
    expect(s.status).toBe("ready");expect(s.attempt).toBe(2);
    expect(call.mock.calls[1][0].input.repair.errors.join(" ")).toMatch(/overlaps/);
    expect(call.mock.calls[1][0].input.repair.previous_design).toEqual(bad);
    const s2=await generateHouseSlot(req,1,{call:async()=>({ok:true,json:bad}),ledger:()=>{}});
    expect(s2.status).toBe("failed");expect(s2.attempt).toBe(3);expect(s2.option).toBeUndefined();
  });
  it("does not switch to a local plan on provider failure",async()=>{
    const call=vi.fn().mockResolvedValue({ok:false,error:"Quota reached"});
    const s=await generateHouseSlot(req,1,{call,ledger:()=>{}});
    expect(s.status).toBe("failed");expect(s.option).toBeUndefined();expect(call).toHaveBeenCalledTimes(1);
  });
});

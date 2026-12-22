// The AI owns the architecture. This adapter only validates coordinates and translates them into
// Nightingale's editable mm model; no local generator, grid solver, automatic doors or facade presets.
import { z } from "zod";
import { ROOM_KINDS, FURNITURE_KINDS, HOUSE_MODEL } from "./contract";
import { projectData } from "../project-data";
import { compass, lowerLevel, toBrief, SPACE_CONN_NAME, type Generated, type Requirements } from "../requirements";
import { envelopeOf } from "./grid";
import { levelName, reportFor, roomProgramme, type GenReport } from "../generator";
import { FLOOR_MATERIALS } from "../library";
import { defaultParams, type FurnitureKind } from "../furniture";
import { findGaps, findOverlaps, isUnbuilt, openingGeom, opensBetween, unreachableRooms, type Opening, type Plan, type Rect, type Room, type Side } from "../plan";
import { frontOpenings } from "../road";
import { facadeOf, type FacadeElement, type FacadeDesign, type ArchitectureFace } from "../facade";
import { MM_PER_FT } from "../units";
import { edgeCaller, type Caller } from "./client";
import { addToLedger, costOf, type CallRecord } from "./cost";
import { reviewText } from "../brief-review";

export const ARCHETYPES = [
  "Daylight & Courtyard-Driven: prioritise light, cross-ventilation and a courtyard if appropriate",
  "Space-Maximized & Linear Efficiency: use compact circulation and maximise usable rooms",
  "Zoned Privacy & Acoustic Separation: separate public, private and noisy activities",
  "Resort / Indoor-Outdoor Living: connect rooms to outdoor space where the plot allows",
] as const;
const coreNames = ["staircase","lift_shaft","primary_wet_shaft","secondary_wet_shaft"] as const;
const coreLabels = { staircase:"Staircase", lift_shaft:"Lift", primary_wet_shaft:"Primary wet shaft", secondary_wet_shaft:"Secondary wet shaft" };
const box = z.object({ x:z.number(),y:z.number(),w:z.number().positive(),d:z.number().positive() });
const str = z.string().min(1).max(8000);
const wall = z.enum(["N","S","E","W"]);
const strings = z.array(str).max(100);
const offset = { wall,offset_ft:z.number().nonnegative(),width_ft:z.number().positive() };
const room = z.object({
  id:str,name:str,kind:z.enum(ROOM_KINDS),zone:z.enum(["N","S","E","W","NE","NW","SE","SW","Center"]),
  core_role:z.enum(coreNames).optional(),box,flooring:str,
  doors:z.array(z.object({...offset,swing:z.enum(["inward_left","inward_right","outward_left","outward_right","sliding","opening"]),entrance:z.boolean().optional()})).max(30),
  windows:z.array(z.object({...offset,sill_ft:z.number().nonnegative(),lintel_ft:z.number().positive()})).max(30),
  furniture:z.array(z.object({label:str,kind:z.enum([...FURNITURE_KINDS,"car"]),box,rotation_deg:z.union([z.literal(0),z.literal(90),z.literal(180),z.literal(270)])})).max(80),
  vastu_or_access_note:z.string().max(8000),
});
const hex=z.string().regex(/^#[0-9a-f]{6}$/i);
const element=z.object({t:z.enum(["band","volume","screen","clad","pergola","uplight"]),from:z.number().int(),to:z.number().int(),x0:z.number().optional(),x1:z.number().optional(),project:z.number().optional(),depth:z.number().optional(),spacing:z.number().optional(),kind:z.enum(["louver","fin","jaali"]).optional(),framed:z.boolean().optional(),colour:hex.optional(),kelvin:z.number().optional()});
const conceptSchema=z.object({
  design_number:z.number().int().min(1).max(4),archetype_name:str,design_philosophy:str,buildable_width_ft:z.number().positive(),buildable_depth_ft:z.number().positive(),conflict_resolutions:strings,
  locked_core:z.object({staircase:box.optional(),lift_shaft:box.optional(),primary_wet_shaft:box.optional(),secondary_wet_shaft:box.optional(),mandir_sky_cutout:box.optional()}),
  floors:z.array(z.object({level_id:str,level_name:str,slab_elevation_ft:z.number(),floor_to_floor_ft:z.number().positive(),rooms:z.array(room).min(1).max(150),cantilever_balconies:z.array(room).max(30),open_cutouts:z.array(box).max(30)})).min(1).max(6),
  elevations:z.array(z.object({side:z.enum(["Front","Rear","Left","Right"]),compass_dir:wall,facade_materials:strings,architectural_features:strings,image_prompt:str,main_wall_color:hex,window_frame_color:hex,elements:z.array(element).max(24)})).length(4),
  floor_plan_image_prompts:strings,
});
export type HouseConcept = z.infer<typeof conceptSchema>;
type Box = z.infer<typeof box>;
type RoomSpec = z.infer<typeof room>;
type Face = HouseConcept["elevations"][number];
export type HouseOption = Generated & { concept:HouseConcept; warnings:string[]; signature:string; model:string };
const EPS=.05, mm=(v:number)=>Math.round(v*MM_PER_FT), ft=(v:number)=>v/MM_PER_FT;
const level=(id:string)=>id==="B1"||id==="L-1"?-1:/^L[0-4]$/.test(id)?Number(id.slice(1)):NaN;
const sameBox=(a:Box,b:Box)=>Math.abs(a.x-b.x)<.00001&&Math.abs(a.y-b.y)<.00001&&Math.abs(a.w-b.w)<.00001&&Math.abs(a.d-b.d)<.00001;
const inside=(a:Box,b:Box)=>a.x>=b.x-EPS&&a.y>=b.y-EPS&&a.x+a.w<=b.x+b.w+EPS&&a.y+a.d<=b.y+b.d+EPS;
export const boxesOverlap=(a:Box,b:Box)=>a.x<b.x+b.w-EPS&&a.x+a.w>b.x+EPS&&a.y<b.y+b.d-EPS&&a.y+a.d>b.y+EPS;
const faceKey={Front:"front",Rear:"rear",Left:"left",Right:"right"} as const;
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,"");

export function houseInput(r:Requirements) {
  const brief=toBrief(r), e=envelopeOf(brief), c=compass(r.facing);
  const W=ft(r.plotW-2*e.side), D=ft(r.plotD-e.front-e.rear);
  const cleaned={...r,name:"",members:r.members.map(m=>({...m,label:m.kind})),notes:reviewText(r.notes),vastuNotes:reviewText(r.vastuNotes)};
  const expected_levels=Array.from({length:r.floors},(_,i)=>i);
  const parkingDecision=r.resolved["parking-level"]??r.decisions.findLast(d=>d.id==="parking-level")?.answer??"";
  const decidedBasement=/keep a basement for staff, water and services/i.test(parkingDecision);
  if(lowerLevel(r)==="basement"||decidedBasement)expected_levels.unshift(-1);
  return {
    requirements:projectData(cleaned,null),
    geometry:{buildable_width_ft:W,buildable_depth_ft:D,plot_width_ft:ft(r.plotW),plot_depth_ft:ft(r.plotD),setbacks_ft:{front:ft(e.front),rear:ft(e.rear),left:ft(e.side),right:ft(e.side),verified:r.setbackMm.verified},compass:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v.toUpperCase()])),expected_levels,stair_required:expected_levels.length>1,lift_required:r.lift&&r.floors>1},
    advisory_programme:roomProgramme(brief).map(f=>({floor:f.floor,rooms:f.rooms.map(s=>({name:s.name,kind:s.kind,usual_area_sqft:s.area*10.7639}))})),
    flooring_ids:FLOOR_MATERIALS.map(f=>({id:f.id,name:f.name})),
  };
}
/** Convert front-left local feet to true north-up world mm, including plot setbacks. */
export function housePoint(r:Requirements,x:number,y:number) {
  const e=envelopeOf(toBrief(r)), W=r.plotW-2*e.side,D=r.plotD-e.front-e.rear;
  const X=mm(x),Y=mm(y);
  switch(r.facing) {
    case "s":return [e.x+X,e.y+D-Y] as const;
    case "n":return [e.x+W-X,e.y+Y] as const;
    case "w":return [e.x+Y,e.y+X] as const;
    case "e":return [e.x+D-Y,e.y+W-X] as const;
  }
}
function worldBox(r:Requirements,b:Box):Rect {
  const a=housePoint(r,b.x,b.y),c=housePoint(r,b.x+b.w,b.y+b.d);
  return {x:Math.min(a[0],c[0]),y:Math.min(a[1],c[1]),w:Math.abs(a[0]-c[0]),h:Math.abs(a[1]-c[1])};
}
function doorPoints(r:Requirements,b:Box,side:Side,off:number,width:number) {
  const c=compass(r.facing);
  const a=side===c.front?[b.x+off,b.y]:side===c.rear?[b.x+off,b.y+b.d]:side===c.left?[b.x,b.y+off]:[b.x+b.w,b.y+off];
  const alongX=side===c.front||side===c.rear;
  const p=housePoint(r,a[0],a[1]),q=housePoint(r,a[0]+(alongX?width:0),a[1]+(alongX?0:width));
  return {p,q};
}
function toOpening(r:Requirements,s:RoomSpec,rr:Room,o:RoomSpec["doors"][number]|RoomSpec["windows"][number],id:string):Opening {
  const side=o.wall.toLowerCase() as Side;
  const {p,q}=doorPoints(r,s.box,side,o.offset_ft,o.width_ft);
  const hor=side==="n"||side==="s",axis=hor?0:1;
  const base=hor?rr.x:rr.y;
  const window="sill_ft" in o;
  const reverse=p[axis]>q[axis];
  const hinge=!window && (o.swing.endsWith("right")!==reverse)?"end":"start";
  return {id,roomId:rr.id,side,offset:Math.min(p[axis],q[axis])-base,width:Math.abs(q[axis]-p[axis]),kind:window?"window":o.swing==="opening"||o.swing==="sliding"?"opening":"door",height:window?mm(o.lintel_ft-o.sill_ft):2100,sill:window?mm(o.sill_ft):0,
    ...(!window?{swing:o.swing.startsWith("outward")?"out" as const:"in" as const,hinge:hinge as "start"|"end",entrance:o.entrance===true}:{})};
}
function faceDesign(f:Face,floorCount:number,errors:string[]):ArchitectureFace {
  const elements:FacadeElement[]=[];
  for(const e of f.elements) {
    if(e.from<0||e.to<e.from||e.to>=floorCount){errors.push(f.side+" elevation element has invalid floor range.");continue;}
    const span={x0:e.x0??0,x1:e.x1??1,from:e.from,to:e.to,colour:e.colour};
    if(span.x0<0||span.x1>1||span.x0>=span.x1){errors.push(f.side+" elevation element has invalid span.");continue;}
    const valid=(n:number|undefined,lo:number,hi:number):n is number=>n!==undefined&&n>=lo&&n<=hi;
    if(e.t==="clad")elements.push({...span,t:e.t});
    else if(e.t==="band"&&valid(e.project,.01,1.2))elements.push({t:e.t,from:e.from,to:e.to,project:e.project,colour:e.colour});
    else if(e.t==="volume"&&valid(e.project,.01,1.2))elements.push({...span,t:e.t,project:e.project});
    else if(e.t==="screen"&&e.kind&&valid(e.spacing,.08,1.5))elements.push({...span,t:e.t,kind:e.kind,spacing:e.spacing,framed:e.framed});
    else if(e.t==="pergola"&&valid(e.depth,.1,2)&&valid(e.spacing,.08,1.5))elements.push({...span,t:e.t,depth:e.depth,spacing:e.spacing});
    else if(e.t==="uplight"&&valid(e.kelvin,1800,6500))elements.push({...span,t:e.t,kelvin:e.kelvin});
    else errors.push(f.side+" elevation has invalid "+e.t+" parameters.");
  }
  return {label:f.side,concept:{language:f.architectural_features.join(" · "),elements},colors:{main_wall:f.main_wall_color,window_frame:f.window_frame_color},materials:f.facade_materials,features:f.architectural_features,imagePrompt:f.image_prompt};
}

/** Only hard geometry or a lost requested programme blocks rendering. Comfort/standards checks are
 * advisory, never resize a room here. A concept is not approval or construction documentation. */
export function decodeHouseConcept(raw:unknown,r:Requirements,number:number,input=houseInput(r)):{option?:HouseOption;errors:string[]} {
  const parsed=conceptSchema.safeParse(raw);
  if(!parsed.success)return {errors:parsed.error.issues.slice(0,15).map(x=>x.path.join(".")+": "+x.message)};
  const c=parsed.data,g=input.geometry,errors:string[]=[],warnings:string[]=[];
  if(c.design_number!==number)errors.push("Return design_number "+number+".");
  if(Math.abs(c.buildable_width_ft-g.buildable_width_ft)>EPS||Math.abs(c.buildable_depth_ft-g.buildable_depth_ft)>EPS)errors.push("Buildable envelope must match "+g.buildable_width_ft+" x "+g.buildable_depth_ft+" ft.");
  const envelope={x:0,y:0,w:g.buildable_width_ft,d:g.buildable_depth_ft};
  const actualLevels=c.floors.map(f=>level(f.level_id)).sort((a,b)=>a-b);
  if(JSON.stringify(actualLevels)!==JSON.stringify(g.expected_levels))errors.push("Expected exactly levels "+g.expected_levels.join(", ")+" (B1, L0, L1 etc).");
  if(g.stair_required&&!c.locked_core.staircase)errors.push("A multi-level home needs a locked stair.");
  if(g.lift_required&&!c.locked_core.lift_shaft)errors.push("Requested lift missing from locked_core.");
  if(!g.lift_required&&c.locked_core.lift_shaft)errors.push("Lift was not requested; omit it.");
  if(c.floor_plan_image_prompts.length!==c.floors.length)errors.push("Return one floor plan image prompt per floor.");
  const faces:Partial<Record<Side,ArchitectureFace>>={};
  for(const f of c.elevations){
    const side=compass(r.facing)[faceKey[f.side]];
    if(f.compass_dir.toLowerCase()!==side||faces[side])errors.push(f.side+" elevation has wrong or repeated compass side.");
    faces[side]=faceDesign(f,r.floors,errors);
  }
  const ordered=[...c.floors].sort((a,b)=>level(a.level_id)-level(b.level_id));
  const e=envelopeOf(toBrief(r)), plans:Plan[]=[];
  const facade:FacadeDesign={style:facadeOf(r.facade),colors:faces[r.facing]?.colors??{},concept:faces[r.facing]?.concept,sides:faces,notes:[c.design_philosophy,...c.conflict_resolutions]};
  for(let i=0;i<ordered.length;i++){
    const f=ordered[i],li=level(f.level_id),tag="["+f.level_id+"] ";
    const prev=ordered[i-1];
    if((li===0&&Math.abs(f.slab_elevation_ft)>EPS)||(prev&&Math.abs(prev.slab_elevation_ft+prev.floor_to_floor_ft-f.slab_elevation_ft)>EPS))errors.push(tag+"Slab elevations are not a continuous stack with L0=0.");
    if(f.floor_to_floor_ft<7||f.floor_to_floor_ft>30)errors.push(tag+"Floor-to-floor height outside representable range.");
    const rs=[...f.rooms,...f.cantilever_balconies], ids=new Set<string>();
    const parts=[...rs.map(s=>({name:s.name,box:s.box})),...f.open_cutouts.map((b,n)=>({name:"Open-to-sky cutout "+(n+1),box:b}))];
    for(let j=0;j<parts.length;j++){
      const a=parts[j];
      // No unverified projections into setbacks. The user can adjust the brief and request another run.
      if(!inside(a.box,envelope))errors.push(tag+a.name+" exceeds buildable envelope.");
      for(const b of parts.slice(j+1))if(boxesOverlap(a.box,b.box))errors.push(tag+a.name+" overlaps "+b.name+".");
    }
    for(const role of coreNames){
      const locked=c.locked_core[role], matches=rs.filter(s=>s.core_role===role);
      if(locked?(matches.length!==1||!sameBox(matches[0].box,locked)):matches.length>0)errors.push(tag+coreLabels[role]+" does not match locked_core exactly.");
      if(matches[0]&&(role==="staircase"?matches[0].kind!=="stair":matches[0].kind!=="other"))errors.push(tag+coreLabels[role]+" has wrong room kind.");
    }
    const expectedCore=rs.filter(s=>s.kind==="stair"||normalize(s.name)==="lift");
    if(expectedCore.some(s=>!s.core_role))errors.push(tag+"Stair or lift without core_role.");
    const rooms:Room[]=[],openings:Opening[]=[],furniture:Plan["furniture"]=[];
    const plan:Plan={version:2,name:levelName(li),level:li,width:e.W,height:e.H,footprint:{x:e.x,y:e.y,w:e.w,h:e.h},wallHeight:mm(f.floor_to_floor_ft)-150,rooms,openings,furniture,lights:[],palette:{},city:r.city,facing:r.facing,style:r.style,facade:facade.style,facadeDesign:facade,architecture:{designNumber:number,name:c.archetype_name,model:HOUSE_MODEL,philosophy:c.design_philosophy,floorImagePrompt:c.floor_plan_image_prompts[c.floors.indexOf(f)]??"",conflicts:c.conflict_resolutions},revision:"A",notes:[c.archetype_name,c.design_philosophy,...c.conflict_resolutions,...rs.map(s=>s.vastu_or_access_note).filter(Boolean)]};
    for(const s of rs){
      if(ids.has(s.id))errors.push(tag+"Repeated room id "+s.id+".");ids.add(s.id);
      const key=f.level_id+"-"+s.id;
      const rr:Room={id:key,name:s.core_role?coreLabels[s.core_role]:s.name,kind:s.kind==="void"?"balcony":s.kind,...worldBox(r,s.box),wallColor:"warm-white",floor:FLOOR_MATERIALS.some(m=>m.id===s.flooring)?s.flooring:"vitrified-tile",...(s.kind==="void"||s.core_role?.includes("wet_shaft")?{voidSpace:true}: {})};
      if(!FLOOR_MATERIALS.some(m=>m.id===s.flooring)&&!isUnbuilt(rr))warnings.push(tag+s.name+": flooring "+s.flooring+" needs catalogue matching.");
      if(rr.w<1||rr.h<1)errors.push(tag+s.name+" is too small to draw.");
      rooms.push(rr);
      const ops=[...s.doors,...s.windows];
      for(let n=0;n<ops.length;n++){
        const o=ops[n],side=o.wall.toLowerCase() as Side;
        const map=compass(r.facing),run=side===map.front||side===map.rear?s.box.w:s.box.d;
        if(o.offset_ft+o.width_ft>run+EPS||("sill_ft" in o&&(o.lintel_ft<=o.sill_ft||mm(o.lintel_ft)>plan.wallHeight))){errors.push(tag+s.name+" opening "+(n+1)+" exceeds wall bounds.");continue;}
        const op=toOpening(r,s,rr,o,key+"-o"+n);
        if(op.offset<0||op.width<=0||op.offset+op.width>(side==="n"||side==="s"?rr.w:rr.h)||op.height+op.sill>plan.wallHeight){errors.push(tag+s.name+" opening "+(n+1)+" is not drawable.");continue;}
        openings.push(op);
      }
      for(let n=0;n<s.furniture.length;n++){
        const item=s.furniture[n];
        if(!inside(item.box,s.box)||isUnbuilt(rr)){errors.push(tag+s.name+" furniture "+item.label+" exceeds room bounds.");continue;}
        const rect=worldBox(r,item.box);
        const turn=({s:0,n:180,e:270,w:90})[r.facing];
        furniture.push({id:key+"-f"+n,roomId:key,kind:item.kind as FurnitureKind,...rect,rot:((item.rotation_deg+turn)%360) as 0|90|180|270,params:defaultParams(item.kind as FurnitureKind,rect.w,rect.h)});
      }
    }
    for(const [n,b] of f.open_cutouts.entries())rooms.push({id:f.level_id+"-void-"+n,name:"Open-to-sky cutout",kind:"balcony",...worldBox(r,b),wallColor:"warm-white",floor:"vitrified-tile",voidSpace:true});
    // Do not invent connections. Verify each entrance is genuinely on the road-facing exterior and
    // check room reachability using the openings that Gemini actually specified.
    const entra=openings.filter(o=>o.entrance);
    if(li===0&&(entra.length!==1||entra[0].side!==r.facing||!frontOpenings([plan],r.facing).some(o=>o.id===entra[0].id)))errors.push(tag+"Mark exactly one road-facing exterior ground entrance.");
    if(li!==0&&entra.length)errors.push(tag+"Only L0 has the main entrance.");
    const duplicate=new Set<string>();
    for(const o of [...openings]){
      const geom=openingGeom(plan,o);if(!geom)continue;
      const sig=[geom.x1,geom.y1,geom.x2,geom.y2,o.kind,o.sill,o.height].join(",");
      if(duplicate.has(sig)){openings.splice(openings.indexOf(o),1);continue;}duplicate.add(sig);
      if(o.kind==="window"&&rooms.some(q=>q.id!==o.roomId&&!isUnbuilt(q)&&q.kind!=="balcony"&&q.kind!=="garden"&&opensBetween(plan,{...o,kind:"opening"})?.[1].id===q.id))warnings.push(tag+geom.room.name+" has a window onto an enclosed room; check daylight.");
    }
    for(let a=0;a<openings.length;a++)for(const b of openings.slice(a+1)){
      const first=openings[a],u=openingGeom(plan,first),v=openingGeom(plan,b);
      if(!u||!v||u.horiz!==v.horiz||Math.abs((u.horiz?u.y1:u.x1)-(v.horiz?v.y1:v.x1))>1)continue;
      const overlap=Math.min(u.horiz?u.x2:u.y2,v.horiz?v.x2:v.y2)-Math.max(u.horiz?u.x1:u.y1,v.horiz?v.x1:v.y1);
      const height=Math.min(first.sill+first.height,b.sill+b.height)-Math.max(first.sill,b.sill);
      if(overlap>15&&height>15)errors.push(tag+"Conflicting openings on "+u.room.name+" / "+v.room.name+".");
    }
    const unreached=unreachableRooms(plan);
    if(unreached.length)errors.push(tag+"No connected route to "+unreached.map(x=>x.name).join(", ")+".");
    if(findOverlaps(plan,15).length)errors.push(tag+"Overlapping converted rectangles.");
    const gaps=findGaps(plan,25);
    if(gaps.length)warnings.push(tag+"Unassigned open area; verify slab/partition layout ("+(gaps.reduce((a,b)=>a+b.w*b.h,0)/1e6).toFixed(2)+" m²).");
    plans.push(plan);
  }
  if(r.mandir && (r.mandirAbove==="open-sky"||r.mandirAbove==="own-roof")){
    for(let i=0;i<ordered.length;i++)for(const m of ordered[i].rooms.filter(s=>s.kind==="puja"))for(const f of ordered.slice(i+1)){
      if(!f.open_cutouts.some(b=>sameBox(b,m.box)))errors.push("["+f.level_id+"] Mandir cutout must match "+m.name+" above "+ordered[i].level_id+".");
    }
  }
  const count=(kind:string)=>ordered.filter(f=>level(f.level_id)>=0).reduce((n,f)=>n+f.rooms.filter(s=>s.kind===kind&&!s.core_role).length,0);
  if(count("bedroom")<r.bedrooms)errors.push("Missing requested bedrooms: "+count("bedroom")+" of "+r.bedrooms+".");
  if(count("toilet")<r.bathrooms)errors.push("Missing requested bathrooms: "+count("toilet")+" of "+r.bathrooms+".");
  if(r.floorUse==="flats")for(const f of ordered.filter(f=>level(f.level_id)>=0&&!(r.stilt&&level(f.level_id)===0))){
    if(f.rooms.filter(s=>s.kind==="bedroom").length<r.bedrooms||f.rooms.filter(s=>s.kind==="toilet").length<r.bathrooms)errors.push("["+f.level_id+"] Missing requested bedrooms/bathrooms per flat.");
  }
  if(r.mandir&&!ordered.some(f=>f.rooms.some(s=>s.kind==="puja")))errors.push("Requested mandir is missing.");
  if(r.floorPlan&&r.floorUse!=="flats")for(const [i,f] of r.floorPlan.entries()){
    const have=ordered.find(x=>level(x.level_id)===i)?.rooms??[];
    if(have.filter(s=>s.kind==="bedroom").length<f.beds||have.filter(s=>s.kind==="toilet").length<f.baths)errors.push("[L"+i+"] Confirmed bedroom/bathroom allocation not met.");
    for(const k of f.spaces){
      const name=SPACE_CONN_NAME[k]??k;
      const match=have.some(s=>normalize(s.name).includes(normalize(name))||([["living","living"],["dining","dining"],["kitchen","kitchen"],["puja","puja"],["utility","utility"],["study","study"],["store","store"],["garden","garden"],["sitout","sitout"],["parking","porch"],["lounge","living"]] as const).some(([a,b])=>a===k&&s.kind===b));
      if(!match&&!(k==="parking"&&r.parkingAt==="basement"))warnings.push("[L"+i+"] Check requested "+name+": no clearly labelled space in this design.");
    }
    for(const name of f.own??[])if(!have.some(s=>normalize(s.name)===normalize(name)))errors.push("[L"+i+"] Missing custom room "+name+".");
  }
  if(errors.length)return {errors:[...new Set(errors)]};
  const brief=toBrief(r),base=reportFor(plans,brief);
  // The old report estimates typical dimensions; preserve them as review notes, never as a substitute layout.
  for(const slot of input.advisory_programme)for(const target of slot.rooms){
    const actual=plans.find(p=>p.level===slot.floor)?.rooms.find(s=>normalize(s.name)===normalize(target.name));
    if(actual&&actual.w*actual.h/1e6*10.7639<target.usual_area_sqft*.9)warnings.push(levelName(slot.floor)+" · "+actual.name+" is smaller than usual ("+Math.round(actual.w*actual.h/1e6*10.7639)+" vs "+Math.round(target.usual_area_sqft)+" sq ft).");
  }
  if(!r.setbackMm.verified)warnings.push("Setbacks are provisional. Verify local approvals and site measurements.");
  warnings.push(...base.checks.filter(x=>!x.ok).map(x=>x.detail),...base.vastu.filter(x=>!x.ok).map(x=>"Vastu: "+x.label),...(base.connections??[]).filter(x=>!x.ok).map(x=>x.a+" / "+x.b+": "+x.detail));
  const report:GenReport={...base,ok:true,errors:[],warnings:[...new Set([...warnings,...c.conflict_resolutions])],checks:base.checks.map(x=>!x.ok?{...x,soft:true}:x)};
  const signature=JSON.stringify(plans.map(p=>p.rooms.filter(x=>!isUnbuilt(x)).map(x=>[x.kind,Math.round(x.x/100),Math.round(x.y/100),Math.round(x.w/100),Math.round(x.h/100)]).sort()));
  return {errors:[],option:{plans,report,concept:c,warnings:report.warnings,signature,model:HOUSE_MODEL}};
}

export type HouseSlot={number:number;status:"generating"|"retrying"|"ready"|"failed";attempt:number;option?:HouseOption;errors?:string[];records:CallRecord[]};
export type HouseRunOpts={call?:Caller;ledger?:(r:CallRecord)=>void;onUpdate?:(slot:HouseSlot)=>void;maxRetries?:number;isCancelled?:()=>boolean;seen?:Map<string,number>};
/** Four parallel calls; each slot gets its own repair loop and retains independent failure state. */
export async function generateHouseSlot(r:Requirements,number:number,o:HouseRunOpts={}):Promise<HouseSlot>{
  const input=houseInput(r),records:CallRecord[]=[],call=o.call??edgeCaller,seen=o.seen??new Map<string,number>();
  let errors:string[]=[],previous:unknown;
  const update=(status:HouseSlot["status"],attempt:number,option?:HouseOption):HouseSlot=>{
    const slot={number,status,attempt,option,errors:[...errors],records:[...records]};
    if(!o.isCancelled?.())o.onUpdate?.(slot);return slot;
  };
  if(!Number.isFinite(input.geometry.buildable_width_ft)||!Number.isFinite(input.geometry.buildable_depth_ft)||input.geometry.buildable_width_ft<=0||input.geometry.buildable_depth_ft<=0){errors=["Plot dimensions and setbacks leave no positive buildable footprint. Edit the site dimensions."];return update("failed",0);}
  for(let attempt=1;attempt<=1+Math.max(0,Math.min(2,o.maxRetries??2));attempt++){
    if(o.isCancelled?.())return update("failed",attempt);
    update(attempt===1?"generating":"retrying",attempt);
    try{
      const reply=await call({action:"generate",task:"house_concept",model:HOUSE_MODEL,max_output:32768,input:{...input,design_number:number,archetype:ARCHETYPES[number-1],...(attempt>1?{repair:{errors:errors.slice(0,15),previous_design:previous}}:{})}});
      const checked=reply.ok?decodeHouseConcept(reply.json,r,number,input):{errors:[reply.error??reply.parse_error??"Gemini did not return valid JSON."]};
      errors=checked.errors;previous=reply.json;
      const option=checked.option;
      if(option&&reply.model&&reply.model!==HOUSE_MODEL)errors.push("Unexpected model "+reply.model+"; expected "+HOUSE_MODEL+".");
      if(option&&seen.has(option.signature)&&seen.get(option.signature)!==number)errors.push("Layout duplicates design "+seen.get(option.signature)+". Change room adjacency and core placement, not just facade colours.");
      const stair=option?.concept.locked_core.staircase;
      const coreKey=stair?"core:"+[stair.x,stair.y,stair.w,stair.d].map(x=>Math.round(x*10)).join(","):null;
      if(coreKey&&seen.has(coreKey)&&seen.get(coreKey)!==number)errors.push("Stair core duplicates design "+seen.get(coreKey)+". Try another core position while preserving alignment within this concept.");
      const valid=!!option&&!errors.length;
      const record:CallRecord={...costOf(reply.usage,reply.model??HOUSE_MODEL),at:new Date().toISOString(),project:"",task:"house_concept",scope:"Concept "+number,model:reply.model??HOUSE_MODEL,retries:attempt-1,latencyMs:reply.latency_ms??0,status:valid?"success":reply.ok?"invalid":"failed",valid,errors:errors.length};
      records.push(record);try{(o.ledger??addToLedger)(record);}catch{/* storage failure must not discard valid design */}
      if(o.isCancelled?.())return update("failed",attempt);
      if(valid&&option){seen.set(option.signature,number);if(coreKey)seen.set(coreKey,number);return update("ready",attempt,option);}
      if(!reply.ok&&!reply.parse_error)return update("failed",attempt);
    }catch(e){errors=[e instanceof Error?e.message:"Design service unavailable."];return update("failed",attempt);}
  }
  return update("failed",1+Math.max(0,Math.min(2,o.maxRetries??2)));
}
export async function generateFourHouseConcepts(r:Requirements,o:HouseRunOpts={}){
  const seen=o.seen??new Map<string,number>();
  return Promise.all([1,2,3,4].map(n=>generateHouseSlot(r,n,{...o,seen})));
}

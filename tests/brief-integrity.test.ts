import {expect,it} from "vitest";
import {chooseParking,DEFAULT_REQUIREMENTS as base,setParkingAt,syncFloorPlan,toBrief,type Requirements} from "../src/lib/requirements";
import {generateHome,type FloorSpec} from "../src/lib/generator";
import {opensBetween} from "../src/lib/plan";
import {readRequirementsFile,sheetPayload,sheetDataTag} from "../src/lib/requirements-file";
import {reviewIssues} from "../src/lib/discovery";
import {layoutInput} from "../src/lib/design-ai/input";

function sample():Requirements {
  const floorPlan:FloorSpec[]=[
    {beds:2,baths:3,spaces:["drawing"],rooms:[{type:"parents",attached:true,dressing:true},{type:"guest",attached:true,dressing:true}]},
    {beds:0,baths:1,spaces:["living","kitchen","dining","puja","garden","utility","store"],rooms:[]},
    {beds:3,baths:3,spaces:[],rooms:(["master","master","kids"] as const).map(type=>({type,attached:true,dressing:true,balcony:true,study:true}))}
  ];
  return syncFloorPlan({...base,floors:3,plotW:18288,plotD:12192,floorPlan,basement:true,staffAt:"parking",staffToilet:"own",
    parking:"none",lift:true,bedSize:"king",diningSeats:12,drawingSeats:10,kitchen:"open",
    setbackMm:{front:1524,side:1524,rear:1524,verified:false},
    connections:[{a:"Living room",b:"Dining",how:"direct"},{a:"Mandir",b:"Garden",how:"direct"},{a:"Garden",b:"Living room",how:"direct"}]});
}
it("preserves a service-only basement and its staff placement across both export formats",()=>{
  const r=sample();
  for(const text of [JSON.stringify({source:sheetPayload(r)}),sheetDataTag(r)]){
    const parsed=readRequirementsFile(text);
    if(!parsed.ok)throw Error(parsed.error);
    expect(toBrief(parsed.requirements)).toMatchObject({basement:true,staffBelow:true,parking:"none"});
    expect(reviewIssues(parsed.requirements).filter(i=>i.id.startsWith("garden-"))).toEqual([]);
  }
});
it("keeps vehicle count independent of the ground-floor switches",()=>{
  const r=setParkingAt(chooseParking(sample(),"two-cars"),"basement");
  expect(syncFloorPlan(r).parking).toBe("two-cars");
  expect(r.floorPlan![0].spaces).not.toContain("parking");
  expect(setParkingAt(r,"ground").floorPlan![0].spaces).toContain("parking");
  expect(chooseParking(r,"none").parking).toBe("none");
  expect(layoutInput(toBrief(r)).grid_rules.parking.count).toBe(2);
});
it.each(["w","e","n","s"] as const)("checks doors, room contents and floor assignments facing %s",facing=>{
  const r=setParkingAt(chooseParking(sample(),"two-cars"),"basement");
  const g=generateHome({...toBrief(r),facing,quick:true});
  expect(g.report.ok).toBe(true);
  const [base,ground,family,privateFloor]=g.plans;
  expect(base.furniture.filter(f=>f.kind==="car")).toHaveLength(2);
  expect(base.rooms.map(r=>r.name)).toEqual(expect.arrayContaining(["Staff room","Staff toilet"]));
  expect(ground.rooms.filter(r=>!r.site && r.kind==="garden")).toHaveLength(0);
  expect(family.rooms.some(r=>r.name==="Garden")).toBe(true);
  expect(family.furniture.filter(f=>f.kind==="dining-chair")).toHaveLength(12);
  for(const bed of ground.rooms.filter(r=>r.kind==="bedroom")){
    const doors=ground.openings.filter(o=>o.kind!=="window").map(o=>opensBetween(ground,o)).filter(pair=>pair?.includes(bed)).flat();
    expect(doors.some(r=>r?.kind==="passage")).toBe(true);
    expect(doors.some(r=>r?.name==="Drawing room")).toBe(false);
  }
  expect(privateFloor.furniture.filter(f=>["bed","single-bed","bunk-bed"].includes(f.kind))).toHaveLength(3);
});

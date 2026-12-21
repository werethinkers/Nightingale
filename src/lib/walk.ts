// Walking through a floor in first person: where you can stand, and the doors you can reach.
import { footprintOf, isOutdoor, FURNITURE_CATALOG, type Plan } from "./plan";

/** Inside some room and at least 150 mm from its walls, unless crossing through an open doorway.
 *  On the ground floor you can also step outside and walk round the house. */
export function canStand(plan: Plan, x: number, y: number, shut: ReadonlySet<string> = new Set()) {
  const m = 150;
  for (const f of plan.furniture) {
    if (f.kind === "rug" || f.kind === "yoga-mat" || (FURNITURE_CATALOG[f.kind]?.mount ?? 0) >= 1800) continue;
    if (x > f.x - m && x < f.x+f.w+m && y > f.y-m && y < f.y+f.h+m) return false;
  }
  if (plan.rooms.some(r => r.voidSpace && x >= r.x-m && x <= r.x+r.w+m && y >= r.y-m && y <= r.y+r.h+m)) return false;
  const inDoorway = plan.openings.some(o => {
    if (o.kind === "window" || shut.has(o.id) || o.height < 1700 || o.sill > 100) return false;
    const c = doorCentre(plan,o), horizontal = o.side === "n" || o.side === "s";
    return Math.abs(horizontal ? y-c.y : x-c.x) <= 250 && Math.abs(horizontal ? x-c.x : y-c.y) <= o.width/2-m;
  });
  // on a shared wall (a doorway's centre line) you are in both rooms
  const e = 2;
  const inside = plan.rooms.filter((r) => x > r.x - e && x < r.x + r.w + e && y > r.y - e && y < r.y + r.h + e);
  if (!inside.length) {
    if ((plan.level ?? 0) !== 0 || !plan.rooms.length) return false;
    const fp = footprintOf(plan), out = 6000;
    if (x < fp.x - out || x > fp.x + fp.w + out || y < fp.y - out || y > fp.y + fp.h + out) return false;
    const clear = plan.rooms.every((r) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) >= 250);
    return clear || inDoorway;
  }
  return inside.some((r) => (!r.site || !plan.level) && x > r.x + m && x < r.x + r.w - m && y > r.y + m && y < r.y + r.h - m) || inDoorway;
}

/** The door (with a leaf) nearest to a point, within reach. */
export function nearestDoor(plan: Plan, x: number, y: number, reach: number) {
  let best: Plan["openings"][number] | null = null, bd = reach;
  for (const o of plan.openings) {
    if (o.kind !== "door") continue;
    const c = doorCentre(plan, o), d = Math.hypot(x - c.x, y - c.y);
    if (d < bd && plan.rooms.some(r => [x,c.x].every(v=>v>=r.x && v<=r.x+r.w) && [y,c.y].every(v=>v>=r.y && v<=r.y+r.h))) { bd = d; best = o; }
  }
  return best;
}
export function doorCentre(plan: Plan, o: Plan["openings"][number]) {
  const r = plan.rooms.find((q) => q.id === o.roomId);
  if (!r) return { x: -1e9, y: -1e9 };
  if (o.side === "n") return { x: r.x + o.offset + o.width / 2, y: r.y };
  if (o.side === "s") return { x: r.x + o.offset + o.width / 2, y: r.y + r.h };
  if (o.side === "w") return { x: r.x, y: r.y + o.offset + o.width / 2 };
  return { x: r.x + r.w, y: r.y + o.offset + o.width / 2 };
}


export type WalkPoint = {x: number; y: number};
const distance = (a: WalkPoint,b: WalkPoint) => Math.hypot(a.x-b.x, a.y-b.y);
export function clearStep(plan: Plan, a: WalkPoint, b: WalkPoint, shut: ReadonlySet<string>) {
  const count = Math.max(1,Math.ceil(distance(a,b)/45));
  for (let i=0;i<=count;i++) {
    const t=i/count;
    if (!canStand(plan, a.x+(b.x-a.x)*t, a.y+(b.y-a.y)*t,shut)) return false;
  }
  return true;
}

/** Flood only connected floor cells, avoiding windows, furniture, closed leaves and slab voids.
 * Shortcuts must pass the same swept test as manual walking. No crossing an unreachable gap. */
export function walkRoute(plan: Plan, shut: ReadonlySet<string> = new Set(), requested?: string[]) {
  const fp=footprintOf(plan), step=125, cols=Math.ceil(fp.w/step), rows=Math.ceil(fp.h/step);
  const rooms=plan.rooms.filter(r=>!r.site && !isOutdoor(r) && r.kind!=="stair" && r.kind!=="passage" && !/^lift$/i.test(r.name));
  const path: WalkPoint[]=[], stops: {roomId:string; name:string; index:number; look:WalkPoint; at:number}[]=[], skipped: string[]=[];
  const result={path,stops,skipped,duration:0};
  if (!rooms.length || cols*rows>150000 || cols<=0 || rows<=0) return result;
  const point=(k:number)=>({x:fp.x+((k%cols)+.5)*step,y:fp.y+(Math.floor(k/cols)+.5)*step});
  const cells = new Map<string,number[]>(), pass = new Uint8Array(cols*rows);
  const entry=plan.openings.find(o=>o.entrance);
  const root=plan.rooms.find(r=>r.kind==="stair" && plan.level) ?? rooms.find(r=>r.kind==="living") ?? rooms[0];
  const origin=entry ? doorCentre(plan,entry) : {x:root.x+root.w/2,y:root.y+root.h/2};
  let seed=-1, closest=Infinity;
  for (let k=0;k<pass.length;k++) {
    const p=point(k);
    const room=plan.rooms.find(r=>!r.site && !r.voidSpace && p.x>=r.x && p.x<=r.x+r.w && p.y>=r.y && p.y<=r.y+r.h);
    if (!room || !canStand(plan,p.x,p.y,shut)) continue;
    pass[k]=1;
    if (!cells.has(room.id)) cells.set(room.id,[]);
    cells.get(room.id)!.push(k);
    const d=distance(origin,p);
    if (d<closest) { closest=d; seed=k; }
  }
  if (seed===-1) return result;
  const order=requested ? requested.flatMap(id=>rooms.filter(r=>r.id===id)) : rooms;
  const parent = new Int32Array(pass.length).fill(-1);
  const queue=[seed];
  parent[seed]=seed;
  for (let i=0;i<queue.length;i++) {
    const k=queue[i];
    for (const l of [k+1,k-1,k+cols,k-cols]) {
      if (!pass[l] || parent[l]!==-1 || distance(point(k),point(l))>step+1) continue;
      if (!clearStep(plan,point(k),point(l),shut)) continue;
      parent[l]=k; queue.push(l);
    }
  }
  const goals: {id:string; name:string; k:number; look:WalkPoint}[]=[];
  for (const room of order) {
    let k=-1, best=Infinity;
    const target={x:room.x+room.w/2,y:room.y+room.h/2};
    const anchors=["dining-table","kitchen-counter","bed","single-bed","sofa","altar","desk","vanity","basin","washing-machine","wardrobe"];
    const feature=plan.furniture.filter(f=>f.roomId===room.id && anchors.includes(f.kind))
      .sort((a,b)=>anchors.indexOf(a.kind)-anchors.indexOf(b.kind))[0];
    const look=feature ? {x:feature.x+feature.w/2,y:feature.y+feature.h/2}:target;
    const tall=plan.furniture.filter(f=>f.roomId===room.id && f!==feature &&
      FURNITURE_CATALOG[f.kind]?.height>=1250 && (FURNITURE_CATALOG[f.kind]?.mount??0)<1650);
    // Penalise tall pieces in the sightline. Keep the nearest available view in tight rooms.
    const viewPenalty=(pt:WalkPoint)=>{
      const dx=pt.x-look.x,dy=pt.y-look.y;
      const facing=(feature?.rot??0)*Math.PI/180;
      const back=feature?.kind==="sofa" && dx*Math.sin(facing)+dy*Math.cos(facing)<0;
      let penalty=back?3500:0;
      for(const f of tall){
        for(let step=1;step<=10;step++){
          const t=step/10,x=look.x+t*dx,y=look.y+t*dy,margin=90+310*t;
          if(x>f.x-margin && x<f.x+f.w+margin && y>f.y-margin && y<f.y+f.h+margin){
            penalty+=4000;break;
          }
        }
      }
      return penalty;
    };
    // Favour the far side of the room for a clear, wider shot of its main piece.
    const doorways=plan.openings.filter(o=>o.kind==="door").map(o=>doorCentre(plan,o));
    for (const n of cells.get(room.id) ?? []) if(parent[n]!==-1) {
      const pt=point(n);
      const setback=Math.min(pt.x-room.x,room.x+room.w-pt.x,pt.y-room.y,room.y+room.h-pt.y);
      const d=viewPenalty(pt)+distance(pt,target)*.18 + Math.max(0,410-setback)*3 +
        Math.max(0,750-Math.min(...doorways.map(o=>distance(o,pt))))*2 -
        Math.min(3200,distance(pt,look));
      if (d<best) { best=d; k=n; }
    }
    if (k===-1) skipped.push(room.name);
    else goals.push({id:room.id,name:room.name,k,look});
  }
  if (!goals.length) return result;
  const ancestors=(k:number)=>{
    const a=[k];
    while (k!==seed) { k=parent[k]; a.push(k); }
    return a;
  };
  path.push(point(seed));
  let last=seed;
  while (goals.length) {
    if (!requested) goals.sort((a,b)=>distance(point(a.k),point(last))-distance(point(b.k),point(last)));
    const g=goals.shift()!;
    const a=ancestors(last), b=ancestors(g.k);
    while (a.length>1 && b.length>1 && a.at(-2)===b.at(-2)) {a.pop();b.pop();}
    b.pop();
    const route=a.concat(b.reverse()).map(point);
    for(let i=0;i<route.length-1;) {
      let j=route.length-1;
      while(j>i+1 && !clearStep(plan,route[i],route[j],shut)) j--;
      path.push(route[j]); i=j;
    }
    last=g.k;
    stops.push({name:g.name,roomId:g.id,index:path.length-1,look:g.look,at:pathLength(path)+stops.length*HOLD});
  }
  result.duration=pathLength(path)+HOLD*stops.length;
  return result;
}

// At one metre per second, one millisecond of travel corresponds to a millimetre.
// Recording, playback and room jumps all sample this same timeline.
const HOLD=2200;
export function tourFrame(route:ReturnType<typeof walkRoute>,elapsed:number){
  const t=Math.max(0,Math.min(route.duration,elapsed));
  let travel=t;
  const heading=(mm:number)=>{
    const a=atDistance(route.path,Math.max(0,mm-260)),b=atDistance(route.path,mm+520);
    return Math.atan2(a.x-b.x,a.y-b.y);
  };
  for(const [i,s] of route.stops.entries()){
    if(t<s.at)break;
    if(t<=s.at+HOLD) {
      const p=route.path[s.index],yaw=Math.atan2(p.x-s.look.x,p.y-s.look.y);
      const u=(t-s.at)/HOLD;
      const leaving=u>.65 && i<route.stops.length-1;
      const amount=leaving ? (1-u)/.35 : Math.min(1,u/.35);
      const eased=amount*amount*(3-2*amount);
      const mm=s.at-i*HOLD;
      const from=heading(leaving?mm+300:Math.max(0,mm-420));
      return {p,yaw:from+Math.atan2(Math.sin(yaw-from),Math.cos(yaw-from))*eased,pitch:-.09-.18*eased};
    }
    travel-=HOLD;
  }
  return {p:atDistance(route.path,travel),yaw:heading(travel),pitch:-.09};
}

export function atDistance(points: WalkPoint[], mm: number): WalkPoint {
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], len=distance(a,b);
    if (len && mm<=len) return {x:a.x+(b.x-a.x)*mm/len, y:a.y+(b.y-a.y)*mm/len};
    mm-=len;
  }
  return points[points.length-1];
}
export const pathLength=(points:WalkPoint[])=>points.reduce((d,p,i)=>i ? d+distance(points[i-1],p):0,0);

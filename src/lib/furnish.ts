// What a room needs before anyone would call it furnished. The design layer is asked for all of this
// and usually gives most of it; whatever is still missing when its answer has been applied is put in
// here, so no room in a finished design is ever empty or half-equipped.
//
// Everything is placed through the engine's own anchors and collision rules, so a piece that cannot
// stand anywhere is simply left out rather than drawn through a door.
import { FURNITURE_CATALOG, defaultParams, type FurnitureKind } from "./furniture";
import { blockers,overlapRect, clamp, doorSwingRect, fitsAt, isOutdoor, roomAreaSqm, uid, validAnchors, type Anchor, type Furniture, type Plan, type Room, isUnbuilt} from "./plan";

import { doorCentre } from "./walk";

/** Reserve a connected aisle between all the doors, including doors owned by a neighbour.
 * Test the usable floor grid before accepting an anchor. This is a layout heuristic in mm. */
function preservesAisle(plan:Plan,r:Room,items:Furniture[],f:Furniture) {
  const solid=(i:Furniture)=>i.kind!=="rug" && i.kind!=="yoga-mat" && (FURNITURE_CATALOG[i.kind]?.mount??0)<1800;
  if (!solid(f) || isOutdoor(r)) return true;
  const doors=plan.openings.filter(o=>o.kind!=="window").map(o=>doorCentre(plan,o))
    .filter(p=>p.x>=r.x-2 && p.x<=r.x+r.w+2 && p.y>=r.y-2 && p.y<=r.y+r.h+2);
  if(doors.length<2) return true;
  const margin=230, step=150;
  const w=Math.floor((r.w-2*margin)/step)+1,h=Math.floor((r.h-2*margin)/step)+1;
  if(w*h>20000 || w<=0 || h<=0) return false;
  const x0=r.x+(r.w-(w-1)*step)/2,y0=r.y+(r.h-(h-1)*step)/2;
  const grid=new Uint8Array(w*h);
  for(const item of [...items,f].filter(solid)) {
    const x1=Math.max(0,Math.ceil((item.x-margin-x0)/step)), x2=Math.min(w-1,Math.floor((item.x+item.w+margin-x0)/step));
    const y1=Math.max(0,Math.ceil((item.y-margin-y0)/step)), y2=Math.min(h-1,Math.floor((item.y+item.h+margin-y0)/step));
    if(x2>=x1) for(let y=y1;y<=y2;y++) grid.fill(1,y*w+x1,y*w+x2+1);
  }
  const endpoints=doors.map(p=>clamp(Math.round((p.x-x0)/step),0,w-1)+w*clamp(Math.round((p.y-y0)/step),0,h-1));
  if(endpoints.some(k=>grid[k])) return false;
  const todo=[endpoints[0]];
  grid[todo[0]]=2;
  for(let i=0;i<todo.length;i++) {
    const k=todo[i];
    for(const t of [k-w,k+w,k%w?k-1:-1,(k+1)%w?k+1:-1]) if(grid[t]===0) {grid[t]=2;todo.push(t);}
  }
  return endpoints.every(k=>grid[k]===2);
}

/** The parts of the client's brief that change what goes into a room. */
export type FurnishOpts = {
  bedSize?: "queen" | "king" | "mixed";
  diningSeats?: number; drawingSeats?: number; loungeSeats?: number;
  kitchenExtras?: string[]; gymUse?: string[];
  study?: boolean; kids?: number; elderly?: number;
  studyRooms?: string[];
  parking?: "none" | "bike" | "car" | "two-cars";
};

type Want = { kind: FurnitureKind; n?: number; w?: number; d?: number; params?: Record<string, number | string> };

const has = (list: string[] | undefined, re: RegExp) => (list ?? []).some((x) => re.test(x));
/** A dining table for this many people, and how deep it has to be. */
export function tableFor(seats: number): [number, number] {
  const s = clamp(Math.round(seats || 6), 2, 14);
  return [s <= 4 ? 1200 : s <= 6 ? 1800 : s <= 8 ? 2100 : s <= 10 ? 2700 : 3180, s <= 6 ? 900 : 1050];
}
/** Sofas and chairs for a room that seats this many. */
function seating(seats: number): Want[] {
  const s = clamp(Math.round(seats || 5), 2, 14);
  const out: Want[] = [{ kind: "sofa", w: s >= 6 ? 2400 : 2200 }];
  if(s>=8)return [{kind:"sofa",w:2200,params:{seats:3}},{kind:"sofa",w:2200,params:{seats:3}},
    ...(s>=9?[{kind:"sofa" as const,w:1700,params:{seats:2}}]:[]),{kind:"armchair",n:s>=9?s-8:2}];
  if (s >= 5) out.push({ kind: "sofa", w: 1700, params: { seats: 2 } });
  out.push({ kind: "armchair", n: s >= 8 ? 2 : 1 });
  return out;
}

/** Everything this room should hold, in the order it should be placed: big pieces first. */
export function needsFor(room: Room, o: FurnishOpts): Want[] {
  const name = room.name, area = roomAreaSqm(room), side = Math.min(room.w, room.h);
  if (isUnbuilt(room) || room.kind === "stair" || room.kind === "passage" || /^lift$/i.test(name)) return [];

  if (/^dressing/i.test(name)) return [{ kind: "wardrobe", n: 2, w: Math.min(2100, Math.max(room.w, room.h) - 600) }, { kind: "dresser" }, { kind: "mirror" }];
  if (/^home gym|^gym/i.test(name)) {
    const g = o.gymUse;
    const out: Want[] = [];
    if (!g?.length || has(g, /cardio|treadmill|running/i)) out.push({ kind: "treadmill" });
    if (has(g, /cycl|bike/i)) out.push({ kind: "exercise-bike" });
    if (!g?.length || has(g, /weight/i)) out.push({ kind: "weight-rack" });
    if (has(g, /yoga|stretch/i)) out.push({ kind: "yoga-mat" });
    out.push({ kind: "gym-mirror", w: Math.min(3000, Math.max(room.w, room.h) - 400) });
    return out;
  }
  if (/^home theatre/i.test(name)) return [...seating(o.loungeSeats ?? 6), { kind: "tv", w: 1800 }, { kind: "rug" }];
  if (/^staff room/i.test(name)) return [{ kind: "single-bed" }, { kind: "wardrobe", w: 900 }, { kind: "shelving-rack", w: 900 }];
  if (/^library/i.test(name)) return [{ kind: "bookshelf", n: 3 }, { kind: "lounge-chair" }, { kind: "side-table" }, { kind: "rug" }];
  if (/^play ?room/i.test(name)) return [{ kind: "rug" }, { kind: "shelving-rack", w: 1200 }, { kind: "ottoman" }];
  if (/store|linen/i.test(name) && room.kind !== "kitchen") return [{ kind: "shelving-rack", n: area > 4 ? 2 : 1 }];

  switch (room.kind) {
    case "bedroom": {
      const kidsRoom = /kids|child/i.test(name);
      const bunk = kidsRoom && (o.kids ?? 0) >= 2 && area >= 11;
      const king = o.bedSize === "king" || (o.bedSize === "mixed" && /master/i.test(name));
      const bed: Want = bunk ? { kind: "bunk-bed" }
        : kidsRoom ? { kind: "single-bed" }
        : { kind: "bed", w: king ? 1950 : 1700, params: { mattress: king ? "king" : "queen" } };
      const out: Want[] = [bed, { kind: "wardrobe", w: Math.min(2100, Math.max(room.w, room.h) - 1200) }];
      out.push({ kind: "bedside-table", n: kidsRoom ? 1 : 2 });
      if (area >= 13) out.push({ kind: /master/i.test(name) ? "dresser" : "chest-of-drawers" });
      if (kidsRoom || o.studyRooms?.includes(room.id) || (o.study && /master/i.test(name) === false)) out.push({ kind: "desk", w: 1100 }, { kind: "office-chair" });
      if (area >= 16) out.push({ kind: "armchair" });
      out.push({ kind: "rug" }, { kind: "curtain" });
      return out;
    }
    case "living": {
      const formal = /drawing/i.test(name);
      const seats = formal ? o.drawingSeats : o.loungeSeats;
      const chairs=seating(seats??6);
      const out: Want[]=[...chairs.filter(c=>c.kind==="sofa"),{kind:"coffee-table"},...chairs.filter(c=>c.kind!=="sofa"),{kind:"side-table",n:2}];
      if (!formal) out.push({ kind: "tv-unit", w: Math.min(2100, Math.max(room.w, room.h) - 1200) }, { kind: "tv" });
      else out.push({ kind: "console" });
      out.push({ kind: "rug", w: 2400, d: 1700 }, { kind: "plant" }, { kind: "curtain" });
      return out;
    }
    case "dining": {
      const [w, d] = tableFor(o.diningSeats ?? 6);
      const seats = clamp(Math.round(o.diningSeats ?? 6), 2, 12);
      return [{ kind: "dining-table", w, d }, { kind: "dining-chair", n: seats }, { kind: "sideboard", w: Math.min(1500, Math.max(room.w, room.h) - 900) }, { kind: "curtain" }];
    }
    case "kitchen": {
      const run = Math.min(3000, Math.max(room.w, room.h) - 600);
      const out: Want[] = [{ kind: "kitchen-counter", w: run }, { kind: "hob" }, { kind: "sink" }, { kind: "fridge" }, { kind: "tall-unit" }];
      const k = o.kitchenExtras;
      if (!k?.length || has(k, /chimney|hob/i)) out.push({ kind: "chimney" });
      if (has(k, /oven/i)) out.push({ kind: "oven" });
      if (has(k, /dishwash/i)) out.push({ kind: "dishwasher" });
      if (has(k, /pantry/i)) out.push({ kind: "tall-unit", w: 600 });
      if (has(k, /breakfast|counter seating/i) && area >= 10) out.push({ kind: "breakfast-counter" });
      if (has(k, /microwave/i)) out.push({ kind: "microwave" });
      if (area >= 16 && side >= 3300) out.push({ kind: "kitchen-island" });
      return out;
    }
    case "toilet": {
      const out: Want[] = [{ kind: "toilet-wc" }];
      out.push(side >= 1800 && area >= 4 ? { kind: "vanity", w: Math.min(1200, side - 300) } : { kind: "basin" });
      if (area >= 7 && side >= 1700) out.push({ kind: "bathtub" });
      else if (side >= 1400) out.push({ kind: "shower" });
      out.push({ kind: "mirror" }, { kind: "towel-rail" });
      return out;
    }
    case "wash": return [{ kind: "basin" }, { kind: "mirror" }];
    case "utility": return [{ kind: "washing-machine" }, { kind: "sink" }, { kind: "shelving-rack", w: 900 }];
    case "puja": return [{ kind: "altar", w: Math.min(1200, Math.max(room.w, room.h) - 400) }, { kind: "rug", w: 900, d: 1200 }];
    case "study": case "office": return [{ kind: "desk", w: Math.min(1500, Math.max(room.w, room.h) - 900) }, { kind: "office-chair" }, { kind: "bookshelf", n: area >= 9 ? 2 : 1 }, { kind: "rug" }, { kind: "curtain" }];
    case "store": return [{ kind: "shelving-rack", n: area > 4 ? 2 : 1 }];
    case "porch":
      if(/car lift|drive aisle/i.test(name))return [];
      if(/basement parking/i.test(name) && o.parking==="two-cars")return [{kind:"car"}];
      return o.parking === "car" || o.parking === "two-cars" ? [{ kind: "car", n: o.parking === "two-cars" ? 2 : 1 }] : [];
    case "sitout": case "balcony": return area >= 4 ? [{ kind: "outdoor-chair", n: 2 }, { kind: "outdoor-table", w: 700, d: 700 }, { kind: "plant" }] : [{ kind: "plant" }];
    case "garden": return area >= 8 ? [{ kind: "plant", n: 2 }, { kind: "outdoor-chair", n: 2 }] : [];
    default: {
      // a room the client named themselves: give it something sensible to sit on
      if (isOutdoor(room)) return [{ kind: "plant" }];
      return area >= 9 ? [{ kind: "lounge-chair" }, { kind: "side-table" }, { kind: "rug" }] : [];
    }
  }
}

/** Put one piece in the room at the first spot that keeps doors and walkways clear. */
function put(plan: Plan, room: Room, want: Want): Furniture | null {
  const c = FURNITURE_CATALOG[want.kind];
  if (!c) return null;
  const w = Math.round(want.w ?? c.w), d = Math.round(want.d ?? c.h);
  const f: Furniture = { id: uid("f"), generated: true, kind: want.kind, roomId: room.id, x: 0, y: 0, w, h: d, rot: 0, params: { ...defaultParams(want.kind, w, d), ...want.params } };
  const order: Anchor[] = c.placement === "centre" ? ["centre", "n", "s", "w", "e"]
    : c.placement === "corner" ? ["nw", "ne", "sw", "se", "n", "s"]
    : ["n", "w", "e", "s", "nw", "ne", "sw", "se", "centre"];
  // Relational placements win over unrelated free wall slots.
  const here = plan.furniture.filter(item => item.roomId === room.id);
  const fits=(piece:Furniture)=>fitsAt(plan,piece,room) && preservesAisle(plan,room,here,piece);
  if(want.kind==="car"){
    const car={...f,x:room.x+Math.round((room.w-d)/2),y:room.y+Math.round((room.h-w)/2),w:d,h:w,rot:90 as const};
    const horizontal=room.w>room.h;
    const pose=horizontal?car:{...f,x:room.x+Math.round((room.w-w)/2),y:room.y+Math.round((room.h-d)/2)};
    for(const offset of [0,300,-300,400,-400]){
      const parked={...pose,x:pose.x+(horizontal?offset:0),y:pose.y+(horizontal?0:offset)};
      if(fits(parked))return parked;
    }
  }
  if(want.kind==="dining-table" && room.h>room.w && room.h>w+1600){
    const table={...f,x:room.x+Math.round((room.w-d)/2),y:room.y+Math.round((room.h-w)/2),w:d,h:w,rot:90 as const};
    if(fits(table))return table;
  }
  const sofa=here.find(item=>item.kind==="sofa");
  if(sofa && want.kind==="coffee-table") {
    const vertical=sofa.rot%180!==0;
    const dx=[0,1,0,-1][sofa.rot/90],dy=[1,0,-1,0][sofa.rot/90];
    for(const scale of [1,.8])for(const gap of [410,325,510])for(const shift of [0,-230,230]){
      const width=Math.round((vertical?d:w)*scale),depth=Math.round((vertical?w:d)*scale);
      const x=Math.round(sofa.x+(sofa.w-width)/2+(vertical?0:shift)+dx*((sofa.w+width)/2+gap));
      const y=Math.round(sofa.y+(sofa.h-depth)/2+(vertical?shift:0)+dy*((sofa.h+depth)/2+gap));
      const piece={...f,x,y,w:width,h:depth,rot:sofa.rot};
      if(fits(piece))return piece;
    }
    return null;
  }
  const wallRun=(length:number,depth:number,rot:Furniture["rot"],offset:number):Furniture=>{
    const vertical=rot%180!==0;
    const x=room.x+(vertical?(rot===90?0:room.w-depth):offset);
    const y=room.y+(vertical?offset:(rot===0?0:room.h-depth));
    return {...f,x,y,w:vertical?depth:length,h:vertical?length:depth,rot};
  };
  if(want.kind==="chimney" || want.kind==="tv"){
    const base=here.find(i=>i.kind===(want.kind==="tv"?"tv-unit":"hob"));
    if(base){
      const vertical=base.rot%180!==0;
      const start=vertical?base.y-room.y:base.x-room.x;
      const span=vertical?base.h:base.w;
      for(const length of [w,Math.min(w,span)]){
        const piece=wallRun(length,d,base.rot,Math.round(start+(span-length)/2));
        if(fits(piece))return piece;
      }
      if(want.kind==="chimney")return null;
    }else if(want.kind==="chimney")return null;
  }
  if(["kitchen-counter","hob","sink","fridge","tall-unit","washing-machine","dishwasher","tv-unit","tv"].includes(want.kind)){
    const runs=want.kind==="kitchen-counter"?[...new Set([w,2400,1800,1500,1200,900].filter(l=>l<=w && l>=900))]:[w];
    const counter=here.find(i=>i.kind==="kitchen-counter");
    for(const length of runs){
      const candidates:Furniture[]=[];
      for(const rot of [0,90,180,270] as const){
        const vertical=rot%180!==0;
        const free=(vertical?room.h:room.w)-length;
        if(free<0)continue;
        const offsets=[0,free,Math.round(free/2)];
        if(counter && rot===counter.rot){
          const t=vertical?counter.y-room.y:counter.x-room.x;
          offsets.unshift(t+(vertical?counter.h:counter.w),t-length);
        }
        for(const piece of here) {
          const pos=vertical?piece.y-room.y:piece.x-room.x;
          offsets.push(pos-length,pos+(vertical?piece.h:piece.w));
        }
        for(const offset of new Set(offsets))if(offset>=0 && offset<=free)candidates.push(wallRun(length,d,rot,offset));
      }
      if(sofa && want.kind.startsWith("tv")) {
        const score=(q:Furniture)=>(q.rot===(sofa.rot+180)%360?0:10000)+
          (q.rot%180?Math.abs(q.y+q.h/2-sofa.y-sofa.h/2):Math.abs(q.x+q.w/2-sofa.x-sofa.w/2));
        candidates.sort((a,b)=>score(a)-score(b));
      }else if(counter){
        const score=(q:Furniture)=>Math.hypot(Math.max(0,q.x-counter.x-counter.w,counter.x-q.x-q.w),Math.max(0,q.y-counter.y-counter.h,counter.y-q.y-q.h));
        candidates.sort((a,b)=>score(a)-score(b));
      }
      const best=candidates.find(fits);
      if(best)return best;
    }
    return null;
  }
  const table = here.find(item => item.kind === "dining-table");
  if (want.kind === "dining-chair" && table) {
    const vertical=table.h>table.w;
    const count = Math.max(1, Math.floor((vertical?table.h:table.w) / (w + 60)));
    const slots: Pick<Furniture, "x" | "y" | "rot" | "w" | "h">[] = [];
    if(vertical){
      for(let i=0;i<count;i++){
        const y=Math.round(table.y+(i+.5)*table.h/count-w/2);
        slots.push({x:table.x-d-25,y,rot:90,w:d,h:w},{x:table.x+table.w+25,y,rot:270,w:d,h:w});
      }
      const x=Math.round(table.x+(table.w-w)/2);
      slots.push({x,y:table.y-d-25,rot:0,w,h:d},{x,y:table.y+table.h+25,rot:180,w,h:d});
    }else{
    for (let i = 0; i < count; i++) {
      const x = Math.round(table.x + (i + .5) * table.w / count - w / 2);
      slots.push({ x, y: table.y - d - 25, rot: 0, w, h: d }, { x, y: table.y + table.h + 25, rot: 180, w, h: d });
    }
    const y = Math.round(table.y + (table.h - w) / 2);
    slots.push({ x: table.x - d - 25, y, rot: 90, w: d, h: w }, { x: table.x + table.w + 25, y, rot: 270, w: d, h: w });
    }
    for (const slot of slots) {
      const chair = { ...f, ...slot };
      const pulled = { ...chair, x: chair.x + (chair.rot === 90 ? -300 : chair.rot === 270 ? 300 : 0), y: chair.y + (chair.rot === 0 ? -300 : chair.rot === 180 ? 300 : 0) };
      if (fitsAt(plan, chair, room) && fitsAt(plan, pulled, room) && preservesAisle(plan,room,here,chair)) return chair;
    }
    return null;
  }
  const anchors = validAnchors(plan, f, room, order);
  const partner = here.find(item => want.kind === "office-chair" ? item.kind === "desk" :
    want.kind === "bedside-table" ? ["single-bed","bed"].includes(item.kind) :
    want.kind==="sofa" && item.kind==="sofa");
  if (partner) {
    const px = partner.x + partner.w / 2, py = partner.y + partner.h / 2;
    const cost = (spot: typeof anchors[number]) => {
      const dx = Math.abs(spot.x + spot.w/2 - px), dy = Math.abs(spot.y + spot.h/2 - py);
      const [along, across] = partner.rot % 180 ? [dy, dx] : [dx, dy];
      if (want.kind === "sofa" || want.kind.startsWith("tv")) return along * 2 - across;
      if (want.kind === "bedside-table") return 3 * across + along;
      return along * 2 + across;
    };
    anchors.sort((a,b) => cost(a) - cost(b));
  }
  const v = anchors.find(a=>preservesAisle(plan,room,here,{...f,...a}));
  if (v) return { ...f, x: v.x, y: v.y, w: v.w, h: v.h, rot: v.rot };
  if(c.mount!==undefined) return null;
  const obstacles=blockers(plan,room.id);
  let attempts=0;
  for (let y = room.y; y + d <= room.y + room.h; y += 100)
    for (let x = room.x; x + w <= room.x + room.w; x += 100)
      if (!obstacles.some(ob=>overlapRect(ob,{x,y,w,h:d}))) {
        if (preservesAisle(plan,room,here,{...f,x,y})) return {...f,x,y};
        if(++attempts>=10) return null;
      }
  return null;
}

/**
 * A curtain across every window of the room, hung a little wider than the opening — but not where a
 * door would sweep through it. A window beside a door gets no curtain, which is what you would do in
 * the house rather than hang one and catch it every time the door opens.
 */
function curtains(plan: Plan, room: Room): Furniture[] {
  const out: Furniture[] = [];
  const swings = plan.openings.map((o) => doorSwingRect(plan, o)).filter((r): r is NonNullable<typeof r> => !!r);
  const swept = (x: number, y: number, w: number, h: number) =>
    swings.some((s) => x < s.x + s.w && x + w > s.x && y < s.y + s.h && y + h > s.y);
  for (const o of plan.openings.filter((x) => x.roomId === room.id && x.kind === "window")) {
    const horiz = o.side === "n" || o.side === "s";
    const span = Math.min(o.width + 400, (horiz ? room.w : room.h) - 100);
    if (span < 500) continue;
    const start = (horiz ? room.x : room.y) + o.offset + o.width / 2 - span / 2;
    const at = clamp(Math.round(start), horiz ? room.x : room.y, (horiz ? room.x + room.w : room.y + room.h) - span);
    const t = 120;
    const x = horiz ? at : o.side === "w" ? room.x : room.x + room.w - t;
    const y = horiz ? (o.side === "n" ? room.y : room.y + room.h - t) : at;
    const cw = horiz ? span : t, ch = horiz ? t : span;
    if (swept(x, y, cw, ch)) continue;
    out.push({ id: uid("f"), generated: true, kind: "curtain", roomId: room.id, x, y, w: cw, h: ch, rot: 0, params: defaultParams("curtain", cw, ch) });
  }
  return out;
}

/**
 * Top one room up to what it needs, keeping whatever is already there. Returns the pieces added.
 */
export function furnishRoom(plan: Plan, room: Room, o: FurnishOpts = {}): Furniture[] {
  const added: Furniture[] = [];
  const count = (k: FurnitureKind) => plan.furniture.filter((f) => f.roomId === room.id && f.kind === k).length;
  const targets = new Map<FurnitureKind, number>();
  for (const want of needsFor(room, o)) {
    if (want.kind === "curtain") continue; // windows drive those, below
    const target = (targets.get(want.kind) ?? 0) + (want.n ?? 1);
    targets.set(want.kind, target);
    for (let i = count(want.kind); i < target; i++) {
      const f = put(plan, room, want);
      if (!f) break;
      plan.furniture.push(f); added.push(f);
    }
  }
  if (needsFor(room, o).some((w) => w.kind === "curtain") && !count("curtain")) {
    const cs = curtains(plan, room);
    plan.furniture.push(...cs); added.push(...cs);
  }
  return added;
}

/** Top up every room of a floor. The plan is changed in place; the number of pieces added is returned. */
export function furnishPlan(plan: Plan, o: FurnishOpts = {}): number {
  let n = 0;
  for (const room of plan.rooms) n += furnishRoom(plan, room, o).length;
  return n;
}


import { isOutdoor, isUnbuilt, type Plan, type Side } from "./plan";
import { conceptFor, tidyConcept, type FacadeConcept, type FacadeElement } from "./facade";

const mm = Math.round;
const levelOf = (p: Plan,i: number) => p.level ?? i;
export function frontEdge(fp: { x: number; y: number; w: number; h: number }, facing: Side) {
  return facing === "s" ? fp.y + fp.h : facing === "n" ? fp.y : facing === "e" ? fp.x + fp.w : fp.x;
}
export const footprintOf = (p: Plan) => p.footprint ?? (p.rooms.length ? {
  x: Math.min(...p.rooms.map((r) => r.x)), y: Math.min(...p.rooms.map((r) => r.y)),
  w: Math.max(...p.rooms.map((r) => r.x + r.w)) - Math.min(...p.rooms.map((r) => r.x)), h: Math.max(...p.rooms.map((r) => r.y + r.h)) - Math.min(...p.rooms.map((r) => r.y)),
} : { x: 0, y: 0, w: p.width, h: p.height });

/** Windows, doors and balconies on the road-facing face of every floor. */
export function frontOpenings(levels: Plan[], facing: Side) {
  return levels.flatMap((p, i) => {
    const edge = frontEdge(footprintOf(p), facing);
    return p.openings.flatMap((o) => {
      const r = p.rooms.find((x) => x.id === o.roomId);
      if (!r || o.side !== facing) return [];
      const at = facing === "s" ? r.y + r.h : facing === "n" ? r.y : facing === "e" ? r.x + r.w : r.x;
      const fp = footprintOf(p);
      const alongX = facing === "s" || facing === "n";
      const run = alongX ? fp.w : fp.h;
      const start = (alongX ? r.x - fp.x : r.y - fp.y) + o.offset;
      const left = facing === "n" || facing === "e" ? run - start - o.width : start;
      // A recessed entrance may look onto an open porch, but never through another interior.
      const occluded = p.rooms.some(q => {
        if (q === r || isOutdoor(q) || isUnbuilt(q)) return false;
        const a = alongX ? q.x - fp.x : q.y - fp.y;
        if (a >= start + o.width || a + (alongX ? q.w : q.h) <= start) return false;
        return facing === "n" ? q.y + q.h <= at : facing === "s" ? q.y >= at : facing === "e" ? q.x >= at : q.x + q.w <= at;
      });
      return occluded ? [] : [{ id: o.id, level: levelOf(p, i), room: r.name, roomId: r.id, kind: o.kind, width: mm(o.width), height: mm(o.height), sill: o.sill, left: mm(left), inset: mm(Math.abs(edge - at)), entrance: !!o.entrance }];
    });
  });
}


/** Street projection in mm, from the viewer's left. Keep both pedestrian and vehicle approaches open. */
export function frontAccess(plan:Plan){
  const face=plan.facing??"s",fp=footprintOf(plan);
  const horizontal=face==="s" || face==="n",width=horizontal?fp.w:fp.h;
  const lanes=frontOpenings([plan],face).filter(o=>o.kind!=="window").map(o=>({a:o.left-140,b:o.left+o.width+140}));
  for(const r of plan.rooms.filter(r=>r.kind==="porch")){
    if(Math.abs(frontEdge(r,face)-frontEdge(fp,face))>50)continue;
    const start=horizontal?r.x-fp.x:r.y-fp.y,w=horizontal?r.w:r.h;
    const left=face==="n"||face==="e"?width-start-w:start;
    lanes.push({a:left,b:left+w});
  }
  const result:{a:number;b:number}[]=[];
  for(const {a,b} of lanes.sort((a,b)=>a.a-b.a)){
    const last=result.at(-1);
    if(last && a<last.b+240)last.b=Math.min(width,Math.max(last.b,b));
    else if(b>0 && a<width) result.push({a:Math.max(0,a),b:Math.min(width,b)});
  }
  return result;
}

const bounded = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

/** Decode untrusted style instructions field-by-field. Never copy arbitrary model fields onto meshes. */
export function readElements(raw: Record<string, unknown>[], colours: Map<string,string>): FacadeElement[] {
  const out: FacadeElement[] = [];
  for (const v of raw.slice(0, 24)) {
    if (!v || !Number.isInteger(v.from) || !Number.isInteger(v.to)) continue;
    const floors = { from: Number(v.from), to: Number(v.to) };
    const colour = colours.get(String(v.colour));
    if (v.t === "band") { out.push({t:"band", ...floors, project: bounded(v.project,.24,.05,.65), colour}); continue; }
    if (!Number.isFinite(v.x0) || !Number.isFinite(v.x1)) continue;
    const pos = {...floors, x0: Number(v.x0), x1: Number(v.x1), colour};
    const spacing = bounded(v.spacing,.2,.11,.8);
    switch (v.t) {
      case "volume": out.push({...pos, t:v.t, project:bounded(v.project,.18,.04,.65)}); break;
      case "clad": out.push({...pos, t:v.t}); break;
      case "screen": out.push({...pos, t:v.t, kind:v.kind==="jaali"||v.kind==="louver"?v.kind:"fin", spacing, framed:v.framed===true}); break;
      case "pergola": out.push({...pos,t:v.t,depth:bounded(v.depth,.65,.1,1.4),spacing}); break;
      case "uplight": out.push({...pos,t:v.t,kelvin:bounded(v.kelvin,2800,2200,4500)}); break;
      // New glazing and cantilevered balconies need a real opening or slab in the approved shell.
    }
  }
  return out;
}

/** Keep decoration off doors and keep solid volumes off glass, including after an opening edit. */
export function composeFront(levels: Plan[], style: string, proposal?: FacadeConcept): FacadeConcept {
  const plans = levels.filter(p => (p.level ?? 0) >= 0);
  if (!plans.length) return {language:"", elements:[]};
  const face = plans[0].facing ?? "s", fp = footprintOf(plans[0]);
  const span = Math.max(1, face === "n" || face === "s" ? fp.w : fp.h);
  const openings = frontOpenings(plans,face);
  const lanes=frontAccess(plans[0]);
  const base = tidyConcept(proposal ?? conceptFor(style,plans.length), plans.length);
  const elements: FacadeElement[] = [];
  for (const e of base.elements) {
    if (e.t === "band" || e.t === "pergola") { elements.push(e); continue; }
    if (e.t === "glass" || e.t === "balcony" || e.t === "planter") continue;
    for (let i=e.from; i<=e.to; i++) {
      let segments = [[e.x0,e.x1]];
      if(i===0) for(const gate of lanes) {
        const lo=gate.a/span,hi=gate.b/span;
        segments=segments.flatMap(([a,b])=>b<=lo || a>=hi ? [[a,b]] : [[a,lo],[hi,b]].filter(([l,r])=>r>l));
      }
      for (const o of openings.filter(o=>o.level===(plans[i].level ?? i))) {
        if (o.kind === "window" && e.t === "screen") continue;
        const lo = (o.left-180)/span, hi = (o.left+o.width+180)/span;
        segments = segments.flatMap(([a,b])=>b<=lo || a>=hi ? [[a,b]] : [[a,lo],[hi,b]].filter(([l,r])=>r>l));
      }
      for (const [x0,x1] of segments) if ((x1-x0)*span >= 180) elements.push({...e,x0,x1,from:i,to:i});
    }
  }
  // Concentrate a secondary material on the largest actual solid pier, varying the
  // width with the entrance and window rhythm rather than centring a preset panel.
  if (!proposal) {
    const slots = openings.filter(o=>o.level===0).map(o=>[o.left,o.left+o.width]).concat(lanes.map(g=>[g.a,g.b])).sort((a,b)=>a[0]-b[0]);
    let start=0, left=0, width=0;
    for (const [a,b] of [...slots,[span,span]]) {
      if (a-start>width) { left=start; width=a-start; }
      start=Math.max(start,b);
    }
    if (width>950 && slots.length) {
      const x0=(left+200)/span, x1=(left+Math.min(width-200,1900))/span;
      elements.push({t:"clad",from:0,to:0,x0,x1},{t:"uplight",from:0,to:0,x0,x1,kelvin:2900});
    }
  }
  return tidyConcept({language:base.language,elements},plans.length);
}

"use client";
import * as React from "react";
import {Lock,Unlock,X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {useStudio} from "@/lib/store";
import {STYLES} from "@/lib/styles";
import {FABRICS,WOODS} from "@/lib/library";
import {furnishOptsOf} from "@/lib/generator";
import {refreshRoom,restyleRoom} from "@/lib/interior-room";
import {floorMat,isUnbuilt,wallMat,FURNITURE_CATALOG,type Plan} from "@/lib/plan";

export function InteriorPanel({close}:{close:()=>void}){
  const s=useStudio();
  const {plan,selectedId}=s;
  const rooms=plan.rooms.filter(r=>!isUnbuilt(r) && r.name!=="Lift");
  const piece=plan.furniture.find(f=>f.id===selectedId);
  const room=rooms.find(r=>r.id===(piece?.roomId??selectedId))??rooms.find(r=>r.kind==="living")??rooms[0];
  const title=<div className="flex items-center justify-between"><h2 className="font-serif text-2xl">Interiors</h2><button className="p-2" onClick={close} aria-label="Close interiors"><X size={17}/></button></div>;
  if(!room)return <div className="p-4">{title}Add a room to begin.</div>;
  const items=plan.furniture.filter(f=>f.roomId===room.id);
  const lights=plan.lights.filter(l=>l.roomId===room.id);
  const update=(label:string,change:(p:Plan)=>Plan)=>s.update(change,room.name+" · "+label);
  const opts=s.genReport?.brief ? furnishOptsOf(s.genReport.brief):{};
  return <section className="space-y-4 p-4 text-xs" data-testid="interior-panel">
    {title}
    <select className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm" aria-label="Room to design" value={room.id} onChange={e=>s.select(e.target.value)}>
      {rooms.map(r=><option key={r.id} value={r.id}>{r.name} · {(r.w*r.h/1e6).toFixed(1)} m²</option>)}
    </select>
    <div className="flex gap-3 text-muted-foreground">{[wallMat(plan,room),floorMat(plan,room)].map((m,i)=><span className="flex items-center gap-1" key={i}><i className="size-4 shrink-0 rounded-full border" style={{background:m.hex}}/>{m.name}</span>)}</div>
    <div className="grid grid-cols-2 gap-2">{STYLES.map(t=><button key={t.id} data-testid={"room-style-"+t.id} className="rounded-lg border border-border p-2 text-left hover:border-emerald-300" title={t.blurb} onClick={()=>update(t.name,p=>restyleRoom(p,room.id,t.id))}>
      <div className="mb-2 flex h-7 overflow-hidden rounded-md">{t.swatch.map((c,i)=><span key={i} className={i?"flex-1":"flex-[2]"} style={{background:c}}/>)}</div>{t.name}
    </button>)}</div>
    <p className="text-muted-foreground">Styles apply to this room and its generated pieces. Locked, manual and catalogue items stay in place.</p>
    <div className="flex gap-2"><Button size="sm" data-testid="room-fill" onClick={()=>update("Furnish",p=>refreshRoom(p,room.id,opts))}>Fill gaps</Button>
      <Button size="sm" variant="outline" onClick={()=>update("Rearrange",p=>refreshRoom(p,room.id,opts,true))}>Reset layout</Button>
      <button disabled={!s.past.length} onClick={s.undo} className="ml-auto underline disabled:opacity-40">Undo</button></div>
    {!!lights.length && <div className="space-y-2"><h3 className="font-semibold">Lighting · {lights.length} fixtures</h3>
      <div className="flex gap-1">{[2700,3500,4000].map(cct=><button className="flex-1 rounded-lg border border-border py-2 aria-pressed:border-emerald-300" key={cct} aria-pressed={lights.every(l=>l.cct===cct)} onClick={()=>update(cct+" K",p=>{p.lights.forEach(l=>{if(l.roomId===room.id)l.cct=cct;});return p;})}>{cct} K</button>)}</div>
    </div>}
    <div><h3 className="mb-2 font-semibold">Furniture · {items.length}</h3>
    {items.map(f=><div key={f.id} className="border-t border-border">
      <div className="flex items-center gap-2">
        <button className="flex-1 py-2 text-left capitalize aria-pressed:text-emerald-300" aria-pressed={piece?.id===f.id} onClick={()=>s.select(f.id)}>{FURNITURE_CATALOG[f.kind]?.name??f.kind.replaceAll("-"," ")}<span className="block text-[11px] text-muted-foreground">{f.w} × {f.h} mm</span></button>
        <button disabled={!!f.sku} className="p-2" aria-label={(f.locked?"Unlock ":"Lock ")+f.kind} onClick={()=>update("Lock item",p=>{const x=p.furniture.find(x=>x.id===f.id)!;x.locked=!x.locked;return p;})}>{f.locked||f.sku?<Lock size={14}/>:<Unlock size={14}/>}</button>
      </div>
      {piece?.id===f.id && !f.locked && !f.sku && (["fabric","frameWood"] as const).map(key=>f.params?.[key] && <label key={key} className="mb-2 block">{key==="fabric"?"Upholstery":"Wood"}
      <select value={f.params[key]} className="my-1 h-9 w-full rounded-lg border border-border bg-card px-2" onChange={e=>update("Finish",p=>{p.furniture.find(a=>a.id===f.id)!.params![key]=e.target.value;return p;})}>
        {(key==="fabric"?FABRICS:WOODS).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>)}
    </div>)}</div>
    <Button className="w-full" onClick={()=>{s.setView("walk");close();}}>Walk this floor</Button>
  </section>;
}

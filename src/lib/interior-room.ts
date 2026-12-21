import { isWet, isOutdoor, isUnbuilt, uid, type Plan, type Room } from "./plan";
import { styleById, type StyleId } from "./styles";
import { furnishRoom,type FurnishOpts } from "./furnish";

export function restyleRoom(plan:Plan,roomId:string,id:StyleId) {
  const style=styleById(id),r=plan.rooms.find(r=>r.id===roomId);
  if(!style || !r || isUnbuilt(r))return plan;
  const palette=style.palette;
  if(!isOutdoor(r)) {
    r.wallColor=palette.primaryWall;
    if(!isWet(r) && r.kind!=="stair") r.floor=palette.floor;
    if(isWet(r))r.floor=palette.wetFloor;
    const sides=(["n","e","s","w"] as const).filter(s=>!plan.openings.some(o=>o.roomId===r.id && o.side===s));
    if(!isWet(r) && sides.length)r.accentWall={side:r.accentWall?.side??sides[0],ref:palette.accentWall};
  }
  for(const f of plan.furniture){
    if(f.roomId!==r.id || f.locked || f.sku || !f.generated)continue;
    if(f.params && "fabric" in f.params)f.params.fabric=palette.fabric;
    if(f.params && "frameWood" in f.params)f.params.frameWood=palette.wood;
    if(f.kind==="rug")f.rug={patternId:style.rug};
  }
  return plan;
}

export function roomLights(plan:Plan,r:Room) {
  if(isOutdoor(r)||isUnbuilt(r)||plan.lights.some(l=>l.roomId===r.id))return;
  const task=["kitchen","study","office","utility"].includes(r.kind);
  const dining=plan.furniture.find(f=>r.kind==="dining" && f.roomId===r.id && f.kind==="dining-table");
  const large=r.w*r.h>18000000 && !dining;
  const count=large?2:1;
  for(let i=0;i<count;i++){
    const t=(i+.5)/count;
    plan.lights.push({id:uid("l"),roomId:r.id,
      x:Math.round(dining?dining.x+dining.w/2:r.x+r.w*(r.w>r.h?t:.5)),
      y:Math.round(dining?dining.y+dining.h/2:r.y+r.h*(r.w>r.h?.5:t)),
      kind:dining?"pendant":large?"downlight":"ceiling",
      lumens:Math.round(Math.min(3000,Math.max(850,r.w*r.h/1e6*(task?190:125)/count))),
      cct:task?4000:isWet(r)?3500:3000,beam:dining?80:120,mountH:plan.wallHeight});
  }
}

export function refreshRoom(plan:Plan,id:string,opts:FurnishOpts,reset=false){
  const room=plan.rooms.find(r=>r.id===id);
  if(!room || isUnbuilt(room))return plan;
  if(reset)plan.furniture=plan.furniture.filter(f=>f.roomId!==id || !f.generated || f.locked || !!f.sku);
  furnishRoom(plan,room,opts);
  roomLights(plan,room);
  return plan;
}

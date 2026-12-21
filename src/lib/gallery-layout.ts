import type { HomeBrief, ProgrammeRoom } from "./generator";
import type { RoomKind } from "./plan";

type Tile={name:string;kind:RoomKind;x:number;y:number;w:number;h:number;voidSpace?:boolean};

/** A cross hall for wide, shallow homes. Coordinates are road-relative, before rotation.
 * Each tile consumes one requested room. Decline unsupported programmes as a unit so
 * no room can disappear and a different stair position cannot sneak into one floor. */
export function galleryLayout(b:HomeBrief, floors:{floor:number;rooms:ProgrammeRoom[]}[]) {
  const W=b.plotW-2*b.sideSetback,D=b.plotD-b.rearSetback;
  if(!b.custom || b.floorUse==="flats" || !b.lift || b.parkingAt!=="basement" ||
    W<15000 || D<9100 || D>13000 || !b.staffBelow || b.parking!=="two-cars")return;
  const result=new Map<number,Tile[]>();
  const core=4200, hall=1200, back=D-5000, front=back+hall, shaft=W-3000;
  const shrine=W-6500, garden=W-4250;
  let openAbove=false;
  for(const {floor,rooms} of floors){
    const out:Tile[]=[],left=[...rooms];
    let failed=false;
    function tile(name:string,x:number,y:number,right:number,bottom:number,kind?:RoomKind,voidSpace=false){
      const index=left.findIndex(r=>r.name===name);
      const room=index>=0?left.splice(index,1)[0]:null;
      const type=room?.kind??kind;
      if(!type || right<=x || bottom<=y){failed=true;return;}
      out.push({name,kind:type,x:x+b.sideSetback,y:y+b.rearSetback,w:right-x,h:bottom-y,voidSpace});
    }
    const beds=rooms.filter(r=>r.kind==="bedroom");
    const has=(name:string)=>left.some(r=>r.name===name);
    tile("Staircase",0,front,2400,D);
    tile("Lift",2400,front,core,front+1800);
    tile(floor===-1?"Plant store":"Linen",2400,front+1800,core,D,"store");
    if(floor===-1){
      // Keep the lift and manoeuvring space free of parked vehicles.
      const bay=shaft-5400;
      tile("Staff room",0,0,3300,back);
      tile("Staff toilet",3300,0,4800,back);
      tile("Pump and electrical room",4800,0,bay,back);
      tile("Basement parking",bay,0,bay+2700,front);
      tile("Basement parking (more)",bay+2700,0,shaft,front);
      tile("Underground water tank",shaft,0,W,D-6000);
      tile("Car lift",shaft,D-6000,W,D);
      tile("Landing",0,back,bay,front,"passage");
      tile("Drive aisle",core,front,shaft,D,"porch");
    }else{
      const family=has("Living") && has("Garden") && has("Puja") && !beds.length;
      const end=floor===0?shaft:family?garden:W;
      tile("Family hall",0,back,end,front,"passage");
      if(floor===0){
        tile("Car lift (to basement)",shaft,D-6000,W,D);
        tile("Service store",shaft,0,W,D-6000,"store");
        tile("Common Toilet",core,front,core+1750,D);
        tile("Drawing room",core+1750,front,shaft,D);
      }
      if(family){
        const kitchen=b.arrangement==="gather"?4650:b.arrangement==="retreat"?5350:5000,dining=garden;
        tile("Utility",0,0,1650,back);
        tile("Kitchen",1650,0,kitchen,back);
        tile("Dining",kitchen,0,dining,back);
        tile("Living",dining,0,W,front);
        tile("Toilet",core,front,core+1800,D-1400);
        tile("Store",core+1800,front,shrine,D-1400);
        tile("Front balcony",core,D-1400,shrine,D);
        tile("Puja",shrine,front,garden,D);
        tile("Garden",garden,front,W,D);
        openAbove=true;
      }else{
        if(!beds.length)return;
        const extras=rooms.filter(r=>/^Home (gym|theatre)$/.test(r.name));
        const count=beds.length+extras.length;
        const width=Math.floor(end/count);
        if(width<4900)return;
        for(const [i,bed] of beds.entries()){
          const delta=floor===0 && count===2 && b.arrangement==="retreat"?450:0;
          const x=i*width+(i===1?delta:0),right=i===count-1?end:(i+1)*width+delta;
          const tag=bed.name.replace(" Bedroom","").replace("'s","");
          const toilet="Toilet ("+tag+")",dress="Dressing ("+tag+")",balcony="Balcony ("+tag+")";
          const balconyDepth=has(balcony)?950:0;
          const split=right-(b.arrangement==="gather"?1700:1600);
          tile(bed.name,x,balconyDepth,split,back);
          if(balconyDepth)tile(balcony,x,0,split,balconyDepth);
          tile(toilet,split,0,right,Math.floor(back/2));
          tile(dress,split,Math.floor(back/2),right,back);
        }
        for(const [i,extra] of extras.entries()){
          const j=i+beds.length;
          tile(extra.name,j*width,0,j===count-1?end:(j+1)*width,back);
        }
        if(floor>0){
          tile("Front balcony",core,front,openAbove?shrine:W,D);
          if(openAbove){
            tile("Open above mandir",shrine,front,garden,D,"balcony",true);
            tile("Open terrace",garden,front,W,D,"balcony");
          }
        }
      }
    }
    if(failed || left.length)return;
    result.set(floor,out);
  }
  return result;
}

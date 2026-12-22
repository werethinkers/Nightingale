"use client";
/* eslint-disable react-hooks/immutability -- three.js cameras, materials and refs are mutated imperatively inside R3F frame loops by design */
// Plan → 3D. ISO (orthographic, 45° azimuth, 35° elevation) and perspective with shadows.
// Walls come from the shared wall graph (shared walls once, 230/115 mm, openings cut with sills and
// lintels), floors use the library textures, furniture is the parametric model.
import * as React from "react";
import * as THREE from "three";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { OrbitControls, OrthographicCamera, PerspectiveCamera, Html } from "@react-three/drei";
import { Contact,Styling } from "../three/scene-details";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FURNITURE_CATALOG, isOutdoor, neighbours, wallMat, floorMat, resolveMaterial, footprintOf, type Plan, type Room, type Furniture, type Side, isUnbuilt} from "@/lib/plan";
import { wallSegments, wallPieces, type WallSeg } from "@/lib/walls";
import { materialCanvas } from "@/lib/textures";
import { CEILINGS, MATERIAL_BY_ID } from "@/lib/library";
import { FurnitureMesh } from "@/components/three/furniture-mesh";
import { FacadeDressing, FACADE_STYLES, elevationFrame, facadeOf, frontCamera, type ElevationFrame } from "@/components/studio/elevation-3d";
import { facadeColors } from "@/lib/facade";
import { levelName } from "@/lib/generator";
import { composeFront,frontAccess,frontEdge } from "@/lib/road";
import { canStand, nearestDoor, walkRoute, tourFrame } from "@/lib/walk";

const S = 0.001;
export type Mode3D = "iso" | "3d" | "walk" | "elevation";

const texCache = new Map<string, THREE.Texture>();
function floorTex(mat: { id: string; hex: string }, w: number, h: number, tileMm: number) {
  const key = `${mat.id}:${mat.hex}`;
  let t = texCache.get(key);
  if (!t) {
    const base = resolveMaterial({ palette: {} }, mat.id) ?? null;
    if (!base) return null;
    const m = { ...base, hex: mat.hex };
    const c = materialCanvas(m, 256);
    if (!c) return null;
    t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    texCache.set(key, t);
  }
  const tt = t.clone(); tt.needsUpdate = true; tt.repeat.set(w / tileMm, h / tileMm);
  return tt;
}

function Floor({ plan, r, hl, onPick }: { plan: Plan; r: Room; hl: boolean; onPick: (id: string) => void }) {
  const m = floorMat(plan, r);
  const tile = m.pattern === "wood" || m.pattern === "herringbone" ? 1200 : m.pattern === "grass" ? 1500 : m.pattern === "stone" ? 1200 : 600;
  const map = React.useMemo(() => floorTex(m, r.w, r.h, tile), [m.id, m.hex, r.w, r.h, tile]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <mesh position={[(r.x + r.w / 2) * S, isOutdoor(r) ? -0.02 : 0, (r.y + r.h / 2) * S]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={(e) => { e.stopPropagation(); onPick(r.id); }}>
      <planeGeometry args={[r.w * S, r.h * S]} />
      <meshStandardMaterial map={map ?? undefined} color={map ? "#ffffff" : m.hex} roughness={m.pattern === "stone" ? 0.35 : 0.75} emissive={hl ? "#ff2d95" : "#000000"} emissiveIntensity={hl ? 0.35 : 0} />
    </mesh>
  );
}

/** Which doors are shut in this view, and how to open or close one. Doors start open. */
export type DoorState = { shut: ReadonlySet<string>; toggle: (id: string) => void };

/** A door leaf on its hinge that swings smoothly between shut and open; click it to open or close. */
function DoorLeaf({ id, w, h, into, doors }: { id: string; w: number; h: number; into: number; doors?: DoorState }) {
  const hinge = React.useRef<THREE.Group>(null!);
  const open = !doors?.shut.has(id);
  const target = open ? -into * 1.5 : 0;
  useFrame(({invalidate}, dt) => {
    const g = hinge.current; if (!g) return;
    const d = target - g.rotation.y;
    if(Math.abs(d)>.002)invalidate();
    g.rotation.y = Math.abs(d) < 0.002 ? target : g.rotation.y + d * Math.min(1, dt * 8);
  });
  const click = (e: { stopPropagation: () => void; delta: number }) => {
    if (!doors) return;
    e.stopPropagation();
    if (e.delta > 6) return; // a drag to look around, not a click
    doors.toggle(id);
  };
  return (
    <group ref={hinge} position={[-w / 2, 0, 0]} rotation={[0, target, 0]}>
      <mesh position={[w / 2, h / 2, 0]} castShadow onClick={click} onPointerOver={() => { if (doors) document.body.style.cursor = "pointer"; }} onPointerOut={() => { document.body.style.cursor = ""; }}>
        <boxGeometry args={[w - 0.01, h - 0.01, 0.035]} /><meshStandardMaterial color="#8A5E3B" roughness={0.6} />
      </mesh>
      {Array.from({length:5},(_,i)=><mesh key={i} position={[w*(i+1)/6,h/2,0]}><boxGeometry args={[.007,h-.02,.037]}/><meshStandardMaterial color="#563827"/></mesh>)}
      <mesh position={[w - 0.08, h * 0.48, 0.03 * into]}><sphereGeometry args={[0.02, 10, 8]} /><meshStandardMaterial color="#C9A46A" metalness={0.8} roughness={0.3} /></mesh>
      <mesh position={[w - 0.08, h * 0.48, -0.03 * into]}><sphereGeometry args={[0.02, 10, 8]} /><meshStandardMaterial color="#C9A46A" metalness={0.8} roughness={0.3} /></mesh>
    </group>
  );
}

function Wall({ plan, s, height, roomsById, doors }: { plan: Plan; s: WallSeg; height: number; roomsById: Map<string, Room>; doors?: DoorState }) {
  // which room sits on each face: "after" = +z (horizontal) / +x (vertical)
  const faceColor = (after: boolean) => {
    const r = s.rooms.map((id) => roomsById.get(id)!).find((rm) => rm && (s.horiz ? Math.abs(rm.y - s.y1) < 1 === after : Math.abs(rm.x - s.x1) < 1 === after));
    if (!r || isOutdoor(r)) {const side:Side=s.horiz?(after?"s":"n"):(after?"e":"w");return plan.facadeDesign?.sides?.[side]?.colors.main_wall??plan.facadeDesign?.colors.main_wall??"#E6E0D5";}
    if (r.accentWall) {
      const side = s.horiz ? (Math.abs(r.y - s.y1) < 1 ? "n" : "s") : (Math.abs(r.x - s.x1) < 1 ? "w" : "e");
      if (side === r.accentWall.side) return resolveMaterial(plan, r.accentWall.ref)?.hex ?? wallMat(plan, r).hex;
    }
    return wallMat(plan, r).hex;
  };
  // the outside faces carry the grain of the material the design layer chose, so the walls are not flat colour
  const outside = (after: boolean) => {
    const r = s.rooms.map((id) => roomsById.get(id)!).find((rm) => rm && (s.horiz ? Math.abs(rm.y - s.y1) < 1 === after : Math.abs(rm.x - s.x1) < 1 === after));
    return !r || isOutdoor(r);
  };
  const face = (after: boolean) => {
    const hex = faceColor(after);
    const id = outside(after) ? plan.facadeDesign?.materials?.main_wall : undefined;
    const base = id ? MATERIAL_BY_ID.get(id) : undefined;
    const canvas = base ? materialCanvas({ ...base, hex }, 256) : null;
    if (!canvas) return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9 });
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(4, 2);
    return new THREE.MeshStandardMaterial({ map: t, color: "#ffffff", roughness: 0.9 });
  };
  const mats = React.useMemo(() => {
    const a = face(true);
    const b = face(false);
    const top = new THREE.MeshStandardMaterial({ color: "#2B2A28", roughness: 1 });
    const end = new THREE.MeshStandardMaterial({ color: "#D9D3C8", roughness: 0.9 });
    // box faces: +x, -x, +y, -y, +z, -z
    return s.horiz ? [end, end, top, top, a, b] : [a, b, top, top, end, end];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, plan.palette, plan.rooms, plan.facadeDesign]);
  const seg = { ...s, height: s.compound ? s.height : height, openings: s.openings.map((o) => ({ ...o, height: Math.min(o.height, height - o.sill) })) };
  const pieces = wallPieces(seg);
  return (
    <group>
      {pieces.map((p, i) => {
        const len = p.b - p.a, cx = (s.horiz ? s.x1 : s.y1) + (p.a + p.b) / 2;
        const pos: [number, number, number] = s.horiz ? [cx * S, ((p.z0 + p.z1) / 2) * S, s.y1 * S] : [s.x1 * S, ((p.z0 + p.z1) / 2) * S, cx * S];
        const size: [number, number, number] = s.horiz ? [len * S + (p.a === 0 ? s.thick * S / 2 : 0), (p.z1 - p.z0) * S, s.thick * S] : [s.thick * S, (p.z1 - p.z0) * S, len * S + (p.a === 0 ? s.thick * S / 2 : 0)];
        return <mesh key={i} position={pos} castShadow receiveShadow material={mats}><boxGeometry args={size} /></mesh>;
      })}
      {s.openings.map((o) => {
        const mid = (s.horiz ? s.x1 : s.y1) + (o.a + o.b) / 2, w = (o.b - o.a) * S;
        const base: [number, number, number] = s.horiz ? [mid * S, 0, s.y1 * S] : [s.x1 * S, 0, mid * S];
        const ry = s.horiz ? 0 : Math.PI / 2;
        if (o.kind === "window") {
          const h = Math.min(o.height, height - o.sill) * S;
          if(h<=0)return null;
          return (
            <group key={o.id} position={base} rotation={[0, ry, 0]}>
              <mesh position={[0, o.sill * S + h / 2, 0]}><boxGeometry args={[w, h, 0.01]} /><meshStandardMaterial color="#8db0c4" transparent opacity={0.37} roughness={0.16} metalness={.26} /></mesh>
              {[[-w / 2, h], [w / 2, h], [0, h]].map(([x], i) => <mesh key={i} position={[x as number, o.sill * S + h / 2, 0]}><boxGeometry args={[0.04, h, 0.06]} /><meshStandardMaterial color={plan.facadeDesign?.sides?.[o.side]?.colors.window_frame??plan.facadeDesign?.colors.window_frame??"#443f38"} metalness={.3} roughness={.48}/></mesh>)}
              <mesh position={[0, o.sill * S, 0]}><boxGeometry args={[w, 0.04, s.thick * S + 0.04]} /><meshStandardMaterial color="#D8D2C6" /></mesh>
            </group>
          );
        }
        if (o.kind === "door") {
          const h = Math.min(o.height, height) * S;
          // leaf hinged at the start; open swings it right back into the room
          const into = (o.side === "n" || o.side === "w") === ((o.swing ?? "in") === "in") ? 1 : -1;
          return (
            <group key={o.id} position={base} rotation={[0, ry, 0]}>
              <DoorLeaf id={o.id} w={w} h={h} into={into} doors={doors} />
              <mesh position={[0, h + 0.02, 0]}><boxGeometry args={[w + 0.08, 0.04, s.thick * S + 0.02]} /><meshStandardMaterial color="#7A5232" /></mesh>
            </group>
          );
        }
        return null;
      })}
    </group>
  );
}

function FurnitureItem({ f, hl, selected, onPick }: { f: Furniture; hl: boolean; selected: boolean; onPick: (id: string) => void }) {
  const c = FURNITURE_CATALOG[f.kind];
  const turned = f.rot === 90 || f.rot === 270;
  const width = turned ? f.h : f.w, depth = turned ? f.w : f.h;
  const params = React.useMemo(() => ({ ...(f.params ?? {}), width, depth }), [f.params, width, depth]);
  return (
    <group position={[(f.x + f.w / 2) * S, 0, (f.y + f.h / 2) * S]} rotation={[0, (f.rot * Math.PI) / 180, 0]} onClick={(e) => { e.stopPropagation(); onPick(f.id); }}>
      <group position={[0,(c.mount??0)*S,0]}><FurnitureMesh kind={f.kind} params={params} width={width} depth={depth} height={Number(f.params?.height ?? c.height)} color={c.color} rug={f.rug?.patternId} opts={{ pulse: hl, castShadow: true }} /></group>
      {c.mount===undefined && !["rug","yoga-mat","car"].includes(f.kind) && <Contact w={width*S} d={depth*S}/>}
      <Styling kind={f.kind} w={width*S} d={depth*S} h={Number(f.params?.height??c.height)*S}/>
      {selected && <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[width * S + 0.06, depth * S + 0.06]} /><meshBasicMaterial color="#8b7cf6" transparent opacity={0.35} /></mesh>}
    </group>
  );
}

function Env({mood}:{mood:Mood}) {
  const { gl, scene } = useThree();
  React.useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const room=new RoomEnvironment(), target=pm.fromScene(room, 0.04);
    const env=target.texture;
    room.dispose();
    scene.environment = env;
    return () => { target.dispose(); pm.dispose(); scene.environment = null; };
  }, [gl, scene]);
  React.useEffect(()=>{
    scene.environmentIntensity=mood==="Night"?.065:mood==="Evening"?.18:.38;
    gl.toneMappingExposure=mood==="Day"?.89:1;
  },[mood,gl,scene]);
  return null;
}

type Route = ReturnType<typeof walkRoute>;
type Motion = { distance:number; playing:boolean; forward:boolean; jump?:number };
function pose(camera:THREE.Camera,route:Route,ms:number) {
  const {p,yaw,pitch}=tourFrame(route,ms);
  camera.position.set(p.x*S,1.6,p.y*S);
  camera.rotation.set(pitch,yaw,0,"YXZ");
}

const moods={
  Day:{sky:"#8fb5da",fill:.77,sun:3.5,power:.62},
  Evening:{sky:"#5b769c",fill:.46,sun:1.15,power:2.35},
  Task:{sky:"#d0ddeb",fill:.92,sun:1.6,power:1.95},
  Night:{sky:"#182639",fill:.21,sun:.12,power:.9}
};
type Mood=keyof typeof moods;
function LocalLights({plan,lift,mood,walk}:{plan:Plan;lift:number;mood:Mood;walk:boolean}){
  const [roomId,setRoomId]=React.useState("");
  useFrame(({camera})=>{
    if(!walk)return;
    const x=camera.position.x/S,y=camera.position.z/S;
    const id=plan.rooms.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)?.id??"";
    if(id!==roomId)setRoomId(id);
  });
  const lights=React.useMemo(()=>{
    const room=walk && plan.rooms.find(r=>r.id===roomId);
    if(!room)return plan.lights.slice(0,14);
    const dist=(l:Plan["lights"][number])=>l.roomId===room.id ? 0 : Math.hypot(l.x-room.x-room.w/2,l.y-room.y-room.h/2);
    return plan.lights.slice().sort((a,b)=>dist(a)-dist(b)).slice(0,8);
  },[roomId,walk,plan]);
  return <>{lights.map(l=><pointLight key={l.id} position={[l.x*S,lift+Math.min(l.mountH,plan.wallHeight-(l.kind==="pendant"?620:210))*S,l.y*S]}
    intensity={Math.min(6,l.lumens/850)*moods[mood].power} distance={5.6} decay={2}
    color={mood==="Task"?"#fffdf7":l.cct<3500 || mood==="Night"?"#ffd8a4":l.cct>=5000?"#eaf0ff":"#ffeed8"}/>)}</>;
}

/** Renders (4 angles, 2048/4096) and fly-through recording, triggered from the studio by window events. */
function Exporter({ center, radius, plan,route }: { route:Route|null; center: THREE.Vector3; radius: number; plan: Plan }) {
  const { gl, scene, camera, size } = useThree();
  const fly = React.useRef<{ t0:number; route:Route; dur:number; finish:(ok:boolean)=>void } | null>(null);
  React.useEffect(() => {
    const onRender = (ev: Event) => {
      const { px, resolve } = (ev as CustomEvent<{ px: number; resolve: (urls: string[]) => void }>).detail;
      const prev = { w: size.width, h: size.height, pos: camera.position.clone(), q: camera.quaternion.clone(), ratio: gl.getPixelRatio() };
      const W = px, H = Math.round(px * 0.625);
      gl.setPixelRatio(1); gl.setSize(W, H, false);
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) { (camera as THREE.PerspectiveCamera).aspect = W / H; (camera as THREE.PerspectiveCamera).updateProjectionMatrix(); }
      const urls: string[] = [];
      for (const az of [45, 135, 225, 315]) {
        const a = (az * Math.PI) / 180, el = (35 * Math.PI) / 180;
        camera.position.set(center.x + radius * Math.cos(el) * Math.sin(a), center.y + radius * Math.sin(el), center.z + radius * Math.cos(el) * Math.cos(a));
        camera.lookAt(center);
        gl.render(scene, camera);
        urls.push(gl.domElement.toDataURL("image/png"));
      }
      gl.setPixelRatio(prev.ratio); gl.setSize(prev.w, prev.h, false);
      camera.position.copy(prev.pos); camera.quaternion.copy(prev.q);
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) { (camera as THREE.PerspectiveCamera).aspect = prev.w / prev.h; (camera as THREE.PerspectiveCamera).updateProjectionMatrix(); }
      resolve(urls);
    };
    const onFly = (ev: Event) => {
      (ev as CustomEvent).detail.handled=true;
      const { resolve } = (ev as CustomEvent<{ resolve: (b: Blob | null) => void }>).detail;
      if(!route?.path.length || fly.current || typeof MediaRecorder==="undefined") {resolve(null);return;}
      const length=route.duration;
      const oldPos=camera.position.clone(), oldRotation=camera.rotation.clone();
      let stream:MediaStream|undefined;
      try {
        const mime=["video/mp4","video/webm;codecs=vp8","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
        if(!mime || length<1){resolve(null);return;}
        stream=gl.domElement.captureStream(30);
        const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6000000});
        const chunks:Blob[]=[];
        let complete=false;
        const finish=(ok:boolean)=>{
          if(!fly.current)return;
          fly.current=null;
          complete=ok;
          if(rec.state!=="inactive") rec.stop();
          stream?.getTracks().forEach(t=>t.stop());
          camera.position.copy(oldPos); camera.rotation.copy(oldRotation);
          if(!ok) resolve(null);
        };
        rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        rec.onstop=()=>resolve(complete && chunks.length ? new Blob(chunks,{type:mime}) : null);
        rec.onerror=()=>finish(false);
        rec.start();
        fly.current={t0:performance.now(),route,dur:length,finish};
      } catch {stream?.getTracks().forEach(t=>t.stop());resolve(null);}
    };
    window.addEventListener("ng:render", onRender);
    if(route)window.addEventListener("ng:flythrough", onFly);
    return () => { fly.current?.finish(false); window.removeEventListener("ng:render", onRender); window.removeEventListener("ng:flythrough", onFly); };
  }, [gl, scene, camera, size, center, radius, plan,route]);
  useFrame(() => {
    const f=fly.current;
    if(!f)return;
    const t=Math.min(1,(performance.now()-f.t0)/f.dur);
    pose(camera,f.route,t*f.dur);
    if(t===1)f.finish(true);
  });
  return null;
}

/** The building itself (floors, walls, furniture, lights, ceilings) in metres. Shared by the 3D view and AR. */
export function PlanModel({ plan, highlightIds = [], selectedId, onPick = () => {}, height, wallsCut = false, doors }: {
  plan: Plan; highlightIds?: string[]; selectedId?: string | null; onPick?: (id: string) => void; height: number; wallsCut?: boolean;
  /** Doors the viewer can open and close (this floor only). */
  doors?: DoorState;
}) {
  const walls = React.useMemo(() => {
    const face=plan.facing??"s",edge=frontEdge(footprintOf(plan),face),horizontal=face==="s"||face==="n";
    return wallSegments(plan).filter(w=>!w.compound || w.horiz!==horizontal || Math.abs((horizontal?w.y1:w.x1)-edge)>1);
  }, [plan]);
  const roomsById = React.useMemo(() => new Map(plan.rooms.map((r) => [r.id, r])), [plan.rooms]);
  const ceiling = (r: Room) => CEILINGS.find((c) => c.id === r.ceiling);
  const pick = onPick;
  return (
    <group>
      {plan.rooms.filter((r) => !r.voidSpace).map((r) => <Floor key={r.id} plan={plan} r={r} hl={highlightIds.includes(r.id)} onPick={pick} />)}
      {walls.map((s, i) => <Wall key={i} plan={plan} s={s} height={height} roomsById={roomsById} doors={doors} />)}
      {plan.rooms.filter((r) => isOutdoor(r) && !r.site && r.kind !== "garden" && (r.voidSpace || (plan.level ?? 0) > 0)).map((r) => <Railing key={`rail-${r.id}`} plan={plan} r={r} />)}
      {plan.furniture.map((f) => <FurnitureItem key={f.id} f={f} hl={highlightIds.includes(f.id)} selected={f.id === selectedId} onPick={pick} />)}
      {!wallsCut && plan.lights.map(l=>{
        const hanging=l.kind==="pendant",y=Math.min(l.mountH,height)*S;
        return <group key={l.id} position={[l.x*S,y,l.y*S]}>
          {hanging && <>
            <mesh position={[0,-.22,0]}><cylinderGeometry args={[.006,.006,.44,8]}/><meshStandardMaterial color="#3f3424"/></mesh>
            <mesh position={[0,-.45,0]}><cylinderGeometry args={[.064,.22,.21,28,1,true]}/><meshStandardMaterial color="#aa7a43" metalness={.58} roughness={.33} side={THREE.DoubleSide}/></mesh>
          </>}
          <mesh position={[0,hanging?-.53:-.035,0]}>
            {hanging?<sphereGeometry args={[.074,16,12]} />:<cylinderGeometry args={[.09,.09,.03,16]}/>}
            <meshStandardMaterial color="#fff6e0" emissive={l.cct<3300?"#ffe3a8":"#fffefa"} emissiveIntensity={1.4} />
          </mesh>
        </group>;
      })}
      {/* false ceilings: a cove band so the ceiling choice is visible in a cut-away */}
      {!wallsCut && plan.rooms.filter((r) => ceiling(r) && !isOutdoor(r)).map((r) => (
        <mesh key={`c-${r.id}`} position={[(r.x + r.w / 2) * S, (plan.wallHeight - 150) * S, (r.y + r.h / 2) * S]}>
          <boxGeometry args={[r.w * S - 0.12, 0.02, r.h * S - 0.12]} />
          <meshStandardMaterial color={ceiling(r)!.hex} transparent opacity={0.35} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * A railing round the open edges of a terrace, balcony or sit-out above the ground: a glass panel in a
 * metal handrail. An edge with a room behind it is a wall, so it gets none.
 */
function Railing({ plan, r }: { plan: Plan; r: Room }) {
  const nb = React.useMemo(() => neighbours(plan, r.id), [plan, r.id]);
  const H = 1.0, T = 0.05;
  const open = (side: Side, len: number) =>
    nb.filter((n) => n.side === side && !isOutdoor(n.room) && !isUnbuilt(n.room)).reduce((t, n) => t + n.shared, 0) < len * 0.5;
  const x0 = r.x * S, x1 = (r.x + r.w) * S, z0 = r.y * S, z1 = (r.y + r.h) * S;
  const runs: { k: string; cx: number; cz: number; lx: number; lz: number }[] = [];
  if (open("n", r.w)) runs.push({ k: "n", cx: (x0 + x1) / 2, cz: z0, lx: x1 - x0, lz: 0 });
  if (open("s", r.w)) runs.push({ k: "s", cx: (x0 + x1) / 2, cz: z1, lx: x1 - x0, lz: 0 });
  if (open("w", r.h)) runs.push({ k: "w", cx: x0, cz: (z0 + z1) / 2, lx: 0, lz: z1 - z0 });
  if (open("e", r.h)) runs.push({ k: "e", cx: x1, cz: (z0 + z1) / 2, lx: 0, lz: z1 - z0 });
  return (
    <group>
      {runs.map((p) => (
        <group key={p.k}>
          <mesh position={[p.cx, H, p.cz]} castShadow>
            <boxGeometry args={[p.lx + T, T, p.lz + T]} />
            <meshStandardMaterial color="#33373D" roughness={0.35} metalness={0.7} />
          </mesh>
          <mesh position={[p.cx, H / 2 + 0.04, p.cz]}>
            <boxGeometry args={[Math.max(p.lx, 0.014), H - 0.12, Math.max(p.lz, 0.014)]} />
            <meshPhysicalMaterial color="#AEC6D0" transparent opacity={0.25} roughness={0.04} metalness={0.1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** First-person walk: eye height 1.6 m, drag to look, WASD / arrow keys to move, walls and shut
 *  doors stop you, F opens or closes the nearest door. */
function WalkControls({ plan, start, doors,route,motion,dot,stopped }: { route:Route;motion:React.RefObject<Motion>;dot:React.RefObject<SVGCircleElement|null>;stopped:()=>void; plan: Plan; start: THREE.Vector3; doors: DoorState }) {
  const { camera, gl } = useThree();
  const yaw = React.useRef(0), pitch = React.useRef(0), keys = React.useRef(new Set<string>());
  const live = React.useRef(doors);
  React.useEffect(() => { live.current = doors; }, [doors]);
  React.useEffect(() => {
    camera.position.copy(start); camera.rotation.order = "YXZ";
    const el = gl.domElement; let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { if(motion.current.playing) stopped(); drag = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      yaw.current -= (e.clientX - drag.x) * 0.005; pitch.current = Math.max(-1.2, Math.min(1.2, pitch.current - (e.clientY - drag.y) * 0.005));
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = () => { drag = null; };
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (k === "f" && !e.repeat) {
        const d = nearestDoor(plan, camera.position.x / S, camera.position.z / S, 1800);
        if (d) live.current.toggle(d.id);
        return;
      }
      keys.current.add(k);
    };
    const blur=()=>{keys.current.clear();motion.current.forward=false;drag=null;};
    window.addEventListener("blur",blur);
    const ku = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    el.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku);
    return () => { window.removeEventListener("blur",blur); el.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); };
  }, [camera, gl, start,plan,motion,stopped]);
  useFrame((_, dt) => {
    const k = keys.current, v = 1.4 * Math.min(dt, 0.05);
    const state=motion.current;
    dot.current?.setAttribute("cx",String(camera.position.x/S));
    dot.current?.setAttribute("cy",String(camera.position.z/S));
    if(route.path.length && (state.playing || state.jump!==undefined)){
      const len=route.duration;
      state.distance=state.jump ?? Math.min(len,state.distance+Math.min(.1,dt)*1000);
      state.jump=undefined;
      pose(camera,route,state.distance);
      yaw.current=camera.rotation.y; pitch.current=camera.rotation.x;
      if(state.distance>=len) stopped();
      return;
    }
    const f = (state.forward || k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
    const r = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
    if (k.has("q")) yaw.current += 1.5 * Math.min(dt, 0.05);
    if (k.has("e")) yaw.current -= 1.5 * Math.min(dt, 0.05);
    if (f || r) {
      const nx = camera.position.x + (-Math.sin(yaw.current) * f + Math.cos(yaw.current) * r) * v;
      const nz = camera.position.z + (-Math.cos(yaw.current) * f - Math.sin(yaw.current) * r) * v;
      const shut = live.current.shut;
      if (canStand(plan, nx / S, nz / S, shut)) { camera.position.x = nx; camera.position.z = nz; }
      else if (canStand(plan, nx / S, camera.position.z / S, shut)) camera.position.x = nx;
      else if (canStand(plan, camera.position.x / S, nz / S, shut)) camera.position.z = nz;
    }
    camera.rotation.set(pitch.current, yaw.current, 0);
  });
  return null;
}

export { canStand, nearestDoor } from "@/lib/walk";

const SLAB = 150; // mm of floor slab between storeys

export default function Plan3D({ plan, mode = "3d", highlightIds = [], selectedId, onSelect, wallsCut = false, className, below = [], above = [], onFacade }: {
  plan: Plan; mode?: Mode3D; highlightIds?: string[]; selectedId?: string | null; onSelect?: (id: string | null) => void; wallsCut?: boolean; className?: string;
  /** Floors under this one, ground first: drawn beneath it so the whole building shows. */
  below?: Plan[];
  /** Floors over this one, drawn only in the elevation so the whole front shows. */
  above?: Plan[];
  /** Change the facade treatment shown in the elevation. */
  onFacade?: (style: string) => void;
}) {
  const elev = mode === "elevation";
  const fp = plan.rooms.length ? footprintOf(plan) : { x: 0, y: 0, w: plan.width, h: plan.height };
  const stackH = mode === "walk" ? 0 : below.reduce((t, p) => t + p.wallHeight + SLAB, 0) * S;
  const ups = elev ? above : [];
  const center = React.useMemo(() => new THREE.Vector3((fp.x + fp.w / 2) * S, 0.8 + stackH / 2, (fp.y + fp.h / 2) * S), [fp.x, fp.y, fp.w, fp.h, stackH]);
  // Room labels render into a layer this component owns; by default drei mounts them inside the
  // canvas container, which the canvas clears first on unmount, so leaving 3D threw removeChild.
  const labels = React.useRef<HTMLDivElement>(null!);
  const radius = Math.max(fp.w, fp.h, stackH / S) * S * 1.25 + 4;
  const height = wallsCut ? 1200 : plan.wallHeight;
  const pick = (id: string) => onSelect?.(id);
  const iso = mode === "iso";
  const az = Math.PI / 4, el = (35 * Math.PI) / 180;
  const camPos: [number, number, number] = [center.x + radius * Math.cos(el) * Math.sin(az), radius * Math.sin(el), center.z + radius * Math.cos(el) * Math.cos(az)];
  const [mood,setMood]=React.useState<Mood>("Day");
  const scene=moods[mood];
  const walk = mode === "walk";
  const [shut, setShut] = React.useState<ReadonlySet<string>>(() => new Set());
  const doors = React.useMemo<DoorState>(() => ({ shut, toggle: (id) => setShut((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; }) }), [shut]);
  // stack the floors below under this one (not while walking through this floor)
  const stack = walk ? [] : below;
  const bases = stack.map((_, i) => stack.slice(0, i).reduce((t, p) => t + p.wallHeight + SLAB, 0));
  const lift = stack.length ? (bases[bases.length - 1] + stack[stack.length - 1].wallHeight + SLAB) * S : 0;
  const upBases = ups.map((_, i) => lift / S + plan.wallHeight + SLAB + ups.slice(0, i).reduce((t, p) => t + p.wallHeight + SLAB, 0));
  const storeys = [...stack.map((p, i) => ({ base: bases[i], height: p.wallHeight })), { base: lift / S, height: plan.wallHeight }, ...ups.map((p, i) => ({ base: upBases[i], height: p.wallHeight }))];
  const [viewFace,setViewFace]=React.useState<Side|null>(null);
  const cameraFace=elev&&plan.facadeDesign?.sides&&viewFace?viewFace:plan.facing??"s";
  const frame: ElevationFrame = React.useMemo(() => elevationFrame(fp, cameraFace), [fp.x, fp.y, fp.w, fp.h, cameraFace]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalH = (storeys[storeys.length - 1].base + storeys[storeys.length - 1].height + SLAB) * S + 1.1;
  const [aspect,setAspect]=React.useState(1.25);
  const [angle,setAngle]=React.useState(true);
  const front = React.useMemo(()=>{
    const f=frontCamera(frame,totalH,aspect);
    if(angle){
      const offset=f.position.clone().sub(f.target).applyAxisAngle(new THREE.Vector3(0,1,0),.215);
      f.position.copy(f.target).addScaledVector(offset,1.14);
      f.position.y=Math.max(1.65,totalH*.32);
    }
    return f;
  },[frame,totalH,aspect,angle]);
  const sunTarget=React.useMemo(()=>{
    const obj=new THREE.Object3D();
    obj.position.copy(center);obj.updateMatrixWorld();
    return obj;
  },[center]);
  const style = facadeOf(plan.facade);
  const authored=!!plan.facadeDesign?.sides;
  const allLevels=[...stack,plan,...ups];
  const aboveGround=allLevels.filter(p=>(p.level??0)>=0);
  const aboveStoreys=storeys.filter((_,i)=>(allLevels[i]?.level??0)>=0);
  const presentationDoors=React.useMemo<DoorState>(()=>({shut:new Set(plan.openings.filter(o=>o.kind==="door").map(o=>o.id)),toggle:()=>{}}),[plan]);
  const wrap = React.useRef<HTMLDivElement>(null);
  React.useEffect(()=>{
    if(!wrap.current || !elev)return;
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      if(width&&height)setAspect(width/height);
    });
    observer.observe(wrap.current);
    return ()=>observer.disconnect();
  },[elev]);
  const saveImage = () => {
    const c = wrap.current?.querySelector("canvas"); if (!c) return;
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "front-elevation.png"; document.body.appendChild(a); a.click(); a.remove();
  };
  const route=React.useMemo(()=>walk ? walkRoute(plan,shut) : null,[walk,plan,shut]);
  const start=React.useMemo(()=>{
    const p=route?.path[0];
    return p ? new THREE.Vector3(p.x*S,1.6,p.y*S) : new THREE.Vector3(center.x,1.6,center.z);
  },[route,center]);
  const dot=React.useRef<SVGCircleElement>(null);
  const motion=React.useRef<Motion>({distance:0,playing:false,forward:false});
  const [playing,setPlaying]=React.useState(false);
  const stopped=React.useCallback(()=>{motion.current.playing=false;setPlaying(false);},[setPlaying]);
  React.useEffect(()=>{motion.current={distance:0,playing:false,forward:false};stopped();},[route,stopped]);
  const jumpTo=(ms:number)=>{
    if(!route)return;
    stopped();
    motion.current.jump=ms;
  };

  return (
    <div ref={wrap} className={`relative ${className ?? "h-full w-full"}`} data-testid="plan-3d" data-mode={mode}>
      <Canvas frameloop={walk?"always":"demand"} shadows={{type:THREE.PCFShadowMap}} gl={{ preserveDrawingBuffer: true, antialias: true, toneMapping: THREE.ACESFilmicToneMapping }} dpr={[1, walk?1.2:1.5]} onPointerMissed={() => onSelect?.(null)}>
        <color attach="background" args={[elev || walk ? scene.sky : "#14141a"]} />
        {elev && <mesh position={[center.x,0,center.z]}>
          <sphereGeometry args={[190,40,24]}/>
          <shaderMaterial side={THREE.BackSide} depthWrite={false}
            uniforms={{zenith:{value:new THREE.Color(scene.sky)},horizon:{value:new THREE.Color(mood==="Night"?"#46516a":mood==="Evening"?"#efa675":"#fff3df")}}}
            vertexShader="varying float h; void main(){ h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}"
            fragmentShader={"varying float h; uniform vec3 zenith; uniform vec3 horizon; void main(){gl_FragColor=vec4(mix(horizon,zenith,smoothstep(-0.04,0.38,h)),1.0);\n#include <colorspace_fragment>\n}"}/>
        </mesh>}
        {elev
          ? <PerspectiveCamera key={angle?"three-quarter":"elev"} makeDefault position={front.position.toArray()} fov={35} near={0.05} far={600} />
          : iso
          ? <OrthographicCamera makeDefault position={camPos} zoom={Math.min(1400 / (Math.max(fp.w, fp.h) * S * 1.4), 120)} near={-200} far={500} />
          : <PerspectiveCamera makeDefault position={walk ? [start.x, start.y, start.z] : camPos} fov={walk ? 70 : 42} near={0.05} far={500} />}
        {route ? <WalkControls plan={plan} start={start} doors={doors} route={route} motion={motion} dot={dot} stopped={stopped} />
          : elev ? <OrbitControls key={angle?"angle-orbit":"front-orbit"} target={front.target} makeDefault enableDamping maxPolarAngle={Math.PI / 2.05} minAzimuthAngle={front.azimuth - 1.1} maxAzimuthAngle={front.azimuth + 1.1} />
          : <OrbitControls target={center} makeDefault enableDamping maxPolarAngle={Math.PI / 2.05} />}
        <Env mood={mood}/>
        <hemisphereLight args={["#ffffff", "#5a5048", scene.fill]} />
        <directionalLight target={sunTarget} color={mood==="Evening"?"#ffba78":"#fff1d5"}
          position={[center.x+16*Math.sin(frame.turn-.7),center.y+(mood==="Evening"?6:15),center.z+16*Math.cos(frame.turn-.7)]} intensity={scene.sun} castShadow shadow-mapSize={walk?[1024,1024]:[2048,2048]} shadow-bias={-0.00015} shadow-normalBias={.014} shadow-radius={3}
          shadow-camera-left={-radius} shadow-camera-right={radius} shadow-camera-top={radius} shadow-camera-bottom={-radius} shadow-camera-near={1} shadow-camera-far={80} />
        {elev && (mood==="Evening" || mood==="Night") && storeys.slice(0,4).map((st,i)=>
          <pointLight key={i} position={[frame.cx+Math.sin(frame.turn)*(frame.depth/2+1.25),st.base*S+2.15,frame.cz+Math.cos(frame.turn)*(frame.depth/2+1.25)]} color="#ffb261" intensity={5.5} distance={6} decay={2}/>)}
        {!iso && (!elev || mood!=="Day") && <LocalLights plan={plan} lift={lift} mood={mood} walk={walk}/>}

        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center.x, -0.03, center.z]} receiveShadow>
          <planeGeometry args={[elev?320:fp.w * S + 20, elev?320:fp.h * S + 20]} />
          <meshStandardMaterial color={elev ? "#777368" : "#25252c"} roughness={1} />
        </mesh>
        {stack.map((p, i) => (
          <group key={`below-${i}`} position={[0, bases[i] * S, 0]}>
            <PlanModel plan={p} height={p.wallHeight} />
            {authored?<>{(allLevels[i+1]?.rooms??p.rooms).filter(r=>!isUnbuilt(r)).map(r=><mesh key={"slab-"+r.id} position={[(r.x+r.w/2)*S,(p.wallHeight+SLAB/2)*S,(r.y+r.h/2)*S]} receiveShadow castShadow><boxGeometry args={[r.w*S,SLAB*S,r.h*S]}/><meshStandardMaterial color="#d9d4cc" roughness={.9}/></mesh>)}</>:<mesh position={[(fp.x + fp.w / 2) * S, (p.wallHeight + SLAB / 2) * S, (fp.y + fp.h / 2) * S]} receiveShadow castShadow>
              <boxGeometry args={[fp.w * S, SLAB * S, fp.h * S]} />
              <meshStandardMaterial color={elev ? "#d9d4cc" : "#6b6660"} roughness={0.9} transparent={!elev} opacity={elev ? 1 : wallsCut ? 0 : 0.35} />
            </mesh>}
          </group>
        ))}
        <group position={[0, lift, 0]}>
          <PlanModel plan={plan} highlightIds={highlightIds} selectedId={selectedId} onPick={pick} height={height} wallsCut={wallsCut} doors={elev?presentationDoors:doors} />
        </group>
        {walk && plan.rooms.filter(r=>!isOutdoor(r)&&!isUnbuilt(r)).map(r=>
          <mesh key={"roof-"+r.id} position={[(r.x+r.w/2)*S,(plan.wallHeight-10)*S,(r.y+r.h/2)*S]} rotation={[Math.PI/2,0,0]} receiveShadow>
            <planeGeometry args={[r.w*S,r.h*S]}/><meshStandardMaterial color="#f1ede7" roughness={.94}/>
          </mesh>)}
        {elev && (
          <>
            {[...storeys.slice(stack.length)].map((st, i) => authored ? <group key={"slabs-"+i}>{(allLevels[stack.length+i+1]?.rooms??allLevels[stack.length+i].rooms.filter(r=>!isOutdoor(r))).filter(r=>!isUnbuilt(r)).map(r=><mesh key={r.id} position={[(r.x+r.w/2)*S,(st.base+st.height+SLAB/2)*S,(r.y+r.h/2)*S]} receiveShadow castShadow><boxGeometry args={[r.w*S,SLAB*S,r.h*S]}/><meshStandardMaterial color="#d9d4cc" roughness={.9}/></mesh>)}</group> : (
              <mesh key={`slab-${i}`} position={[(fp.x + fp.w / 2) * S, (st.base + st.height + SLAB / 2) * S, (fp.y + fp.h / 2) * S]} receiveShadow castShadow>
                <boxGeometry args={[fp.w * S, SLAB * S, fp.h * S]} /><meshStandardMaterial color="#d9d4cc" roughness={0.9} />
              </mesh>
            ))}
            {ups.map((p, i) => <group key={`above-${i}`} position={[0, upBases[i] * S, 0]}><PlanModel plan={p} height={p.wallHeight} /></group>)}
            {authored ? Object.entries(plan.facadeDesign!.sides!).map(([side,face])=>{
              const f=side as Side, oriented=aboveGround.map(p=>({...p,facing:f}));
              return <FacadeDressing key={side} architectMode concept={composeFront(oriented,style,face.concept)} frame={elevationFrame(fp,f)} levels={aboveStoreys} slab={SLAB} style={style} colors={{...facadeColors(style),...face.colors}}/>;
            }) : <FacadeDressing lanes={frontAccess(stack[0]??plan)} concept={composeFront([...stack,plan,...ups],style,plan.facadeDesign?.concept)} frame={frame} levels={storeys} slab={SLAB} style={style} colors={facadeColors(style, plan.facadeDesign)} materials={plan.facadeDesign?.materials} />}
            {storeys.map((st, i) => {
              const at = frame;
              const c = Math.cos(at.turn), sn = Math.sin(at.turn), lx = at.width / 2 + 0.9, lz = at.depth / 2;
              return (
                <Html key={`lv-${i}`} portal={labels} position={[at.cx + lx * c + lz * sn, st.base * S + 0.4, at.cz - lx * sn + lz * c]} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
                  <span className="whitespace-nowrap rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">{levelName([...stack, plan, ...ups][i]?.level ?? i)} · +{(st.base / 1000).toFixed(2)} m</span>
                </Html>
              );
            })}
            <ElevationShot frame={frame} totalH={totalH} />
          </>
        )}
        {!walk && !elev && !wallsCut && plan.rooms.filter((r) => r.w > 1500 && r.h > 1500).map((r) => (
          <Html key={`lbl-${r.id}`} portal={labels} position={[(r.x + r.w / 2) * S, lift + 0.05, (r.y + r.h / 2) * S]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
            <span className="whitespace-nowrap rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">{r.name}</span>
          </Html>
        ))}
        <Exporter route={route} center={center} radius={radius} plan={plan} />
      </Canvas>
      <div ref={labels} className="pointer-events-none absolute inset-0 isolate overflow-hidden" />
      {elev && (
        <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2" data-testid="elevation-bar">
          <span className="shrink-0 rounded-md bg-black/60 px-2 py-1 text-[11px] font-semibold text-white">{authored?plan.facadeDesign?.sides?.[cameraFace]?.label+" elevation":"Front elevation"}</span>
          <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {authored&&Object.entries(plan.facadeDesign!.sides!).map(([side,face])=><button key={side} onClick={()=>setViewFace(side as Side)} aria-pressed={cameraFace===side} className="shrink-0 rounded-full border border-white/25 bg-black/45 px-3 py-1 text-[11px] text-white aria-pressed:bg-primary aria-pressed:text-primary-foreground">{face.label}</button>)}
            {!authored && FACADE_STYLES.map((f) => (
              <button key={f} type="button" onClick={() => onFacade?.(f)} aria-pressed={style === f} data-testid={`facade-${f.split(" ")[0].toLowerCase()}`}
                className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${style === f ? "border-primary bg-primary text-primary-foreground" : "border-white/30 bg-black/45 text-white hover:bg-black/60"}`}>{f}</button>
            ))}
          </div>
          <button className="shrink-0 rounded-md bg-black/70 px-2 py-1 text-xs text-white" onClick={()=>setAngle(!angle)}>{angle?"Straight":"Perspective"}</button>
          <button type="button" onClick={saveImage} className="shrink-0 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white hover:bg-black/75" data-testid="elevation-save">Save image</button>
        </div>
      )}
      {!iso && <div className="absolute right-2 top-12 flex gap-1 rounded-xl bg-black/75 p-1 text-xs text-white" aria-label="Lighting scene">
        {(Object.keys(moods) as Mood[]).map(m=><button key={m} aria-pressed={m===mood} className="rounded-lg px-2 py-2 aria-pressed:bg-white aria-pressed:text-black" onClick={()=>setMood(m)}>{m}</button>)}
      </div>}
      {route && <div className="absolute inset-x-2 bottom-3 flex flex-col items-center gap-2 text-xs text-white" data-testid="walk-help">
        {route.path.length>0 && <svg className="pointer-events-none h-24 w-28 self-start rounded-xl bg-black/65 p-2" viewBox={[-200,-200,plan.width+400,plan.height+400].join(" ")} role="img" aria-label="Walking route">
          {plan.rooms.filter(r=>!r.site).map(r=><rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} stroke="#fff9" strokeWidth={100} fill="#ffffff17"/>)}
          <polyline points={route.path.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke="#ffe0aa" strokeWidth={165}/>
          <circle ref={dot} r={Math.max(plan.width,plan.height)/28} fill="#6afccc"/>
        </svg>}
        <div className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl bg-black/80 p-1.5">
          {route.path.length>1 ? <>
            <button className="rounded-xl bg-white px-3 py-2 font-medium text-black" data-testid="play-tour" onClick={()=>{
              if(playing){stopped();return;}
              if(motion.current.distance>=route.duration)motion.current.distance=0;
              motion.current.playing=true;setPlaying(true);
            }}>{playing?"Pause":"Play tour"}</button>
            <button className="p-2" onClick={()=>jumpTo(0)}>Restart</button>
            <select aria-label="Visit a room" className="max-w-32 rounded-lg bg-neutral-800 p-2" value="" onChange={e=>jumpTo(Number(e.target.value))}>
              <option disabled value="">Visit room</option>{route.stops.map(s=><option key={s.roomId} value={s.at+1100}>{s.name}</option>)}
            </select></> : <span className="p-2">No continuous route</span>}
          <button className="touch-none select-none rounded-lg bg-white/15 p-2" onPointerDown={e=>{stopped();e.currentTarget.setPointerCapture(e.pointerId);motion.current.forward=true;}} onLostPointerCapture={()=>{motion.current.forward=false;}}>Hold ↑</button>
          <span className="hidden px-2 lg:block">Drag to look · WASD to move · F for doors</span>
        </div>
        {!!route.skipped.length && <p className="rounded-lg bg-black/75 p-1">No clear path to {route.skipped.join(", ")}</p>}
      </div>}
    </div>
  );
}

/** Renders the front elevation on request, for the project zip. */
function ElevationShot({ frame, totalH }: { frame: ElevationFrame; totalH: number }) {
  const { gl, scene, camera, size } = useThree();
  React.useEffect(() => {
    const on = (ev: Event) => {
      const { px, resolve } = (ev as CustomEvent<{ px: number; resolve: (url: string) => void }>).detail;
      const cam = camera as THREE.PerspectiveCamera;
      const prev = { w: size.width, h: size.height, pos: cam.position.clone(), q: cam.quaternion.clone(), ratio: gl.getPixelRatio(), aspect: cam.aspect };
      const W = px, H = Math.round(px * 0.625), f = frontCamera(frame, totalH, W / H);
      gl.setPixelRatio(1); gl.setSize(W, H, false);
      cam.aspect = W / H; cam.updateProjectionMatrix();
      cam.position.copy(f.position); cam.lookAt(f.target);
      gl.render(scene, cam);
      const url = gl.domElement.toDataURL("image/png");
      gl.setPixelRatio(prev.ratio); gl.setSize(prev.w, prev.h, false);
      cam.position.copy(prev.pos); cam.quaternion.copy(prev.q); cam.aspect = prev.aspect; cam.updateProjectionMatrix();
      resolve(url);
    };
    window.addEventListener("ng:render-front", on);
    return () => window.removeEventListener("ng:render-front", on);
  }, [gl, scene, camera, size, frame, totalH]);
  return null;
}

/** Ask the mounted elevation view for a front picture; null when it isn't showing. */
export function requestFrontElevation(px = 2048, waitMs = 3000): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, waitMs);
    window.dispatchEvent(new CustomEvent("ng:render-front", { detail: { px, resolve: (u: string) => { if (!done) { done = true; clearTimeout(t); resolve(u); } } } }));
  });
}

/** Ask the mounted 3D view for 4-angle renders at 2048 or 4096 px. */
export function requestRenders(px: 2048 | 4096): Promise<string[]> {
  return new Promise((resolve) => window.dispatchEvent(new CustomEvent("ng:render", { detail: { px, resolve } })));
}
export function requestFlythrough(): Promise<Blob | null> {
  return new Promise(resolve=>{
    let attempts=0;
    const send=()=>{
      const detail={resolve,handled:false};
      window.dispatchEvent(new CustomEvent("ng:flythrough",{detail}));
      if(!detail.handled){ if(++attempts<80)setTimeout(send,125);else resolve(null); }
    };
    send();
  });
}

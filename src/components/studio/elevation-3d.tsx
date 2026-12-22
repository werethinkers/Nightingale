"use client";
// Front elevation in 3D: the whole building seen from the road, with the slab bands, parapet,
// plinth and one of four facade treatments drawn on the front face.
import * as React from "react";
import * as THREE from "three";
import { Foliage } from "../three/scene-details";
import type { Side } from "@/lib/plan";
import { conceptFor, facadeDefaults, tidyConcept, type FacadeConcept, type FacadeElement, type FacadeStyle, type FacadeSurface } from "../../lib/facade";
import { MATERIAL_BY_ID } from "../../lib/library";
import { materialCanvas } from "../../lib/textures";

const S = 0.001;
export { FACADE_STYLES, facadeOf, type FacadeStyle } from "../../lib/facade";

/** Turn applied to a frame whose front faces +z so that it faces the road. */
export const frontTurn = (facing: Side = "s") => ({ s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 })[facing];

export type ElevationFrame = {
  /** Footprint centre in world metres. */
  cx: number; cz: number;
  /** Frontage and depth in metres, seen from the road. */
  width: number; depth: number;
  turn: number;
};
export function elevationFrame(fp: { x: number; y: number; w: number; h: number }, facing: Side = "s"): ElevationFrame {
  const side = facing === "e" || facing === "w";
  return { cx: (fp.x + fp.w / 2) * S, cz: (fp.y + fp.h / 2) * S, width: (side ? fp.h : fp.w) * S, depth: (side ? fp.w : fp.h) * S, turn: frontTurn(facing) };
}
/** A point in the road-facing frame (x across the front, z towards the road) in world metres. */
export function toWorld(f: ElevationFrame, lx: number, ly: number, lz: number): THREE.Vector3 {
  const c = Math.cos(f.turn), s = Math.sin(f.turn);
  return new THREE.Vector3(f.cx + lx * c + lz * s, ly, f.cz - lx * s + lz * c);
}
/** Camera that fits the whole building, looking straight at the front. */
export function frontCamera(f: ElevationFrame, totalH: number, aspect = 1.7, fov = 35) {
  const t = Math.tan((fov * Math.PI) / 360);
  const dist = Math.max((totalH * 1.3) / 2 / t, (f.width * 1.25) / 2 / (t * aspect)) + f.depth / 2;
  const y = totalH * 0.45;
  return { position: toWorld(f, 0, Math.max(1.6, y), dist), target: toWorld(f, 0, y, 0), azimuth: Math.atan2(Math.sin(f.turn), Math.cos(f.turn)) };
}

const jaaliTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t || typeof document === "undefined") return t;
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = "destination-out";
    for (const [x, y] of [[32, 32], [96, 32], [32, 96], [96, 96], [64, 64], [0, 64], [128, 64], [64, 0], [64, 128]]) {
      g.beginPath(); g.ellipse(x, y, 20, 20, Math.PI / 4, 0, Math.PI * 2); g.fill();
    }
    t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
})();

/** The grain of the material the design layer picked for a facade surface, drawn once and reused. */
const faceTex = new Map<string, THREE.Texture | null>();
function surfaceTex(materialId: string | undefined, hex: string, sx: number, sy: number) {
  if (!materialId) return null;
  const key = `${materialId}:${hex}`;
  let t = faceTex.get(key);
  if (t === undefined) {
    const base = MATERIAL_BY_ID.get(materialId==="wood"?"teak":materialId==="stone"?"indian-marble":materialId);
    const c = base ? materialCanvas({ ...base, hex }, 256) : null;
    t = c ? new THREE.CanvasTexture(c) : null;
    if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
    faceTex.set(key, t);
  }
  if (!t) return null;
  const tt = t.clone(); tt.needsUpdate = true; tt.repeat.set(Math.max(0.2, sx / 1.2), Math.max(0.2, sy / 1.2));
  return tt;
}

function Box({ p, s, color, rough = 0.8, metal = 0, mat }: { p: [number, number, number]; s: [number, number, number]; color: string; rough?: number; metal?: number; mat?: string }) {
  const [w,h]=s;
  const map=React.useMemo(()=>surfaceTex(mat,color,w,h),[mat,color,w,h]);
  React.useEffect(()=>()=>map?.dispose(),[map]);
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial map={map ?? undefined} color={map ? "#ffffff" : color} roughness={rough} metalness={metal} />
    </mesh>
  );
}

type Lane={a:number;b:number};
/** Open gate leaves are shown retracted. Piers and the plinth stop before each approach. */
function Street({W,z,lanes,c}:{W:number;z:number;lanes:Lane[];c:Record<FacadeSurface,string>}){
  const gaps=lanes.map(g=>[g.a*S-W/2,g.b*S-W/2]);
  const piers=gaps.concat([[W/2,W/2]]).map(([to],i)=>{
    const from=i?gaps[i-1][1]:-W/2;
    return {x:(from+to)/2,w:to-from};
  }).filter(p=>p.w>.07);
  return <>
    {gaps.map(([a,b],i)=><group key={"gate"+i}>
      <Box p={[(a+b)/2,.006,z+.65]} s={[b-a,.015,1.5]} color="#837a6c"/>
      {b-a>1 && <Box p={[(a+b)/2,2.59,z+.21]} s={[b-a,.115,.56]} color={c.sunshade}/>}
      {b-a>1 && <mesh position={[(a+b)/2,2.52,z+.32]}><boxGeometry args={[(b-a)*.78,.02,.035]}/><meshStandardMaterial emissive="#fcb86c" emissiveIntensity={1.5}/></mesh>}
    </group>)}
    {piers.map(({x,w},i)=><group key={i}>
      <Box p={[x,.14,z+.03]} s={[w,.28,.095]} color={c.plinth}/>
      {lanes.length>0 && <>
        <Box p={[x,.47,z+.87]} s={[w,.94,.17]} color={c.main_wall}/>
        <Box p={[x,.96,z+.87]} s={[w,.045,.21]} color={c.coping}/>
        {w>1 && <group>
          <Box p={[x,.23,z+1.19]} s={[w-.08,.46,.43]} color={c.cladding}/>
          {Array.from({length:Math.floor(w/.32)},(_,j)=><group key={j} position={[x-w/2+.21+j*.32,.46,z+1.19]}><Foliage seed={j} height={.36+.095*(j%4)} width={.56}/></group>)}
        </group>}
      </>}
    </group>)}
  </>;
}

/**
 * Slab bands, parapet, plinth and the facade treatment, in the road-facing frame.
 * levels: base and wall height of every storey in mm, ground first. slab: slab thickness in mm.
 */
export function FacadeDressing({ frame, levels, slab, style, colors, materials, concept, lanes=[], architectMode=false }: { architectMode?:boolean; lanes?:Lane[]; frame: ElevationFrame; levels: { base: number; height: number }[]; slab: number; style: FacadeStyle; colors?: Record<FacadeSurface, string>; materials?: Partial<Record<FacadeSurface, string>>; concept?: FacadeConcept }) {
  const c = colors ?? facadeDefaults(style);
  const m = materials ?? {};
  const { width: W, depth: D } = frame;
  const zf = D / 2;
  const roof = levels.length ? (levels[levels.length - 1].base + levels[levels.length - 1].height + slab) * S : 3;
    const tops = levels.map((l) => (l.base + l.height + slab / 2) * S);
  const PAR = 1.0;
  const parts: React.ReactNode[] = [];

  // Legacy default trims, not applied to Gemini-designed houses.
  if(!architectMode){
  parts.push(<Box key="par-f" p={[0, roof + PAR / 2, zf - 0.06]} s={[W, PAR, 0.12]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="par-b" p={[0, roof + PAR / 2, -zf + 0.06]} s={[W, PAR, 0.12]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="par-l" p={[-W / 2 + 0.06, roof + PAR / 2, 0]} s={[0.12, PAR, D]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="par-r" p={[W / 2 - 0.06, roof + PAR / 2, 0]} s={[0.12, PAR, D]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="coping" p={[0, roof + PAR + 0.03, zf - 0.06]} s={[W + 0.1, 0.06, 0.25]} color={c.coping} />);

  // Flush parapet cap with a timber reveal below it. Keep all details above the window heads.
  parts.push(<Box key="reveal" p={[0,roof+.095,zf+.018]} s={[W,.18,.045]} mat="teak" color="#92623f"/>);
  const battens=Math.ceil(W/.16);
  for(let j=0;j<battens;j++){
    parts.push(<Box key={"batten"+j} p={[-W/2+W*(j+.5)/battens,roof+.1,zf+.049]} s={[.012,.175,.025]} color="#543321"/>);
  }
  // slab edge band and a chajja (sunshade) over every storey
  tops.forEach((y, i) => {
    if (i === tops.length - 1) return;
    parts.push(<Box key={`band-${i}`} p={[0, y, zf + 0.06]} s={[W + 0.1, slab * S + 0.1, 0.14]} color={c.slab_band} />);
    parts.push(<Box key={`chajja-${i}`} p={[0, y + 0.02, zf + 0.35]} s={[W * 0.96, 0.08, 0.6]} color={c.sunshade} />);
  });

  }
  // ---- draw the concept's moves ----------------------------------------------------------------
  // Each element is written in fractions of the frontage and in floor numbers, so the same concept
  // reads correctly on a narrow plot and a wide one. Spans map onto the facade left-to-right as seen
  // from the road; floors map onto the storey bases the plan gives us.
  const conc = tidyConcept(concept ?? (architectMode ? {language:"",elements:[]} : conceptFor(style, Math.max(1, levels.length))), Math.max(1, levels.length));
  const px = (f: number) => -W / 2 + W * f;
  const floorBase = (i: number) => (levels[Math.min(i, levels.length - 1)]?.base ?? 0) * S;
  const floorTop = (i: number) => {
    const l = levels[Math.min(i, levels.length - 1)];
    return l ? (l.base + l.height + slab) * S : roof;
  };
  const colourOf = (e: { colour?: string }, fallback: FacadeSurface) => e.colour ?? c[fallback];

  conc.elements.forEach((e: FacadeElement, i: number) => {
    const y0 = floorBase(e.from), y1 = floorTop(e.to), hh = Math.max(0.2, y1 - y0);
    const x0 = "x0" in e ? px(e.x0) : -W / 2, x1 = "x1" in e ? px(e.x1) : W / 2;
    const wSpan = Math.max(0.1, x1 - x0), cx = (x0 + x1) / 2;
    const k = `e${i}`;
    if (e.t === "band") {
      // a band at each floor line between from and to, as deep as the element asks
      for (let f = e.from; f <= e.to && f < levels.length - 1; f++) {
        const y = floorTop(f) - (slab * S) / 2;
        parts.push(<Box key={`${k}-b${f}`} p={[0, y, zf + e.project / 2]} s={[W + 0.1, slab * S + 0.12, e.project]} color={colourOf(e, "slab_band")} mat={e.material} />);
      }
    } else if (e.t === "volume") {
      const d = Math.abs(e.project);
      const z = e.project >= 0 ? zf + d / 2 : zf - d / 2;
      parts.push(<Box key={k} p={[cx, y0 + hh / 2, z]} s={[wSpan, hh, Math.max(0.1, d)]} color={colourOf(e, "feature")} mat={e.material} />);
    } else if (e.t === "clad") {
      parts.push(<Box key={k} p={[cx, y0 + hh / 2, zf + 0.05]} s={[wSpan, hh, 0.08]} color={colourOf(e, "cladding")} rough={0.92} mat={e.material ?? m.cladding} />);
    } else if (e.t === "glass") {
      parts.push(
        <mesh key={k} position={[cx, y0 + hh / 2, zf + 0.03]}>
          <boxGeometry args={[wSpan, hh, 0.03]} />
          <meshPhysicalMaterial color={e.colour ?? c.glazing} transparent opacity={0.32} roughness={0.05} metalness={0.25} />
        </mesh>,
      );
    } else if (e.t === "screen") {
      if (e.kind === "jaali") {
        const t2 = jaaliTex();
        parts.push(
          <mesh key={k} position={[cx, y0 + hh / 2, zf + 0.3]} castShadow>
            <boxGeometry args={[wSpan, hh, 0.04]} />
            <meshStandardMaterial color={colourOf(e, "feature")} alphaMap={t2 ?? undefined} alphaTest={0.5} transparent={!!t2} roughness={0.8}
              onUpdate={(mm) => { if (mm.alphaMap) { mm.alphaMap.repeat.set(wSpan / 0.3, hh / 0.3); mm.alphaMap.needsUpdate = true; } }} />
          </mesh>,
        );
      } else {
        const n = Math.max(3, Math.floor(wSpan / Math.max(0.08, e.spacing)));
        for (let j = 0; j <= n; j++)
          parts.push(<Box key={`${k}-f${j}`} p={[x0 + (wSpan * j) / n, y0 + hh / 2, zf + 0.22]} s={[0.05, hh, 0.24]} color={colourOf(e, "feature")} rough={0.6} mat={e.material ?? m.feature} />);
      }
      if (e.framed) {
        parts.push(<Box key={`${k}-ft`} p={[cx, y0 + hh + 0.06, zf + 0.22]} s={[wSpan + 0.2, 0.12, 0.32]} color={c.feature_frame} />);
        parts.push(<Box key={`${k}-fb`} p={[cx, y0 - 0.06, zf + 0.22]} s={[wSpan + 0.2, 0.12, 0.32]} color={c.feature_frame} />);
        parts.push(<Box key={`${k}-fl`} p={[x0 - 0.1, y0 + hh / 2, zf + 0.22]} s={[0.12, hh, 0.32]} color={c.feature_frame} />);
        parts.push(<Box key={`${k}-fr`} p={[x1 + 0.1, y0 + hh / 2, zf + 0.22]} s={[0.12, hh, 0.32]} color={c.feature_frame} />);
      }
    } else if (e.t === "balcony") {
      for (let f = e.from; f <= e.to; f++) {
        const y = floorBase(f);
        const z = e.recessed ? zf - e.depth / 2 : zf + e.depth / 2;
        parts.push(<Box key={`${k}-s${f}`} p={[cx, y + 0.06, z]} s={[wSpan, 0.12, e.depth]} color={c.slab_band} />);
        const rz = e.recessed ? zf - 0.06 : zf + e.depth;
        if (e.railing === "glass")
          parts.push(
            <mesh key={`${k}-g${f}`} position={[cx, y + 0.6, rz]}>
              <boxGeometry args={[wSpan, 1.05, 0.03]} />
              <meshPhysicalMaterial color="#cfe3ea" transparent opacity={0.3} roughness={0.08} metalness={0.1} />
            </mesh>,
          );
        else if (e.railing === "solid")
          parts.push(<Box key={`${k}-r${f}`} p={[cx, y + 0.5, rz]} s={[wSpan, 1, 0.12]} color={c.parapet} />);
        else {
          const n = Math.max(4, Math.floor(wSpan / 0.14));
          for (let j = 0; j <= n; j++) parts.push(<Box key={`${k}-r${f}-${j}`} p={[x0 + (wSpan * j) / n, y + 0.55, rz]} s={[0.025, 1.1, 0.025]} color="#2f3238" />);
        }
        parts.push(<Box key={`${k}-h${f}`} p={[cx, y + 1.12, rz]} s={[wSpan, 0.06, 0.08]} color="#3b3f45" />);
      }
    } else if (e.t === "pergola") {
      const n = Math.max(3, Math.floor(wSpan / Math.max(0.1, e.spacing)));
      for (let j = 0; j <= n; j++)
        parts.push(<Box key={`${k}-p${j}`} p={[x0 + (wSpan * j) / n, roof + PAR + 0.5, zf + e.depth / 2]} s={[0.06, 0.12, e.depth]} color={colourOf(e, "feature")} />);
      parts.push(<Box key={`${k}-pb`} p={[cx, roof + PAR + 0.5, zf + e.depth]} s={[wSpan, 0.14, 0.1]} color={colourOf(e, "feature")} />);
    } else if (e.t === "planter") {
      const n = Math.max(2, Math.floor(wSpan / 0.9));
      for (let j = 0; j < n; j++) {
        const x = x0 + (wSpan * (j + 0.5)) / n, y = floorTop(e.to);
        parts.push(<Box key={`${k}-pl${j}`} p={[x, y + 0.2, zf + 0.25]} s={[0.55, 0.4, 0.4]} color="#8d8577" />);
        parts.push(<mesh key={`${k}-pg${j}`} position={[x, y + 0.62, zf + 0.25]}><sphereGeometry args={[0.32, 10, 8]} /><meshStandardMaterial color="#5f7b4a" roughness={1} /></mesh>);
      }
    } else if (e.t === "uplight") {
      parts.push(<pointLight key={k} position={[cx, y0 + 0.4, zf + 0.7]} intensity={5} distance={7} color={e.kelvin < 3200 ? "#ffd7a3" : "#ffffff"} />);
    }
  });

  return (
    <group position={[frame.cx, 0, frame.cz]} rotation={[0, frame.turn, 0]}>
      {parts}
      {!architectMode&&<>
      {tops.map((y,i)=><group key={"fascia"+i} position={[0,y,zf]}>
        <Box p={[0,-.04,.27]} s={[W+.14,.12,.61]} color={c.coping}/>
        <Box p={[0,-.11,.28]} s={[W,.03,.52]} color="#976644" mat="teak"/>
        <mesh position={[0,-.13,.425]}><boxGeometry args={[W*.94,.021,.04]}/><meshStandardMaterial emissive="#f7b066" emissiveIntensity={1.3}/></mesh>
      </group>)}
      {[-1,1].map(side=><group key={side} position={[side*(W/2+1.45),0,zf-1]}>
        <mesh castShadow position={[0,1.36,0]}><cylinderGeometry args={[.065,.145,2.72,12]}/><meshStandardMaterial color="#5e4734"/></mesh>
        {Array.from({length:12},(_,i)=><group key={i} position={[Math.sin(i*2.4)*.85,1.92+.13*i,Math.cos(i*2.4)*.85]} rotation={[0,i*2.4,.6]}>
          <Foliage seed={i} height={1.36} width={1.95}/>
        </group>)}
      </group>)}
      <Street W={W} z={zf} c={c} lanes={lanes} />
      {/* road and footpath in front of the plot */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, zf + 1.2]} receiveShadow><planeGeometry args={[W + 30, 2]} /><meshStandardMaterial color="#9b968e" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.028, zf + 6.2]} receiveShadow><planeGeometry args={[W + 30, 8]} /><meshStandardMaterial color="#3b3c40" roughness={1} /></mesh>
      {[-6, -3, 0, 3, 6].map((x) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x * 2, -0.026, zf + 6.2]}><planeGeometry args={[2, 0.15]} /><meshBasicMaterial color="#e9e5d8" /></mesh>)}
      </>}
    </group>
  );
}

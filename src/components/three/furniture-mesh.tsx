"use client";
// One parametric furniture piece in three.js, built from the same components as the BOM and shop drawing.
// Local frame (mm): x = width, y = up, z = depth with the front at +z.
import * as React from "react";
import * as THREE from "three";
import { Foliage } from "./scene-details";
import { RoundedBox, Html } from "@react-three/drei";
import { buildComponents, type Component, type FurnitureKind } from "@/lib/furniture";
import { MATERIAL_BY_ID, rugById } from "@/lib/library";
import { materialCanvas, rugCanvas } from "@/lib/textures";

const S = 0.001;
const FINISH_TINT: Record<string, string> = { "antique-gold": "#B08D47", "black-lacquer": "#1E1E20", "stained-walnut": "#5A3A26", "white-wash": "#E8E2D6" };
const FALLBACK: Record<string, string> = { foam: "#F2D16B", dacron: "#F4F1E8", "spring-steel": "#8C9096", "elastic-webbing": "#2C2C2C", pvc: "#DAD6CE", felt: "#5A5A5A", laminate: "#D9D4CB", generic: "#C8C2B8", "met-zinc-plated": "#B9BCC0" };

const texCache = new Map<string, THREE.Texture>();
function texFor(id: string): THREE.Texture | null {
  if (texCache.has(id)) return texCache.get(id)!;
  const m = MATERIAL_BY_ID.get(id);
  if (!m || !["fabric", "wood", "stone", "india"].includes(m.category)) return null;
  const c = materialCanvas(m, 256);
  if (!c) return null;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2, 2);
  texCache.set(id, t);
  return t;
}

export function colorOf(c: Pick<Component, "material" | "finish">) {
  if (c.finish && FINISH_TINT[c.finish]) return FINISH_TINT[c.finish];
  return MATERIAL_BY_ID.get(c.material)?.hex ?? FALLBACK[c.material] ?? "#BFB8AC";
}

type Opts = {
  explode?: number;         // 0..1
  xray?: boolean;
  clip?: THREE.Plane[];
  highlight?: number | null; // BOM number
  pulse?: boolean;
  onPick?: (no: number) => void;
  balloons?: boolean;
  castShadow?: boolean;
};

function legCurve(kind: "cabriole" | "sabre", h: number) {
  const pts = kind === "cabriole"
    ? [new THREE.Vector3(0, h / 2, 0), new THREE.Vector3(0.18 * h * 0.1, h * 0.25, 0.08 * h), new THREE.Vector3(-0.02 * h, -h * 0.2, -0.04 * h), new THREE.Vector3(0.03 * h, -h / 2, 0.06 * h)]
    : [new THREE.Vector3(0, h / 2, 0), new THREE.Vector3(0, 0, 0.05 * h), new THREE.Vector3(0, -h / 2, 0.16 * h)];
  return new THREE.CatmullRomCurve3(pts);
}

function Shape({ c, at, opts, mat }: { c: Component; at: [number, number, number]; opts: Opts; mat: THREE.Material }) {
  const [w, h, d] = c.size.map((v) => Math.max(v, 1) * S) as [number, number, number];
  const e = opts.explode ?? 0;
  const pos: [number, number, number] = [at[0] * S + c.explode[0] * e * 0.35, at[1] * S + c.explode[1] * e * 0.35, at[2] * S + c.explode[2] * e * 0.35];
  const common = { position: pos, rotation: (c.rot ?? [0, 0, 0]) as [number, number, number], castShadow: opts.castShadow, receiveShadow: true,
    onClick: opts.onPick ? (ev: { stopPropagation: () => void }) => { ev.stopPropagation(); opts.onPick!(c.no); } : undefined };
  switch (c.shape) {
    case "rbox": return <RoundedBox args={[w, h, d]} radius={Math.min(0.04, Math.min(w, h, d) / 3)} smoothness={3} material={mat} {...common} />;
    case "cyl": return <mesh {...common} material={mat}><cylinderGeometry args={[w / 2, w / 2, h, 20]} /></mesh>;
    case "taper": return <mesh {...common} material={mat}><cylinderGeometry args={[w / 2, w / 3.4, h, 16]} /></mesh>;
    case "turned": {
      const pts = [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((t, i) => new THREE.Vector2((w / 2) * (0.55 + 0.4 * Math.abs(Math.sin(t * Math.PI * 2.2)) + (i === 0 ? 0.1 : 0)), (t - 0.5) * h));
      return <mesh {...common} material={mat}><latheGeometry args={[pts, 18]} /></mesh>;
    }
    case "cabriole": case "sabre": return <mesh {...common} material={mat}><tubeGeometry args={[legCurve(c.shape, h), 16, w / 2.2, 10, false]} /></mesh>;
    case "dome": {
      // a run of nailheads along x
      const n = Math.max(1, Math.min(160, Math.round((c.qty ?? 1) / Math.max(1, c.at.length))));
      return (
        <group {...common}>
          {Array.from({ length: n }, (_, i) => (
            <mesh key={i} position={[n === 1 ? 0 : -w / 2 + (w * i) / (n - 1), 0, 0]} material={mat}><sphereGeometry args={[h / 2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
          ))}
        </group>
      );
    }
    case "torus": {
      const r = 0.004;
      return (
        <group {...common}>
          {[[0, 0, d / 2, w, 0], [0, 0, -d / 2, w, 0], [w / 2, 0, 0, d, Math.PI / 2], [-w / 2, 0, 0, d, Math.PI / 2]].map(([x, y, z, len, ry], i) => (
            <mesh key={i} position={[x, y, z]} rotation={[0, ry, Math.PI / 2]} material={mat}><cylinderGeometry args={[r, r, len, 6]} /></mesh>
          ))}
        </group>
      );
    }
    default: return <mesh {...common} material={mat}><boxGeometry args={[w, h, d]} /></mesh>;
  }
}

/** Simple fixtures that have no build-up but should still read correctly in 3D. */
function Fixture({ kind, w, d, h, color, rug }: { kind: FurnitureKind; w: number; d: number; h: number; color: string; rug?: string }) {
  const m = (c: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...extra });
  const W = w * S, D = d * S, H = h * S;
  switch (kind) {
    case "rug": {
      const cv = rugCanvas(rugById(rug), 256);
      const t = cv ? new THREE.CanvasTexture(cv) : null; if (t) t.colorSpace = THREE.SRGBColorSpace;
      return <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, w > d ? Math.PI / 2 : 0]} receiveShadow><planeGeometry args={w > d ? [D, W] : [W, D]} /><meshStandardMaterial map={t ?? undefined} color={t ? "#ffffff" : color} roughness={0.95} /></mesh>;
    }
    case "plant": return <group>
      <mesh position={[0,.18,0]} castShadow receiveShadow><cylinderGeometry args={[W*.39,W*.31,.36,30]}/><meshStandardMaterial color="#a96143" roughness={.8}/></mesh>
      <mesh position={[0,.362,0]}><cylinderGeometry args={[W*.34,W*.34,.01,24]}/><meshStandardMaterial color="#3f3025"/></mesh>
      <group position={[0,.35,0]}><Foliage width={W*1.25} height={Math.max(.3,H-.35)}/></group>
    </group>;
    case "car": return (
      <group>
        <RoundedBox args={[W, 0.75, D]} radius={0.12} position={[0, 0.55, 0]} castShadow material={m(color, { metalness: 0.6, roughness: 0.3 })} />
        <RoundedBox args={[W * 0.86, 0.55, D * 0.5]} radius={0.12} position={[0, 1.12, -D * 0.05]} castShadow material={m("#2A3038", { metalness: 0.3, roughness: 0.1 })} />
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => <mesh key={i} position={[(sx * W) / 2.05, 0.32, (sz * D) / 3.2]} rotation={[0, 0, Math.PI / 2]} material={m("#151515")}><cylinderGeometry args={[0.32, 0.32, 0.22, 18]} /></mesh>)}
      </group>
    );
    case "toilet-wc": return <group><RoundedBox args={[W * 0.9, 0.4, D * 0.6]} radius={0.06} position={[0, 0.2, D * 0.15]} castShadow material={m("#F4F4F2", { roughness: 0.2 })} /><RoundedBox args={[W, 0.75, D * 0.25]} radius={0.04} position={[0, 0.42, -D * 0.36]} castShadow material={m("#F4F4F2", { roughness: 0.2 })} /></group>;
    case "basin": return <group><mesh position={[0, 0.42, 0]} material={m("#EDEDEB")}><cylinderGeometry args={[0.08, 0.1, 0.84, 16]} /></mesh><RoundedBox args={[W, 0.16, D]} radius={0.06} position={[0, 0.84, 0]} castShadow material={m("#F4F4F2", { roughness: 0.15 })} /></group>;
    case "shower": return <group><mesh position={[0, 0.03, 0]} material={m("#E8EEF0")}><boxGeometry args={[W, 0.06, D]} /></mesh><mesh position={[0, H / 2, D / 2]} material={m("#BFD3DB", { transparent: true, opacity: 0.28, roughness: 0.05 })}><boxGeometry args={[W, H, 0.01]} /></mesh><mesh position={[W / 4, H - 0.1, -D / 4]} material={m("#C9CCD0", { metalness: 0.9, roughness: 0.2 })}><cylinderGeometry args={[0.1, 0.1, 0.02, 20]} /></mesh></group>;
    case "curtain": {
      const span=Math.max(W,D),n=Math.max(3,Math.ceil(span/.34));
      return <group rotation={[0,D>W?Math.PI/2:0,0]}>
        <mesh position={[0,H-.014,0]}><boxGeometry args={[span,.026,.045]}/><meshStandardMaterial color="#766151" metalness={.6}/></mesh>
        {[-1,1].flatMap(side=>Array.from({length:n},(_,i)=>
          <mesh key={side+"-"+i} position={[side*span*(.49-(i+.5)*.205/n),H/2,.025*(i%2)]} scale={[span*.15/n,1,.05]} castShadow receiveShadow>
            <cylinderGeometry args={[.84,1,H-.04,10]}/><meshStandardMaterial color={color} roughness={1}/>
          </mesh>))}
      </group>;
    }
    case "chimney": return <group>
      <mesh position={[0,H*.58,-D*.21]} castShadow><boxGeometry args={[W*.43,H*.84,D*.54]}/><meshStandardMaterial color="#474746" metalness={.52} roughness={.28}/></mesh>
      <mesh position={[0,H*.14,0]} castShadow><boxGeometry args={[W,H*.21,D]}/><meshStandardMaterial color={color} roughness={.19} metalness={.36}/></mesh>
      <mesh position={[0,.015,D*.33]}><boxGeometry args={[W*.7,.011,.05]}/><meshStandardMaterial color="#e6d1ae" emissive="#ffcc88" emissiveIntensity={1.5}/></mesh>
    </group>;
    case "washing-machine": case "fridge": case "oven": case "microwave": case "dishwasher": return <group>
      <RoundedBox position={[0,H/2,0]} args={[W,H,D-.02]} radius={.018} smoothness={2} castShadow material={m(color,{metalness:.28,roughness:.32})}/>
      <mesh position={[0,H*.845,D*.5]}><boxGeometry args={[W*.94,H*.105,.026]}/><meshStandardMaterial color="#323639" roughness={.22}/></mesh>
      {kind==="washing-machine"?<group position={[0,H*.46,D/2]} rotation={[Math.PI/2,0,0]}>
        <mesh><cylinderGeometry args={[W*.37,W*.38,.065,36]}/><meshStandardMaterial metalness={.7} roughness={.2}/></mesh>
        <mesh position={[0,.035,0]}><cylinderGeometry args={[W*.3,W*.3,.012,36]}/><meshStandardMaterial color="#1a2630" metalness={.32} roughness={.12}/></mesh>
      </group>:kind==="fridge"?<>
        <mesh position={[0,H*.67,D*.5]}><boxGeometry args={[W,.015,.02]}/><meshStandardMaterial color="#343330"/></mesh>
        <mesh position={[-W*.39,H*.54,D*.53]}><boxGeometry args={[.024,H*.21,.045]}/><meshStandardMaterial metalness={.82}/></mesh>
      </>:<>
        <mesh position={[0,H*.39,D*.5]}><boxGeometry args={[W*.86,H*.61,.018]}/><meshStandardMaterial color="#232426" roughness={.18}/></mesh>
        <mesh position={[0,H*.65,D*.55]}><boxGeometry args={[W*.8,.022,.035]}/><meshStandardMaterial metalness={.65}/></mesh>
      </>}
    </group>;
    case "hob": case "sink": case "vanity": case "kitchen-island": case "tall-unit": case "sideboard": {
      const n=Math.max(2,Math.round(W/.52));
      return <group>
        <mesh position={[0,H/2,0]} castShadow receiveShadow><boxGeometry args={[W-.035,H-.08,D-.045]}/><meshStandardMaterial color="#594b43"/></mesh>
        {Array.from({length:n},(_,i)=><group key={i} position={[W*((i+.5)/n-.5),H/2,D/2-.017]}>
          <mesh castShadow><boxGeometry args={[W/n-.007,H-.09,.027]}/><meshStandardMaterial color={kind==="hob"||kind==="sink"?"#92735c":color} roughness={.49}/></mesh>
          <mesh position={[0,H*.3,.021]}><boxGeometry args={[Math.min(.14,W/n*.56),.014,.028]}/><meshStandardMaterial color="#ac8a67" metalness={.76}/></mesh>
        </group>)}
        <mesh position={[0,H-.02,0]} receiveShadow><boxGeometry args={[W,.045,D]}/><meshStandardMaterial color={kind==="hob"?"#25272a":"#ded7c9"} roughness={.25}/></mesh>
        {kind==="hob" && [-1,1].flatMap(i=>[-1,1].map(j=><mesh key={i+"-"+j} position={[i*W*.245,H+.015,j*D*.235]} rotation={[-Math.PI/2,0,0]}><torusGeometry args={[D*.13,.012,8,24]}/><meshStandardMaterial color="#5b5a57" metalness={.65}/></mesh>))}
        {(kind==="sink"||kind==="vanity") && <>
          <RoundedBox args={[W*.78,.04,D*.65]} position={[0,H+.01,D*.05]} radius={.018} material={m("#7e8a90",{metalness:.58,roughness:.21})}/>
          <mesh position={[0,H+.10,-D*.39]}><cylinderGeometry args={[.02,.02,.20,12]}/><meshStandardMaterial metalness={.86}/></mesh>
          <mesh position={[0,H+.20,-D*.21]}><boxGeometry args={[.032,.028,D*.36]}/><meshStandardMaterial metalness={.86}/></mesh>
        </>}
      </group>;
    }
    case "bunk-bed": return <group>
      {[-1,1].flatMap(i=>[-1,1].map(j=><mesh position={[i*(W/2-.045),H*.5,j*(D/2-.045)]} key={i+"-"+j} castShadow><boxGeometry args={[.075,H,.075]}/><meshStandardMaterial color="#926644"/></mesh>))}
      {[.16,.74].map(t=><group key={t} position={[0,H*t,0]}>
        <mesh castShadow><boxGeometry args={[W,.1,D]}/><meshStandardMaterial color="#986d4d"/></mesh>
        <RoundedBox position={[0,.135,0]} args={[W-.06,.17,D-.075]} radius={.045} smoothness={2} castShadow material={m(t<.5?"#b2c2c2":"#dbbd91")}/>
        <RoundedBox position={[0,.27,-D*.36]} args={[W*.7,.12,D*.18]} radius={.04} smoothness={2} material={m("#fff6df")}/>
      </group>)}
      {[-1,1].map(i=><mesh key={i} position={[i*(W/2-.04),H-.04,0]}><boxGeometry args={[.06,.09,D]}/><meshStandardMaterial color="#986d4d"/></mesh>)}
    </group>;
    case "altar": return <group>
      <mesh position={[0,H*.5,-D*.44]} castShadow><boxGeometry args={[W,H,.05]}/><meshStandardMaterial color="#9b6840"/></mesh>
      {[.16,.91].map(v=><mesh key={v} position={[0,H*v,0]} castShadow><boxGeometry args={[W,.085,D]}/><meshStandardMaterial color="#d6bd95"/></mesh>)}
      {[-1,1].map(i=><mesh key={i} position={[i*W*.445,H*.52,D*.35]}><cylinderGeometry args={[.028,.041,H*.85,12]}/><meshStandardMaterial color="#c9a15f" metalness={.55}/></mesh>)}
      <mesh position={[0,H*.87,0]}><boxGeometry args={[W*.7,.02,.044]}/><meshStandardMaterial emissive="#f6ba63" emissiveIntensity={1.6}/></mesh>
    </group>;
    case "office-chair": case "outdoor-chair":
    case "dining-chair": return <group><mesh position={[0, 0.45, 0]} castShadow material={m(color)}><boxGeometry args={[W, 0.05, D]} /></mesh><mesh position={[0, 0.7, -D / 2 + 0.03]} castShadow material={m(color)}><boxGeometry args={[W, 0.5, 0.04]} /></mesh>{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => <mesh key={i} position={[(sx * W) / 2.3, 0.22, (sz * D) / 2.3]} material={m(color)}><boxGeometry args={[0.035, 0.44, 0.035]} /></mesh>)}</group>;
    default: return <RoundedBox args={[W, H, D]} radius={0.03} position={[0, H / 2, 0]} castShadow material={m(color)} />;
  }
}

const DETAILED = new Set<FurnitureKind>(["armchair", "ottoman", "bed", "single-bed", "bedside-table", "sofa", "lounge-chair", "dining-table", "coffee-table", "desk", "wardrobe", "tv-unit", "bookshelf", "kitchen-counter"]);

/** width/depth are the piece's own (unrotated) footprint in mm. */
export function FurnitureMesh({ kind, params, width, depth, height, color, rug, opts = {} }: {
  kind: FurnitureKind; params: Record<string, number | string>; width: number; depth: number; height: number; color: string; rug?: string; opts?: Opts;
}) {
  const comps = React.useMemo(() => (DETAILED.has(kind) ? buildComponents(kind, params, width, depth) : []), [kind, params, width, depth]);
  const mats = React.useMemo(() => {
    const out = new Map<number, THREE.Material>();
    for (const c of comps) {
      const hl = opts.highlight === c.no;
      const metal = c.material.startsWith("met-");
      const tex = c.finish && FINISH_TINT[c.finish] ? null : texFor(c.material);
      out.set(c.no, new THREE.MeshStandardMaterial({
        color: hl ? "#ff4fa3" : tex ? "#ffffff" : colorOf(c), map: hl ? null : tex, roughness: metal ? 0.25 : c.group === "upholstery" || c.group === "cushion" ? 0.9 : 0.55, metalness: metal ? 0.85 : 0,
        transparent: !!opts.xray || !!opts.pulse, opacity: opts.xray ? (hl ? 0.9 : 0.15) : 1, depthWrite: !opts.xray,
        emissive: opts.pulse ? new THREE.Color("#ff2d95") : hl ? new THREE.Color("#ff2d95") : new THREE.Color(0), emissiveIntensity: opts.pulse ? 0.45 : hl ? 0.35 : 0,
        clippingPlanes: opts.clip ?? null, clipShadows: true, side: opts.clip?.length ? THREE.DoubleSide : THREE.FrontSide,
      }));
    }
    return out;
  }, [comps, opts.highlight, opts.xray, opts.clip, opts.pulse]);
  if (!comps.length) return <Fixture kind={kind} w={width} d={depth} h={height} color={color} rug={rug} />;
  return (
    <group>
      {comps.map((c) => c.at.map((at, i) => <Shape key={`${c.id}-${i}`} c={c} at={at} opts={opts} mat={mats.get(c.no)!} />))}
      {opts.balloons && comps.filter((c) => c.at.length).map((c) => {
        const at = c.at[0], e = opts.explode ?? 0;
        return (
          <Html key={`b-${c.no}`} position={[at[0] * S + c.explode[0] * e * 0.35, at[1] * S + c.explode[1] * e * 0.35 + 0.04, at[2] * S + c.explode[2] * e * 0.35]} center zIndexRange={[20, 0]}>
            <button onClick={() => opts.onPick?.(c.no)} className={`grid size-5 place-items-center rounded-full border text-[10px] font-bold shadow ${opts.highlight === c.no ? "border-pink-300 bg-pink-500 text-white" : "border-white/60 bg-black/70 text-white"}`}>{c.no}</button>
          </Html>
        );
      })}
    </group>
  );
}

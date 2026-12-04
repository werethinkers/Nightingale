"use client";
// One parametric furniture piece in three.js, built from the same components as the BOM and shop drawing.
// Local frame (mm): x = width, y = up, z = depth with the front at +z.
import * as React from "react";
import * as THREE from "three";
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
  const c = materialCanvas(m, 128);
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
    case "plant": return <group><mesh position={[0, 0.2, 0]} castShadow material={m("#8A5A3C")}><cylinderGeometry args={[W * 0.35, W * 0.28, 0.4, 16]} /></mesh><mesh position={[0, 0.4 + (H - 0.4) / 2, 0]} castShadow material={m("#4F7A3A")}><sphereGeometry args={[Math.max(W, D) * 0.6, 12, 10]} /></mesh></group>;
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

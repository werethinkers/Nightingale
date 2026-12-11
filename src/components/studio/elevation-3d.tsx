"use client";
// Front elevation in 3D: the whole building seen from the road, with the slab bands, parapet,
// plinth and one of four facade treatments drawn on the front face.
import * as React from "react";
import * as THREE from "three";
import type { Side } from "@/lib/plan";
import { facadeDefaults, type FacadeStyle, type FacadeSurface } from "../../lib/facade";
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
    const base = MATERIAL_BY_ID.get(materialId);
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
  const map = React.useMemo(() => surfaceTex(mat, color, s[0], s[1]), [mat, color, s[0], s[1]]);
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial map={map ?? undefined} color={map ? "#ffffff" : color} roughness={rough} metalness={metal} />
    </mesh>
  );
}

/** A boundary wall along the road with a gate in the middle: what the house is actually seen behind. */
function Compound({ W, z, color, gateColor }: { W: number; z: number; color: string; gateColor: string }) {
  const H = 1.25, span = W + 1.6, gate = Math.min(3.2, span * 0.34), side = (span - gate) / 2;
  const post = (x: number) => <mesh key={`p${x}`} position={[x, H / 2 + 0.12, z]} castShadow receiveShadow><boxGeometry args={[0.3, H + 0.24, 0.3]} /><meshStandardMaterial color={color} roughness={0.9} /></mesh>;
  const bars = Math.max(6, Math.floor(gate / 0.16));
  return (
    <group>
      <mesh position={[-span / 2 + side / 2, H / 2, z]} castShadow receiveShadow><boxGeometry args={[side, H, 0.18]} /><meshStandardMaterial color={color} roughness={0.95} /></mesh>
      <mesh position={[span / 2 - side / 2, H / 2, z]} castShadow receiveShadow><boxGeometry args={[side, H, 0.18]} /><meshStandardMaterial color={color} roughness={0.95} /></mesh>
      {[-span / 2, -gate / 2, gate / 2, span / 2].map(post)}
      {Array.from({ length: bars + 1 }, (_, i) => (
        <mesh key={`g${i}`} position={[-gate / 2 + (gate * i) / bars, H / 2 - 0.05, z]} castShadow>
          <boxGeometry args={[0.03, H - 0.1, 0.03]} /><meshStandardMaterial color={gateColor} roughness={0.4} metalness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, H - 0.12, z]} castShadow><boxGeometry args={[gate, 0.06, 0.05]} /><meshStandardMaterial color={gateColor} roughness={0.4} metalness={0.7} /></mesh>
    </group>
  );
}

/**
 * Slab bands, parapet, plinth and the facade treatment, in the road-facing frame.
 * levels: base and wall height of every storey in mm, ground first. slab: slab thickness in mm.
 */
export function FacadeDressing({ frame, levels, slab, style, colors, materials }: { frame: ElevationFrame; levels: { base: number; height: number }[]; slab: number; style: FacadeStyle; colors?: Record<FacadeSurface, string>; materials?: Partial<Record<FacadeSurface, string>> }) {
  const c = colors ?? facadeDefaults(style);
  const m = materials ?? {};
  const { width: W, depth: D } = frame;
  const zf = D / 2;
  const roof = levels.length ? (levels[levels.length - 1].base + levels[levels.length - 1].height + slab) * S : 3;
  const upper = levels.length > 1 ? (levels[1].base) * S : 0;
  const tex = style === "Traditional with jaali" ? jaaliTex() : null;
  const tops = levels.map((l) => (l.base + l.height + slab / 2) * S);
  const PAR = 1.0;
  const parts: React.ReactNode[] = [];

  // plinth and parapet, every style
  parts.push(<Box key="plinth" p={[0, 0.225, zf + 0.03]} s={[W + 0.06, 0.45, 0.08]} color={c.plinth} mat={m.plinth} />);
  parts.push(<Box key="par-f" p={[0, roof + PAR / 2, zf - 0.06]} s={[W, PAR, 0.12]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="par-b" p={[0, roof + PAR / 2, -zf + 0.06]} s={[W, PAR, 0.12]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="par-l" p={[-W / 2 + 0.06, roof + PAR / 2, 0]} s={[0.12, PAR, D]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="par-r" p={[W / 2 - 0.06, roof + PAR / 2, 0]} s={[0.12, PAR, D]} color={c.parapet} rough={0.9} />);
  parts.push(<Box key="coping" p={[0, roof + PAR + 0.03, zf - 0.06]} s={[W + 0.1, 0.06, 0.25]} color={c.coping} />);

  // slab edge band and a chajja (sunshade) over every storey
  tops.forEach((y, i) => {
    if (i === tops.length - 1) return;
    parts.push(<Box key={`band-${i}`} p={[0, y, zf + 0.06]} s={[W + 0.1, slab * S + 0.1, 0.14]} color={c.slab_band} />);
    parts.push(<Box key={`chajja-${i}`} p={[0, y + 0.02, zf + 0.35]} s={[W * 0.96, 0.08, 0.6]} color={c.sunshade} />);
  });

  const h = roof + PAR - upper; // the facade above the ground floor
  if (style === "Contemporary with louvers") {
    // a louvered screen over the upper floors only, held in a frame, so it reads as built and not as sticks
    const x0 = W / 2 - W * 0.27, x1 = W / 2 - 0.15, n = Math.max(4, Math.floor((x1 - x0) / 0.16));
    const sy = upper + 0.1, sh = Math.max(1, roof - 0.1 - sy);
    for (let i = 0; i <= n; i++) parts.push(<Box key={`fin-${i}`} p={[x0 + ((x1 - x0) * i) / n, sy + sh / 2, zf + 0.22]} s={[0.05, sh, 0.24]} color={c.feature} rough={0.6} mat={m.feature} />);
    parts.push(<Box key="fin-top" p={[(x0 + x1) / 2, sy + sh + 0.06, zf + 0.22]} s={[x1 - x0 + 0.2, 0.12, 0.32]} color={c.feature_frame} />);
    parts.push(<Box key="fin-bot" p={[(x0 + x1) / 2, sy - 0.06, zf + 0.22]} s={[x1 - x0 + 0.2, 0.12, 0.32]} color={c.feature_frame} />);
    parts.push(<Box key="fin-l" p={[x0 - 0.1, sy + sh / 2, zf + 0.22]} s={[0.12, sh, 0.32]} color={c.feature_frame} />);
    parts.push(<Box key="fin-r" p={[x1 + 0.1, sy + sh / 2, zf + 0.22]} s={[0.12, sh, 0.32]} color={c.feature_frame} />);
    parts.push(<Box key="clad" p={[-W / 2 + W * 0.12, upper + h / 2, zf + 0.04]} s={[W * 0.2, h, 0.06]} color={c.cladding} rough={0.95} mat={m.cladding} />);
  } else if (style === "Modern box") {
    const bw = W * 0.6, cx = W / 2 - bw / 2 - 0.1, d = 0.5, t = 0.3;
    parts.push(<Box key="bx-t" p={[cx, roof + PAR - t / 2, zf + d / 2]} s={[bw, t, d]} color={c.feature} />);
    parts.push(<Box key="bx-b" p={[cx, upper + t / 2, zf + d / 2]} s={[bw, t, d]} color={c.feature} />);
    parts.push(<Box key="bx-l" p={[cx - bw / 2 + t / 2, upper + h / 2, zf + d / 2]} s={[t, h, d]} color={c.feature} />);
    parts.push(<Box key="bx-r" p={[cx + bw / 2 - t / 2, upper + h / 2, zf + d / 2]} s={[t, h, d]} color={c.feature} />);
    parts.push(<Box key="bx-wood" p={[-W / 2 + W * 0.17 / 2 + 0.05, upper + h / 2, zf + 0.05]} s={[W * 0.17, h, 0.08]} color={c.cladding} rough={0.55} mat={m.cladding} />);
    parts.push(<mesh key="bx-glass" position={[cx, upper + h / 2, zf + 0.02]}><boxGeometry args={[bw - 2 * t, h - 2 * t, 0.02]} /><meshPhysicalMaterial color={c.glazing} transparent opacity={0.35} roughness={0.05} metalness={0.2} /></mesh>);
  } else if (style === "Traditional with jaali") {
    const pw = W * 0.3, cx = -W / 2 + pw / 2 + 0.2;
    parts.push(
      <mesh key="jaali" position={[cx, upper + h / 2, zf + 0.3]} castShadow>
        <boxGeometry args={[pw, h, 0.04]} />
        <meshStandardMaterial color={c.feature} alphaMap={tex ?? undefined} alphaTest={0.5} transparent={!!tex} roughness={0.8}
          onUpdate={(m) => { if (m.alphaMap) { m.alphaMap.repeat.set(pw / 0.3, h / 0.3); m.alphaMap.needsUpdate = true; } }} />
      </mesh>,
    );
    parts.push(<Box key="jaali-frame-t" p={[cx, roof + PAR - 0.08, zf + 0.3]} s={[pw + 0.16, 0.16, 0.12]} color={c.feature_frame} />);
    parts.push(<Box key="jaali-frame-l" p={[cx - pw / 2 - 0.04, upper + h / 2, zf + 0.3]} s={[0.08, h, 0.12]} color={c.feature_frame} />);
    parts.push(<Box key="jaali-frame-r" p={[cx + pw / 2 + 0.04, upper + h / 2, zf + 0.3]} s={[0.08, h, 0.12]} color={c.feature_frame} />);
    parts.push(<Box key="stone" p={[W / 2 - W * 0.1, roof / 2, zf + 0.04]} s={[W * 0.16, roof, 0.06]} color={c.cladding} rough={0.95} mat={m.cladding} />);
  } else {
    // modern classic: pilasters, cornices and a balustrade on the parapet
    for (const x of [-W / 2 + 0.18, W / 2 - 0.18]) {
      parts.push(<Box key={`pil-${x}`} p={[x, (roof + PAR) / 2, zf + 0.1]} s={[0.36, roof + PAR, 0.2]} color={c.feature} />);
      parts.push(<Box key={`cap-${x}`} p={[x, roof + PAR + 0.08, zf + 0.12]} s={[0.46, 0.16, 0.28]} color={c.feature_frame} />);
    }
    tops.forEach((y, i) => parts.push(<Box key={`cor-${i}`} p={[0, y + 0.12, zf + 0.12]} s={[W - 0.7, 0.1, 0.22]} color={c.feature_frame} />));
    const n = Math.floor((W - 1) / 0.28);
    for (let i = 0; i <= n; i++) parts.push(
      <mesh key={`bal-${i}`} position={[-W / 2 + 0.5 + ((W - 1) * i) / n, roof + 0.45, zf + 0.02]} castShadow>
        <cylinderGeometry args={[0.04, 0.06, 0.7, 10]} /><meshStandardMaterial color={c.feature} roughness={0.7} />
      </mesh>,
    );
  }

  return (
    <group position={[frame.cx, 0, frame.cz]} rotation={[0, frame.turn, 0]}>
      {parts}
      <Compound W={W} z={zf + 0.9} color={c.main_wall} gateColor={c.feature_frame} />
      {/* road and footpath in front of the plot */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, zf + 1.2]} receiveShadow><planeGeometry args={[W + 30, 2]} /><meshStandardMaterial color="#9b968e" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.028, zf + 6.2]} receiveShadow><planeGeometry args={[W + 30, 8]} /><meshStandardMaterial color="#3b3c40" roughness={1} /></mesh>
      {[-6, -3, 0, 3, 6].map((x) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x * 2, -0.026, zf + 6.2]}><planeGeometry args={[2, 0.15]} /><meshBasicMaterial color="#e9e5d8" /></mesh>)}
    </group>
  );
}

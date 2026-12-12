"use client";
// Front elevation in 3D: the whole building seen from the road, with the slab bands, parapet,
// plinth and one of four facade treatments drawn on the front face.
import * as React from "react";
import * as THREE from "three";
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
export function FacadeDressing({ frame, levels, slab, style, colors, materials, concept }: { frame: ElevationFrame; levels: { base: number; height: number }[]; slab: number; style: FacadeStyle; colors?: Record<FacadeSurface, string>; materials?: Partial<Record<FacadeSurface, string>>; concept?: FacadeConcept }) {
  const c = colors ?? facadeDefaults(style);
  const m = materials ?? {};
  const { width: W, depth: D } = frame;
  const zf = D / 2;
  const roof = levels.length ? (levels[levels.length - 1].base + levels[levels.length - 1].height + slab) * S : 3;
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

  // ---- draw the concept's moves ----------------------------------------------------------------
  // Each element is written in fractions of the frontage and in floor numbers, so the same concept
  // reads correctly on a narrow plot and a wide one. Spans map onto the facade left-to-right as seen
  // from the road; floors map onto the storey bases the plan gives us.
  const conc = tidyConcept(concept ?? conceptFor(style, Math.max(1, levels.length)), Math.max(1, levels.length));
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
      <Compound W={W} z={zf + 0.9} color={c.main_wall} gateColor={c.feature_frame} />
      {/* road and footpath in front of the plot */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, zf + 1.2]} receiveShadow><planeGeometry args={[W + 30, 2]} /><meshStandardMaterial color="#9b968e" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.028, zf + 6.2]} receiveShadow><planeGeometry args={[W + 30, 8]} /><meshStandardMaterial color="#3b3c40" roughness={1} /></mesh>
      {[-6, -3, 0, 3, 6].map((x) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x * 2, -0.026, zf + 6.2]}><planeGeometry args={[2, 0.15]} /><meshBasicMaterial color="#e9e5d8" /></mesh>)}
    </group>
  );
}

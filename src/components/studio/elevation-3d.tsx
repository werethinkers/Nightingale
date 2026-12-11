"use client";
// Front elevation in 3D: the whole building seen from the road, with the slab bands, parapet,
// plinth and one of four facade treatments drawn on the front face.
import * as React from "react";
import * as THREE from "three";
import type { Side } from "@/lib/plan";

const S = 0.001;
export const FACADE_STYLES = ["Contemporary with louvers", "Modern box", "Traditional with jaali", "Modern classic"] as const;
export type FacadeStyle = (typeof FACADE_STYLES)[number];
export const facadeOf = (f?: string): FacadeStyle => (FACADE_STYLES as readonly string[]).includes(f ?? "") ? (f as FacadeStyle) : "Contemporary with louvers";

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

function Box({ p, s, color, rough = 0.8, metal = 0 }: { p: [number, number, number]; s: [number, number, number]; color: string; rough?: number; metal?: number }) {
  return <mesh position={p} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={color} roughness={rough} metalness={metal} /></mesh>;
}

/**
 * Slab bands, parapet, plinth and the facade treatment, in the road-facing frame.
 * levels: base and wall height of every storey in mm, ground first. slab: slab thickness in mm.
 */
export function FacadeDressing({ frame, levels, slab, style }: { frame: ElevationFrame; levels: { base: number; height: number }[]; slab: number; style: FacadeStyle }) {
  const { width: W, depth: D } = frame;
  const zf = D / 2;
  const roof = levels.length ? (levels[levels.length - 1].base + levels[levels.length - 1].height + slab) * S : 3;
  const upper = levels.length > 1 ? (levels[1].base) * S : 0;
  const tex = style === "Traditional with jaali" ? jaaliTex() : null;
  const tops = levels.map((l) => (l.base + l.height + slab / 2) * S);
  const PAR = 1.0;
  const parts: React.ReactNode[] = [];

  // plinth and parapet, every style
  parts.push(<Box key="plinth" p={[0, 0.225, zf + 0.03]} s={[W + 0.06, 0.45, 0.08]} color="#5f5a55" />);
  parts.push(<Box key="par-f" p={[0, roof + PAR / 2, zf - 0.06]} s={[W, PAR, 0.12]} color="#ECE7DE" rough={0.9} />);
  parts.push(<Box key="par-b" p={[0, roof + PAR / 2, -zf + 0.06]} s={[W, PAR, 0.12]} color="#ECE7DE" rough={0.9} />);
  parts.push(<Box key="par-l" p={[-W / 2 + 0.06, roof + PAR / 2, 0]} s={[0.12, PAR, D]} color="#ECE7DE" rough={0.9} />);
  parts.push(<Box key="par-r" p={[W / 2 - 0.06, roof + PAR / 2, 0]} s={[0.12, PAR, D]} color="#ECE7DE" rough={0.9} />);
  parts.push(<Box key="coping" p={[0, roof + PAR + 0.03, zf - 0.06]} s={[W + 0.1, 0.06, 0.25]} color="#3d3a37" />);

  // slab edge band and a chajja (sunshade) over every storey
  tops.forEach((y, i) => {
    if (i === tops.length - 1) return;
    parts.push(<Box key={`band-${i}`} p={[0, y, zf + 0.06]} s={[W + 0.1, slab * S + 0.1, 0.14]} color={style === "Modern classic" ? "#F3EEE4" : "#2f2d2b"} />);
    parts.push(<Box key={`chajja-${i}`} p={[0, y + 0.02, zf + 0.35]} s={[W * 0.96, 0.08, 0.6]} color={style === "Traditional with jaali" ? "#B9875A" : "#DAD4CA"} />);
  });

  const h = roof + PAR - upper; // the facade above the ground floor
  if (style === "Contemporary with louvers") {
    const x0 = W / 2 - W * 0.36, x1 = W / 2 - 0.15, n = Math.max(4, Math.floor((x1 - x0) / 0.16));
    for (let i = 0; i <= n; i++) parts.push(<Box key={`fin-${i}`} p={[x0 + ((x1 - x0) * i) / n, upper + h / 2, zf + 0.22]} s={[0.05, h, 0.24]} color="#9A6A3F" rough={0.6} />);
    parts.push(<Box key="fin-top" p={[(x0 + x1) / 2, roof + PAR - 0.05, zf + 0.22]} s={[x1 - x0 + 0.1, 0.1, 0.3]} color="#2f2d2b" />);
    parts.push(<Box key="clad" p={[-W / 2 + W * 0.12, upper + h / 2, zf + 0.04]} s={[W * 0.2, h, 0.06]} color="#7d7873" rough={0.95} />);
  } else if (style === "Modern box") {
    const bw = W * 0.6, cx = W / 2 - bw / 2 - 0.1, d = 0.5, t = 0.3;
    parts.push(<Box key="bx-t" p={[cx, roof + PAR - t / 2, zf + d / 2]} s={[bw, t, d]} color="#3a3a3d" />);
    parts.push(<Box key="bx-b" p={[cx, upper + t / 2, zf + d / 2]} s={[bw, t, d]} color="#3a3a3d" />);
    parts.push(<Box key="bx-l" p={[cx - bw / 2 + t / 2, upper + h / 2, zf + d / 2]} s={[t, h, d]} color="#3a3a3d" />);
    parts.push(<Box key="bx-r" p={[cx + bw / 2 - t / 2, upper + h / 2, zf + d / 2]} s={[t, h, d]} color="#3a3a3d" />);
    parts.push(<Box key="bx-wood" p={[-W / 2 + W * 0.17 / 2 + 0.05, upper + h / 2, zf + 0.05]} s={[W * 0.17, h, 0.08]} color="#8B5E3C" rough={0.55} />);
    parts.push(<mesh key="bx-glass" position={[cx, upper + h / 2, zf + 0.02]}><boxGeometry args={[bw - 2 * t, h - 2 * t, 0.02]} /><meshPhysicalMaterial color="#9fb8c8" transparent opacity={0.35} roughness={0.05} metalness={0.2} /></mesh>);
  } else if (style === "Traditional with jaali") {
    const pw = W * 0.3, cx = -W / 2 + pw / 2 + 0.2;
    parts.push(
      <mesh key="jaali" position={[cx, upper + h / 2, zf + 0.3]} castShadow>
        <boxGeometry args={[pw, h, 0.04]} />
        <meshStandardMaterial color="#C98F5A" alphaMap={tex ?? undefined} alphaTest={0.5} transparent={!!tex} roughness={0.8}
          onUpdate={(m) => { if (m.alphaMap) { m.alphaMap.repeat.set(pw / 0.3, h / 0.3); m.alphaMap.needsUpdate = true; } }} />
      </mesh>,
    );
    parts.push(<Box key="jaali-frame-t" p={[cx, roof + PAR - 0.08, zf + 0.3]} s={[pw + 0.16, 0.16, 0.12]} color="#8f5f36" />);
    parts.push(<Box key="jaali-frame-l" p={[cx - pw / 2 - 0.04, upper + h / 2, zf + 0.3]} s={[0.08, h, 0.12]} color="#8f5f36" />);
    parts.push(<Box key="jaali-frame-r" p={[cx + pw / 2 + 0.04, upper + h / 2, zf + 0.3]} s={[0.08, h, 0.12]} color="#8f5f36" />);
    parts.push(<Box key="stone" p={[W / 2 - W * 0.1, roof / 2, zf + 0.04]} s={[W * 0.16, roof, 0.06]} color="#C4A27A" rough={0.95} />);
  } else {
    // modern classic: pilasters, cornices and a balustrade on the parapet
    for (const x of [-W / 2 + 0.18, W / 2 - 0.18]) {
      parts.push(<Box key={`pil-${x}`} p={[x, (roof + PAR) / 2, zf + 0.1]} s={[0.36, roof + PAR, 0.2]} color="#F3EEE4" />);
      parts.push(<Box key={`cap-${x}`} p={[x, roof + PAR + 0.08, zf + 0.12]} s={[0.46, 0.16, 0.28]} color="#E3DCCF" />);
    }
    tops.forEach((y, i) => parts.push(<Box key={`cor-${i}`} p={[0, y + 0.12, zf + 0.12]} s={[W - 0.7, 0.1, 0.22]} color="#E3DCCF" />));
    const n = Math.floor((W - 1) / 0.28);
    for (let i = 0; i <= n; i++) parts.push(
      <mesh key={`bal-${i}`} position={[-W / 2 + 0.5 + ((W - 1) * i) / n, roof + 0.45, zf + 0.02]} castShadow>
        <cylinderGeometry args={[0.04, 0.06, 0.7, 10]} /><meshStandardMaterial color="#F3EEE4" roughness={0.7} />
      </mesh>,
    );
  }

  return (
    <group position={[frame.cx, 0, frame.cz]} rotation={[0, frame.turn, 0]}>
      {parts}
      {/* road and footpath in front of the plot */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, zf + 1.2]} receiveShadow><planeGeometry args={[W + 30, 2]} /><meshStandardMaterial color="#9b968e" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.028, zf + 6.2]} receiveShadow><planeGeometry args={[W + 30, 8]} /><meshStandardMaterial color="#3b3c40" roughness={1} /></mesh>
      {[-6, -3, 0, 3, 6].map((x) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x * 2, -0.026, zf + 6.2]}><planeGeometry args={[2, 0.15]} /><meshBasicMaterial color="#e9e5d8" /></mesh>)}
    </group>
  );
}

"use client";
import * as React from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { FURNITURE_CATALOG, isOutdoor, type Plan, type Room } from "@/lib/plan";
import { floorMaterial, wallColor } from "@/lib/materials";

const S = 0.001; // mm -> metres
const WALL_T = 115; // mm, interior face thickness drawn inside each room
const ENCLOSED: Room["kind"][] = ["bedroom", "toilet", "puja", "stair", "utility", "wash", "kitchen", "other"];

const texCache = new Map<string, THREE.Texture>();
function floorTexture(id: string): THREE.Texture | null {
  if (texCache.has(id)) return texCache.get(id)!;
  if (typeof document === "undefined") return null;
  const f = floorMaterial(id);
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = f.hex; g.fillRect(0, 0, 256, 256);
  if (f.pattern === "wood") {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `rgba(0,0,0,${0.04 + (i % 3) * 0.03})`; g.fillRect(0, i * 32, 256, 31);
      g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, i * 32 + 31, 256, 1); g.fillRect(((i * 97) % 256), i * 32, 1, 32);
    }
  } else if (f.pattern === "tile" || f.pattern === "stone") {
    g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254);
    if (f.pattern === "stone") for (let i = 0; i < 6; i++) { g.strokeStyle = "rgba(120,120,120,0.18)"; g.beginPath(); g.moveTo(Math.random() * 256, 0); g.bezierCurveTo(80, 90, 170, 160, Math.random() * 256, 256); g.stroke(); }
  } else if (f.pattern === "grass") {
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${30 + Math.random() * 40},${90 + Math.random() * 60},${30 + Math.random() * 30},0.6)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 4); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(id, t);
  return t;
}

function RoomMesh({ r, wallH, highlighted }: { r: Room; wallH: number; highlighted: boolean }) {
  const tex = React.useMemo(() => {
    const t = floorTexture(r.floor)?.clone();
    if (t) { t.needsUpdate = true; const tile = floorMaterial(r.floor).pattern === "wood" ? 1200 : 600; t.repeat.set(r.w / tile, r.h / tile); }
    return t ?? null;
  }, [r.floor, r.w, r.h]);
  const color = wallColor(r.wallColor).hex;
  const cx = (r.x + r.w / 2) * S, cz = (r.y + r.h / 2) * S;
  const enclosed = ENCLOSED.includes(r.kind);
  const h = (enclosed ? wallH : isOutdoor(r) ? 0 : 900) * S; // open plan rooms get a low reference wall
  const walls: [number, number, number, number][] = h
    ? [
        [cx, (r.y + WALL_T / 2) * S, r.w * S, WALL_T * S],
        [cx, (r.y + r.h - WALL_T / 2) * S, r.w * S, WALL_T * S],
        [(r.x + WALL_T / 2) * S, cz, WALL_T * S, (r.h - 2 * WALL_T) * S],
        [(r.x + r.w - WALL_T / 2) * S, cz, WALL_T * S, (r.h - 2 * WALL_T) * S],
      ]
    : [];
  return (
    <group>
      <mesh position={[cx, 0.001, cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[r.w * S, r.h * S]} />
        <meshStandardMaterial map={tex} color={tex ? "#ffffff" : floorMaterial(r.floor).hex} roughness={0.85} emissive={highlighted ? "#ff3d9a" : "#000000"} emissiveIntensity={highlighted ? 0.25 : 0} />
      </mesh>
      {walls.map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, h / 2, z]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={color} roughness={0.9} emissive={highlighted ? "#ff3d9a" : "#000000"} emissiveIntensity={highlighted ? 0.3 : 0} />
        </mesh>
      ))}
    </group>
  );
}

function CadWalls({ plan, view }: { plan: Plan; view?: { minX: number; maxX: number } | null }) {
  const ref = React.useRef<THREE.InstancedMesh>(null);
  const items = React.useMemo(() => {
    const cad = plan.cad!; const out: number[][] = [];
    for (let i = 0; i < cad.segs.length; i += 5) {
      const L = cad.layers[cad.segs[i + 4]];
      if (!L?.isWall || !L.visible) continue;
      const [x1, y1, x2, y2] = [cad.segs[i], cad.segs[i + 1], cad.segs[i + 2], cad.segs[i + 3]];
      if (view && ((x1 + x2) / 2 < view.minX || (x1 + x2) / 2 > view.maxX)) continue;
      const len = Math.hypot(x2 - x1, y2 - y1); if (len < 20) continue;
      out.push([(x1 + x2) / 2, (y1 + y2) / 2, len, Math.atan2(y2 - y1, x2 - x1)]);
    }
    return out;
  }, [plan.cad, view]);
  React.useLayoutEffect(() => {
    const m = new THREE.Object3D();
    items.forEach(([x, z, len, a], i) => {
      m.position.set(x * S, (plan.wallHeight * S) / 2, z * S); m.rotation.set(0, -a, 0); m.scale.set(len * S, plan.wallHeight * S, 0.06);
      m.updateMatrix(); ref.current!.setMatrixAt(i, m.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [items, plan.wallHeight]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="#e9e4da" roughness={0.9} />
    </instancedMesh>
  );
}

// r3f: mutating the camera from useThree is the intended API.
/* eslint-disable react-hooks/immutability */
function Fit({ bounds }: { bounds: { minX: number; maxX: number; minY: number; maxY: number } }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  React.useEffect(() => {
    const cx = ((bounds.minX + bounds.maxX) / 2) * S, cz = ((bounds.minY + bounds.maxY) / 2) * S;
    const size = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * S;
    camera.position.set(cx + size * 0.55, size * 0.85, cz + size * 0.95);
    camera.near = 0.05; camera.far = size * 20; camera.updateProjectionMatrix();
    if (controls) { controls.target.set(cx, 0, cz); controls.update(); } else camera.lookAt(cx, 0, cz);
  }, [bounds.minX, bounds.maxX, bounds.minY, bounds.maxY, camera, controls]);
  return null;
}

export default function Plan3D({ plan, highlightIds = [], cadView }: { plan: Plan; highlightIds?: string[]; cadView?: { minX: number; maxX: number; minY: number; maxY: number } | null }) {
  const bounds = cadView ?? (plan.rooms.length
    ? { minX: Math.min(...plan.rooms.map((r) => r.x)), maxX: Math.max(...plan.rooms.map((r) => r.x + r.w)), minY: Math.min(...plan.rooms.map((r) => r.y)), maxY: Math.max(...plan.rooms.map((r) => r.y + r.h)) }
    : { minX: 0, maxX: plan.width, minY: 0, maxY: plan.height });
  return (
    <Canvas data-testid="plan-3d" shadows dpr={[1, 2]} camera={{ fov: 40 }} gl={{ preserveDrawingBuffer: true, antialias: true }}>
      <color attach="background" args={["#0d0d12"]} />
      <hemisphereLight args={["#fff8ee", "#2a2a35", 0.9]} />
      <directionalLight position={[20, 30, 12]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={30} shadow-camera-bottom={-30} />
      <ambientLight intensity={0.25} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[((bounds.minX + bounds.maxX) / 2) * S, -0.002, ((bounds.minY + bounds.maxY) / 2) * S]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#14141b" />
      </mesh>
      {plan.rooms.map((r) => <RoomMesh key={r.id} r={r} wallH={plan.wallHeight} highlighted={highlightIds.includes(r.id)} />)}
      {plan.furniture.map((f) => {
        const c = FURNITURE_CATALOG[f.kind];
        const hl = highlightIds.includes(f.id);
        return (
          <mesh key={f.id} position={[(f.x + f.w / 2) * S, (c.height / 2) * S, (f.y + f.h / 2) * S]} castShadow receiveShadow>
            <boxGeometry args={[f.w * S, c.height * S, f.h * S]} />
            <meshStandardMaterial color={c.color} roughness={0.7} emissive={hl ? "#ff3d9a" : "#000"} emissiveIntensity={hl ? 0.35 : 0} />
          </mesh>
        );
      })}
      {plan.cad && <CadWalls plan={plan} view={cadView} />}
      <OrbitControls makeDefault enableDamping maxPolarAngle={Math.PI / 2.05} />
      <Fit bounds={bounds} />
    </Canvas>
  );
}

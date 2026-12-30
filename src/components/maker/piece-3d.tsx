"use client";
import * as React from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Edges, Line, OrbitControls } from "@react-three/drei";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { spreadOf } from "@/lib/maker/sheets";
import { geometryOf, materialOf } from "./geometry";
import { type Design, type Part, type V3 } from "@/lib/maker/model";

export type Look = "turn" | "front" | "side" | "top";
const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Room() {
  const get = useThree((s) => s.get);
  React.useEffect(() => { const { gl, scene } = get(), pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; scene.environmentIntensity = 0.38; return () => { scene.environment = null; env.dispose(); pm.dispose(); }; }, [get]);
  return null;
}

function Shape({ d, p, picked }: { d: Design; p: Part; picked: boolean }) {
  const { color, accent, wood, cloth, print } = d.params, geo = React.useMemo(() => geometryOf(p), [p]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the finish depends only on these settings, not on every size change
  const mat = React.useMemo(() => materialOf(d, p, picked), [color, accent, wood, cloth, print, picked, p.id, p.role, p.mat, p.shape, p.wall, p.look]);
  React.useEffect(() => () => mat.dispose(), [mat]); React.useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={mat} castShadow receiveShadow>{p.shape === "box" && p.look?.look !== "glass" && Math.min(...p.size) > 8 && <Edges threshold={20} color="#3b2f24" transparent opacity={0.28} />}</mesh>;
}

/** Glides to its new place and size, so a spoken change is seen happening. */
function Piece({ d, p, at, explode, picked, onPick }: { d: Design; p: Part; at: V3; explode: number; picked: boolean; onPick: (no: number) => void }) {
  const ref = React.useRef<THREE.Group>(null), size = React.useRef<V3>(p.size), invalidate = useThree((s) => s.invalidate), first = React.useRef(true);
  const to = React.useMemo(() => new THREE.Vector3((at[0] + p.explode[0] * explode * (at[0] < -1 && p.explode[0] ? -1 : 1)) / 1000, (at[1] + p.explode[1] * explode) / 1000, (at[2] + p.explode[2] * explode) / 1000), [at, p.explode, explode]);
  React.useLayoutEffect(() => { const g = ref.current; if (!g) return; const o = size.current; if (first.current || still()) { g.position.copy(to); g.scale.setScalar(1); first.current = false; } else g.scale.set(o[0] / p.size[0], o[1] / p.size[1], o[2] / p.size[2]).multiply(g.scale); size.current = p.size; invalidate(); }, [p.size, to, invalidate]);
  useFrame((_, dt) => { const g = ref.current; if (!g) return; const k = 1 - Math.exp(-Math.min(dt, 0.05) * 11); if (g.position.distanceToSquared(to) < 1e-8 && Math.abs(g.scale.x - 1) + Math.abs(g.scale.y - 1) + Math.abs(g.scale.z - 1) < 1e-3) { g.position.copy(to); g.scale.setScalar(1); return; } g.position.lerp(to, k); g.scale.lerp(ONE, k); invalidate(); });
  return <group ref={ref} onClick={(e) => { e.stopPropagation(); if (e.delta < 4) onPick(p.no); }}><Shape d={d} p={p} picked={picked} /></group>;
}
const ONE = new THREE.Vector3(1, 1, 1);

function Aim({ d, look, explode }: { d: Design; look: { v: Look; n: number }; explode: number }) {
  const { camera, invalidate, size } = useThree(), controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null, last = React.useRef(""), framed = React.useRef(0);
  React.useEffect(() => {
    if (!controls) return; const cam = camera as THREE.PerspectiveCamera; let half = d.W / 2, deep = d.D / 2, lo = 0, hi = d.H;
    // opened out, the parts themselves say how much room is needed
    if (explode) for (const p of d.parts) for (const at of p.at) { half = Math.max(half, Math.abs(at[0]) + Math.abs(p.explode[0]) * explode + p.size[0] / 2); deep = Math.max(deep, Math.abs(at[2] + p.explode[2] * explode) + p.size[2] / 2); lo = Math.min(lo, at[1] + p.explode[1] * explode - p.size[1] / 2); hi = Math.max(hi, at[1] + p.explode[1] * explode + p.size[1] / 2); }
    const reach = (Math.hypot(half, deep, (hi - lo) / 2) / 1000) * (explode ? 1.12 : 1.18), c = new THREE.Vector3(0, (lo + hi) / 2000, 0), fov = (cam.fov * Math.PI) / 360, dist = reach / Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * cam.aspect)));
    const key = `${d.template}|${look.v}|${look.n}|${explode > 0}|${size.width > size.height}`, grew = reach / (framed.current || reach);
    // a much bigger or smaller piece is framed again from wherever the person is looking
    if (last.current === key) { if (grew > 1.1 || grew < 0.8) { framed.current = reach; camera.position.sub(controls.target).multiplyScalar(grew).add(c); controls.target.copy(c); controls.update(); invalidate(); } return; }
    last.current = key; framed.current = reach;
    const dir = { turn: new THREE.Vector3(0.62, 0.42, 1), front: new THREE.Vector3(0, 0.02, 1), side: new THREE.Vector3(1, 0.02, 0), top: new THREE.Vector3(0, 1, 0.001) }[look.v].normalize();
    camera.position.copy(c).addScaledVector(dir, dist); controls.target.copy(c); controls.update(); invalidate();
  }, [d, look, explode, controls, camera, invalidate, size]);
  return null;
}

type Labels = React.RefObject<(HTMLSpanElement | null)[]>;
function Sizes({ d, labels }: { d: Design; labels: Labels }) {
  const W = d.W / 2000, D = d.D / 2000, H = d.H / 1000, g = 0.09;
  useFrame(({ camera, size }) => { ([[0, 0.004, D + g], [W + g, 0.004, 0], [-W - g, H / 2, D]] as V3[]).forEach((at, i) => { const el = labels.current[i], v = new THREE.Vector3(...at).project(camera); if (el) { el.style.transform = `translate(-50%,-50%) translate(${((v.x + 1) / 2) * size.width}px,${((1 - v.y) / 2) * size.height}px)`; el.style.visibility = v.z < 1 ? "visible" : "hidden"; } }); });
  const L = (a: V3, b: V3) => <Line points={[a, b]} color="#A3391E" lineWidth={1.4} />;
  return <>{L([-W, 0.004, D + g], [W, 0.004, D + g])}{L([W + g, 0.004, -D], [W + g, 0.004, D])}{L([-W - g, 0, D], [-W - g, H, D])}</>;
}

export default function Piece3D({ design: d, explode, sizes, look, picked, onPick }: { design: Design; explode: boolean; sizes: boolean; look: { v: Look; n: number }; picked: number | null; onPick: (no: number | null) => void }) {
  const k = explode ? spreadOf(d) : 0, r = Math.hypot(d.W, d.D, d.H) / 1000, labels = React.useRef<(HTMLSpanElement | null)[]>([]), show = sizes && !explode;
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
    <Canvas shadows frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 0.05, far: 60, position: [2, 1.4, 3] }} onPointerMissed={() => onPick(null)} gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.NeutralToneMapping }}>
      <Room /><hemisphereLight args={["#fff8ec", "#b99f80", 0.3]} />
      <directionalLight position={[r, r * 1.8, r * 1.3]} intensity={1.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.02}><orthographicCamera attach="shadow-camera" args={[-r * 1.4, r * 1.4, r * 1.4, -r * 1.4, 0.1, r * 6]} /></directionalLight>
      <group key={d.template}>{d.parts.filter((p) => explode || (d.template === "custom" ? !p.inner : d.template !== "sofa") || ["color", "accent", "print"].includes(p.role) || p.id === "legs" || p.id === "centre-foot").flatMap((p) => p.at.map((at, i) => <Piece key={`${p.id}-${i}`} d={d} p={p} at={at} explode={k} picked={picked === p.no} onPick={onPick} />))}</group>
      {!explode && <ContactShadows position={[0, 0.001, 0]} scale={r * 3} opacity={0.45} blur={2.2} far={0.6} resolution={512} color="#4b3725" />}
      {show && <Sizes d={d} labels={labels} />}
      <OrbitControls makeDefault enableDamping={false} maxPolarAngle={Math.PI / 2 - 0.01} minDistance={0.4} maxDistance={r * 7} /><Aim d={d} look={look} explode={k} />
    </Canvas>
    {show && [d.W, d.D, d.H].map((v, i) => <span key={i} ref={(el) => { labels.current[i] = el; }} className="mk-dim" style={{ position: "absolute", left: 0, top: 0, visibility: "hidden" }}>{Math.round(v)}</span>)}
    </div>
  );
}

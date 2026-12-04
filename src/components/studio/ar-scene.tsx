"use client";
// WebXR immersive-ar: hit-test the floor, tap to place the plan at real scale (1:1, metres),
// pinch-free controls: tap again to move it, the slider rotates it.
import * as React from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { XR, createXRStore, useXRHitTest, useXR } from "@react-three/xr";
import { PlanModel } from "@/components/studio/plan-3d";
import { footprintOf, type Plan } from "@/lib/plan";
import { Button } from "@/components/ui/button";

const S = 0.001;
const store = createXRStore({ hitTest: true, domOverlay: true, emulate: false });
const m = new THREE.Matrix4();

function Reticle({ onHit }: { onHit: (p: THREE.Vector3) => void }) {
  const ref = React.useRef<THREE.Mesh>(null);
  useXRHitTest((results, getWorldMatrix) => {
    if (!results.length || !ref.current) return;
    getWorldMatrix(m, results[0]);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    ref.current.position.copy(p); ref.current.visible = true; onHit(p);
  }, "viewer");
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.08, 0.11, 32]} /><meshBasicMaterial color="#ec4899" />
    </mesh>
  );
}

function Ended({ onEnd }: { onEnd: () => void }) {
  const session = useXR((s) => s.session);
  const was = React.useRef(false);
  React.useEffect(() => { if (session) was.current = true; else if (was.current) onEnd(); }, [session, onEnd]);
  return null;
}

export default function ARScene({ plan, onEnd }: { plan: Plan; onEnd: () => void }) {
  const fp = plan.rooms.length ? footprintOf(plan) : { x: 0, y: 0, w: plan.width, h: plan.height };
  const last = React.useRef<THREE.Vector3 | null>(null);
  const [at, setAt] = React.useState<THREE.Vector3 | null>(null);
  const [rot, setRot] = React.useState(0);
  const [scale, setScale] = React.useState(1);
  return (
    <div className="relative h-full w-full" data-testid="ar-scene">
      <div className="absolute inset-x-0 top-3 z-10 flex flex-wrap items-center justify-center gap-2 px-3">
        <Button onClick={() => store.enterAR()} data-testid="ar-enter">Enter AR</Button>
        <Button variant="outline" onClick={() => last.current && setAt(last.current.clone())}>Place here</Button>
        <label className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">Rotate
          <input type="range" min={0} max={360} value={rot} onChange={(e) => setRot(+e.target.value)} /></label>
        <label className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
          <select value={scale} onChange={(e) => setScale(+e.target.value)} className="bg-transparent">
            <option value={1}>1:1 real size</option><option value={0.1}>1:10 table model</option><option value={0.02}>1:50</option>
          </select></label>
      </div>
      <Canvas onClick={() => last.current && setAt(last.current.clone())}>
        <XR store={store}>
          <ambientLight intensity={0.8} /><directionalLight position={[2, 6, 3]} intensity={1.6} />
          <Reticle onHit={(p) => { last.current = p; }} />
          {at && (
            <group position={at} rotation={[0, (rot * Math.PI) / 180, 0]} scale={scale}>
              <group position={[-(fp.x + fp.w / 2) * S, 0, -(fp.y + fp.h / 2) * S]}>
                <PlanModel plan={plan} height={plan.wallHeight} wallsCut={scale < 1} />
              </group>
            </group>
          )}
          <Ended onEnd={onEnd} />
        </XR>
      </Canvas>
    </div>
  );
}

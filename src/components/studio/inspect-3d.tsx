"use client";
/* eslint-disable react-hooks/immutability -- three.js cameras, materials and refs are mutated imperatively inside R3F frame loops by design */
// Inspect in 3D (blueprint Phase 6): solid, X-ray 15 %, exploded with a slider, section cut,
// component highlight, balloons that match the BOM numbers, and the component list with build-up.
import * as React from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import { X } from "lucide-react";
import { FurnitureMesh, colorOf } from "@/components/three/furniture-mesh";
import { buildComponents, FURNITURE_CATALOG } from "@/lib/furniture";
import { MATERIAL_BY_ID } from "@/lib/library";
import type { Furniture } from "@/lib/plan";
import type { InspectMode } from "@/lib/store";
import { cn } from "@/lib/utils";

export default function Inspect3D({ f, mode, onMode, onClose }: { f: Furniture; mode: InspectMode; onMode: (m: InspectMode) => void; onClose: () => void }) {
  const c = FURNITURE_CATALOG[f.kind];
  const turned = f.rot === 90 || f.rot === 270;
  const width = turned ? f.h : f.w, depth = turned ? f.w : f.h;
  const params = React.useMemo<Record<string, number | string>>(() => ({ ...(f.params ?? {}), width, depth }), [f.params, width, depth]);
  const comps = React.useMemo(() => buildComponents(f.kind, params, width, depth), [f.kind, params, width, depth]);
  const [explode, setExplode] = React.useState(mode === "exploded" ? 0.7 : 0);
  const [cut, setCut] = React.useState(0.5);
  const [hl, setHl] = React.useState<number | null>(null);
  React.useEffect(() => { if (mode === "exploded" && explode === 0) setExplode(0.7); if (mode !== "exploded") setExplode(0); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const plane = React.useMemo(() => new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0), []);
  plane.constant = (cut - 0.5) * width * 0.001;
  const clip = mode === "section" ? [plane] : undefined;
  const size = Math.max(width, depth, Number(params.height ?? c.height)) * 0.001;
  const sel = comps.find((x) => x.no === hl);

  return (
    <div className="absolute inset-0 z-20 flex bg-background" data-testid="inspect-3d">
      <div className="relative min-w-0 flex-1">
        <Canvas shadows gl={{ localClippingEnabled: true, preserveDrawingBuffer: true }} dpr={[1, 2]} onPointerMissed={() => setHl(null)}>
          <color attach="background" args={["#111116"]} />
          <PerspectiveCamera makeDefault position={[size * 1.6, size * 1.1, size * 1.9]} fov={38} />
          <OrbitControls target={[0, size * 0.35, 0]} makeDefault enableDamping />
          <hemisphereLight args={["#ffffff", "#444", 0.8]} />
          <directionalLight position={[3, 5, 4]} intensity={2.4} castShadow />
          <directionalLight position={[-3, 2, -2]} intensity={0.6} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[size * 2, 48]} /><meshStandardMaterial color="#202027" /></mesh>
          <FurnitureMesh kind={f.kind} params={params} width={width} depth={depth} height={Number(params.height ?? c.height)} color={c.color} rug={f.rug?.patternId}
            opts={{ explode, xray: mode === "xray", clip, highlight: hl, onPick: setHl, balloons: true, castShadow: true }} />
        </Canvas>
        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card/90 p-1 backdrop-blur">
          {(["solid", "xray", "exploded", "section"] as InspectMode[]).map((m) => (
            <button key={m} data-testid={`inspect-${m}`} onClick={() => onMode(m)} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium capitalize", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{m === "xray" ? "X-ray 15%" : m}</button>
          ))}
        </div>
        <div className="absolute bottom-4 left-1/2 w-80 -translate-x-1/2 rounded-xl border border-border bg-card/90 p-3 text-xs backdrop-blur">
          {mode === "exploded" && <label className="flex items-center gap-3">Explode <input aria-label="Explode" type="range" min={0} max={1} step={0.01} value={explode} onChange={(e) => setExplode(+e.target.value)} className="flex-1 accent-pink-500" /></label>}
          {mode === "section" && <label className="flex items-center gap-3">Section <input aria-label="Section position" type="range" min={0} max={1} step={0.01} value={cut} onChange={(e) => setCut(+e.target.value)} className="flex-1 accent-pink-500" /> {Math.round((cut - 0.5) * width)} mm</label>}
          {(mode === "solid" || mode === "xray") && <p className="text-center text-muted-foreground">Drag to orbit · click a part or a balloon to highlight it</p>}
        </div>
        <button onClick={onClose} aria-label="Close inspect" className="absolute right-3 top-3 grid size-9 place-items-center rounded-full border border-border bg-card/90"><X className="size-4" /></button>
      </div>
      <aside className="w-80 shrink-0 overflow-y-auto border-l border-border p-4 text-sm">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{c.code ?? "—"} · Inspect</p>
        <h2 className="mb-3 text-lg font-semibold">{c.name}</h2>
        <p className="mb-3 font-mono text-xs text-muted-foreground">{width} W × {depth} D × {params.height ?? c.height} H mm · {comps.length} components</p>
        <ol className="space-y-1">
          {comps.map((x) => (
            <li key={x.no}>
              <button onClick={() => setHl(x.no === hl ? null : x.no)} className={cn("flex w-full items-start gap-2 rounded-lg p-2 text-left", hl === x.no ? "bg-pink-500/15 ring-1 ring-pink-500/50" : "hover:bg-secondary")}>
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-black text-[10px] font-bold text-white">{x.no}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium">{x.name}</span>
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><span className="inline-block size-2.5 rounded-sm border border-white/20" style={{ background: colorOf(x) }} />{MATERIAL_BY_ID.get(x.material)?.name ?? x.material}{x.qty ? ` · qty ${x.qty}${x.unit && x.unit !== "pcs" ? " " + x.unit : ""}` : x.at.length > 1 ? ` · ×${x.at.length}` : ""}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        {sel?.buildup && (
          <div className="mt-4 rounded-lg border border-border p-3">
            <p className="mb-2 text-xs font-semibold">Build-up · {sel.name}</p>
            {sel.buildup.map((b) => <p key={b.layer} className="flex justify-between gap-2 text-xs"><span className="text-muted-foreground">{b.layer}</span><span className="text-right">{b.spec}</span></p>)}
          </div>
        )}
        {sel?.notes && <p className="mt-2 text-xs text-muted-foreground">{sel.notes}</p>}
      </aside>
    </div>
  );
}

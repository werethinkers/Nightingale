"use client";
// 2D plan canvas. Walls come from the shared wall graph, so they match 3D and DXF exactly.
// Tools: select/move, draw room, split room with a wall, door, window, light, set scale.
// Dragging a room edge moves the shared wall (neighbours follow, so there are never gaps);
// dragging furniture refuses positions that collide with other pieces or door swings.
import * as React from "react";
import {
  FURNITURE_CATALOG, uid, fitsAt, moveEdge, openingGeom, doorSwingRect, wallMat, floorMat, isOutdoor,
  type CadData, type Plan, type Room, type Furniture, type Side, type Issue,
} from "@/lib/plan";
import { wallSegments } from "@/lib/walls";
import { luxGrid, luxColor } from "@/lib/lighting";
import { rugUrl } from "@/lib/textures";
import { formatFtIn } from "@/lib/units";
import { cn } from "@/lib/utils";

export type Tool = "select" | "room" | "wall" | "door" | "window" | "light" | "calibrate";

type Props = {
  plan: Plan;
  selectedId?: string | null;
  highlightIds?: string[];
  issues?: Issue[];
  overlays?: { clearance: boolean; lux: boolean; dims: boolean };
  readOnly?: boolean;
  tool?: Tool;
  cadView?: { minX: number; maxX: number; minY: number; maxY: number } | null;
  commentIds?: string[];
  onSelect?: (id: string | null) => void;
  onDragStart?: () => void;
  onDrag?: (fn: (p: Plan) => Plan) => void;
  onDragEnd?: (label?: string) => void;
  onRoomDrawn?: (r: Room) => void;
  onSplit?: (roomId: string, axis: "x" | "y", at: number) => void;
  onOpening?: (roomId: string, kind: "door" | "window", side: Side, offset: number) => void;
  onLight?: (roomId: string, x: number, y: number) => void;
  onEditDimension?: (roomId: string, dim: "w" | "h") => void;
  onCalibrate?: (a: { x: number; y: number }, b: { x: number; y: number }) => void;
  className?: string;
};

const snap = (v: number, s = 50) => Math.round(v / s) * s;

function cadPaths(cad: CadData) {
  const byLayer = new Map<number, string[]>();
  for (let i = 0; i < cad.segs.length; i += 5) {
    const l = cad.segs[i + 4];
    if (!byLayer.has(l)) byLayer.set(l, []);
    byLayer.get(l)!.push(`M${cad.segs[i]} ${cad.segs[i + 1]}L${cad.segs[i + 2]} ${cad.segs[i + 3]}`);
  }
  return [...byLayer.entries()].map(([l, d]) => ({ layer: l, d: d.join("") }));
}

/** Which edge of which room is under the pointer (within tol mm). */
function edgeAt(plan: Plan, p: { x: number; y: number }, tol: number, onlyId?: string | null): { room: Room; side: Side } | null {
  for (const r of plan.rooms) {
    if (onlyId && r.id !== onlyId) continue;
    const inY = p.y > r.y + tol && p.y < r.y + r.h - tol, inX = p.x > r.x + tol && p.x < r.x + r.w - tol;
    if (inY && Math.abs(p.x - r.x) < tol) return { room: r, side: "w" };
    if (inY && Math.abs(p.x - (r.x + r.w)) < tol) return { room: r, side: "e" };
    if (inX && Math.abs(p.y - r.y) < tol) return { room: r, side: "n" };
    if (inX && Math.abs(p.y - (r.y + r.h)) < tol) return { room: r, side: "s" };
  }
  return null;
}
const roomAt = (plan: Plan, p: { x: number; y: number }) => plan.rooms.find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);

function FurnitureSymbol({ f, W, D }: { f: Furniture; W: number; D: number }) {
  const c = FURNITURE_CATALOG[f.kind];
  const L = "hsl(240 14% 12%)";
  const x0 = -W / 2, y0 = -D / 2;
  const sw = { stroke: L, strokeWidth: 1, vectorEffect: "non-scaling-stroke" as const, fill: "none" };
  const fill = c.color;
  switch (f.kind) {
    case "rug": return <image href={rugUrl(f.rug?.patternId)} x={x0} y={y0} width={W} height={D} preserveAspectRatio="none" opacity={0.9} />;
    case "bed": case "single-bed": return (<g>
      <rect x={x0} y={y0} width={W} height={D} rx={40} fill={fill} {...{ stroke: L, strokeWidth: 1, vectorEffect: "non-scaling-stroke" }} />
      <rect x={x0} y={y0} width={W} height={120} fill="hsl(25 30% 30%)" />
      {(f.kind === "bed" ? [x0 + 80, x0 + W / 2 + 20] : [x0 + 80]).map((px) => <rect key={px} x={px} y={y0 + 180} width={f.kind === "bed" ? W / 2 - 100 : W - 160} height={Math.min(380, D / 5)} rx={60} {...sw} fill="hsl(0 0% 97%)" />)}
      <path d={`M${x0} ${y0 + D * 0.42}H${x0 + W}`} {...sw} /><rect x={x0} y={y0 + D * 0.42} width={W} height={D * 0.58} fill="hsl(0 0% 100% / 0.25)" />
    </g>);
    case "sofa": case "armchair": case "lounge-chair": case "ottoman": {
      const arm = f.kind === "ottoman" ? 0 : Math.min(180, W * 0.14), back = f.kind === "ottoman" ? 0 : Math.min(220, D * 0.25);
      const seats = f.kind === "sofa" ? Number(f.params?.seats ?? 3) : 1;
      return (<g>
        <rect x={x0} y={y0} width={W} height={D} rx={60} fill={fill} stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {back > 0 && <rect x={x0} y={y0} width={W} height={back} rx={50} fill="hsl(0 0% 0% / 0.12)" />}
        {arm > 0 && <><rect x={x0} y={y0} width={arm} height={D} rx={50} fill="hsl(0 0% 0% / 0.1)" /><rect x={x0 + W - arm} y={y0} width={arm} height={D} rx={50} fill="hsl(0 0% 0% / 0.1)" /></>}
        {Array.from({ length: seats - 1 }, (_, i) => <path key={i} d={`M${x0 + arm + ((W - 2 * arm) / seats) * (i + 1)} ${y0 + back}V${y0 + D - 40}`} {...sw} />)}
      </g>);
    }
    case "dining-table": case "coffee-table": case "desk": case "bedside-table": return (<g>
      <rect x={x0} y={y0} width={W} height={D} rx={f.kind === "coffee-table" ? 80 : 20} fill={fill} stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <rect x={x0 + 40} y={y0 + 40} width={W - 80} height={D - 80} rx={20} {...sw} opacity={0.5} />
      {f.kind === "dining-table" && Array.from({ length: Math.max(2, Math.round(W / 600)) }, (_, i) => { const cx = x0 + (W / Math.max(2, Math.round(W / 600))) * (i + 0.5); return <g key={i}><rect x={cx - 200} y={y0 + 30} width={400} height={160} rx={40} fill="hsl(0 0% 100% / 0.35)" /><rect x={cx - 200} y={y0 + D - 190} width={400} height={160} rx={40} fill="hsl(0 0% 100% / 0.35)" /></g>; })}
    </g>);
    case "wardrobe": case "bookshelf": case "tv-unit": case "kitchen-counter": {
      const n = Math.max(1, Number(f.params?.shutters ?? 2) || 1);
      return (<g>
        <rect x={x0} y={y0} width={W} height={D} fill={fill} stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {f.kind === "kitchen-counter" ? <><rect x={x0 + W * 0.15} y={y0 + D * 0.2} width={W * 0.18} height={D * 0.6} rx={30} {...sw} />{[0.6, 0.75].map((k) => <circle key={k} cx={x0 + W * k} cy={y0 + D / 2} r={D * 0.15} {...sw} />)}</>
          : <>{Array.from({ length: n - 1 }, (_, i) => <path key={i} d={`M${x0 + (W / n) * (i + 1)} ${y0}V${y0 + D}`} {...sw} />)}<path d={`M${x0} ${y0}L${x0 + W} ${y0 + D}`} {...sw} opacity={0.35} /></>}
      </g>);
    }
    case "toilet-wc": return <g><rect x={x0 + W * 0.1} y={y0} width={W * 0.8} height={D * 0.28} rx={30} fill="#F4F4F2" {...{ stroke: L, strokeWidth: 1, vectorEffect: "non-scaling-stroke" }} /><ellipse cx={0} cy={y0 + D * 0.62} rx={W * 0.42} ry={D * 0.34} fill="#F4F4F2" stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" /></g>;
    case "basin": return <g><rect x={x0} y={y0} width={W} height={D} rx={60} fill="#F4F4F2" stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" /><ellipse cx={0} cy={y0 + D * 0.55} rx={W * 0.32} ry={D * 0.28} {...sw} /></g>;
    case "shower": return <g><rect x={x0} y={y0} width={W} height={D} fill="#BFD3DB" fillOpacity={0.6} stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" /><path d={`M${x0} ${y0}L${x0 + W} ${y0 + D}M${x0 + W} ${y0}L${x0} ${y0 + D}`} {...sw} opacity={0.4} /><circle cx={0} cy={0} r={40} {...sw} /></g>;
    case "plant": return <g><circle cx={0} cy={0} r={Math.min(W, D) / 2} fill="#4F7A3A" stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" />{[0, 1, 2, 3, 4].map((k) => <path key={k} d={`M0 0L${Math.cos(k * 1.25) * W * 0.45} ${Math.sin(k * 1.25) * D * 0.45}`} stroke="#9CC27E" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}</g>;
    case "car": return <g><rect x={x0} y={y0} width={W} height={D} rx={300} fill={fill} stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" /><rect x={x0 + W * 0.12} y={y0 + D * 0.28} width={W * 0.76} height={D * 0.42} rx={120} fill="hsl(215 20% 25% / 0.6)" /></g>;
    default: return <rect x={x0} y={y0} width={W} height={D} rx={40} fill={fill} stroke={L} strokeWidth={1} vectorEffect="non-scaling-stroke" />;
  }
}

export function PlanCanvas({
  plan, selectedId, highlightIds = [], issues = [], overlays = { clearance: true, lux: false, dims: true }, readOnly, tool = "select", cadView, commentIds = [],
  onSelect, onDragStart, onDrag, onDragEnd, onRoomDrawn, onSplit, onOpening, onLight, onEditDimension, onCalibrate, className,
}: Props) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const fit = React.useCallback(() => {
    const b = cadView ?? { minX: 0, minY: 0, maxX: plan.width, maxY: plan.height };
    const w = b.maxX - b.minX, h = b.maxY - b.minY, m = Math.max(w, h) * 0.1;
    return { x: b.minX - m, y: b.minY - m, w: w + 2 * m, h: h + 2 * m };
  }, [plan.width, plan.height, cadView]);
  const [vb, setVb] = React.useState(fit);
  React.useEffect(() => setVb(fit()), [fit]);

  const paths = React.useMemo(() => (plan.cad ? cadPaths(plan.cad) : []), [plan.cad]);
  const walls = React.useMemo(() => wallSegments(plan), [plan]);
  const lux = React.useMemo(() => (overlays.lux ? luxGrid(plan) : []), [plan, overlays.lux]);
  const drag = React.useRef<
    | { kind: "pan"; sx: number; sy: number; vb: typeof vb }
    | { kind: "furn"; id: string; ox: number; oy: number; x0: number; y0: number }
    | { kind: "edge"; roomId: string; side: Side }
    | { kind: "draw"; x0: number; y0: number }
    | { kind: "wall"; x0: number; y0: number; roomId: string }
    | null
  >(null);
  const [draft, setDraft] = React.useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [wallDraft, setWallDraft] = React.useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [blocked, setBlocked] = React.useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = React.useState<{ room: Room; side: Side } | null>(null);
  const [edgeMsg, setEdgeMsg] = React.useState<string | null>(null);
  const [calA, setCalA] = React.useState<{ x: number; y: number } | null>(null);

  const toPlan = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };
  const px = vb.w / 1000;

  const onWheel = (e: React.WheelEvent) => {
    const p = toPlan(e);
    const k = Math.exp(Math.sign(e.deltaY) * 0.12);
    setVb((v) => {
      const w = Math.min(Math.max(v.w * k, 500), fit().w * 4);
      const r = w / v.w;
      return { x: p.x - (p.x - v.x) * r, y: p.y - (p.y - v.y) * r, w, h: v.h * r };
    });
  };

  const [dragging, setDragging] = React.useState(false);
  const down = (e: React.PointerEvent, target?: { furnId?: string; roomId?: string }) => {
    const p = toPlan(e);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    if (readOnly) { if (target?.roomId || target?.furnId) { e.stopPropagation(); onSelect?.(target.furnId ?? target.roomId!); } drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vb }; return; }
    e.stopPropagation();
    if (tool === "calibrate") { if (!calA) setCalA(p); else { onCalibrate?.(calA, p); setCalA(null); } return; }
    if (tool === "room") { drag.current = { kind: "draw", x0: snap(p.x), y0: snap(p.y) }; setDraft({ x: snap(p.x), y: snap(p.y), w: 0, h: 0 }); return; }
    const r = roomAt(plan, p);
    if (tool === "wall") { if (r) { drag.current = { kind: "wall", x0: p.x, y0: p.y, roomId: r.id }; setWallDraft({ x1: p.x, y1: p.y, x2: p.x, y2: p.y }); } return; }
    if (tool === "door" || tool === "window") {
      const ed = edgeAt(plan, p, px * 14) ?? (r ? nearestEdge(r, p) : null);
      if (ed) { const off = ed.side === "n" || ed.side === "s" ? p.x - ed.room.x : p.y - ed.room.y; onOpening?.(ed.room.id, tool, ed.side, Math.round(off)); }
      return;
    }
    if (tool === "light") { if (r) onLight?.(r.id, snap(p.x), snap(p.y)); return; }
    // select tool: edges of the selected room first (resize), then furniture, then rooms
    const ed = selectedId ? edgeAt(plan, p, px * 8, selectedId) : null;
    if (ed) { drag.current = { kind: "edge", roomId: ed.room.id, side: ed.side }; setDragging(true); onDragStart?.(); return; }
    if (target?.furnId) {
      const f = plan.furniture.find((x) => x.id === target.furnId)!;
      if (f.locked) { onSelect?.(f.id); return; }
      drag.current = { kind: "furn", id: f.id, ox: p.x - f.x, oy: p.y - f.y, x0: f.x, y0: f.y };
      onSelect?.(f.id); setDragging(true); onDragStart?.();
      return;
    }
    if (target?.roomId) onSelect?.(target.roomId); else onSelect?.(null);
    drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vb };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const p = toPlan(e);
    if (!d) { if (!readOnly && tool === "select" && selectedId) setHoverEdge(edgeAt(plan, p, px * 8, selectedId)); return; }
    if (d.kind === "pan") {
      const svg = svgRef.current!; const scale = d.vb.w / svg.clientWidth;
      setVb({ ...d.vb, x: d.vb.x - (e.clientX - d.sx) * scale, y: d.vb.y - (e.clientY - d.sy) * scale });
    } else if (d.kind === "furn") {
      onDrag?.((pl) => {
        const f = pl.furniture.find((x) => x.id === d.id); if (!f) return pl;
        const r = pl.rooms.find((x) => x.id === f.roomId);
        let nx = snap(p.x - d.ox, 10), ny = snap(p.y - d.oy, 10);
        if (r) { nx = Math.min(Math.max(nx, r.x), r.x + r.w - f.w); ny = Math.min(Math.max(ny, r.y), r.y + r.h - f.h); }
        if (r && !fitsAt(pl, { ...f, x: nx, y: ny }, r)) { setBlocked(f.id); return pl; } // refuse collisions
        setBlocked(null); f.x = nx; f.y = ny; return pl;
      });
    } else if (d.kind === "edge") {
      onDrag?.((pl) => {
        const coord = d.side === "e" || d.side === "w" ? snap(p.x, 10) : snap(p.y, 10);
        const res = moveEdge(pl, d.roomId, d.side, coord);
        if (!res.ok) { setEdgeMsg(res.reason); return pl; }
        setEdgeMsg(null); return res.plan;
      });
    } else if (d.kind === "draw") {
      const x1 = snap(p.x), y1 = snap(p.y);
      setDraft({ x: Math.min(d.x0, x1), y: Math.min(d.y0, y1), w: Math.abs(x1 - d.x0), h: Math.abs(y1 - d.y0) });
    } else if (d.kind === "wall") {
      const horiz = Math.abs(p.x - d.x0) > Math.abs(p.y - d.y0);
      const r = plan.rooms.find((x) => x.id === d.roomId)!;
      setWallDraft(horiz ? { x1: r.x, y1: snap(d.y0, 10), x2: r.x + r.w, y2: snap(d.y0, 10) } : { x1: snap(d.x0, 10), y1: r.y, x2: snap(d.x0, 10), y2: r.y + r.h });
    }
  };

  const up = () => {
    const d = drag.current; drag.current = null; setDragging(false);
    if (d?.kind === "furn") { setBlocked(null); onDragEnd?.("Moved furniture"); }
    if (d?.kind === "edge") { setEdgeMsg(null); onDragEnd?.("Moved a wall"); }
    if (d?.kind === "draw" && draft) {
      if (draft.w >= 600 && draft.h >= 600) onRoomDrawn?.({ id: uid("r"), name: `Room ${plan.rooms.length + 1}`, kind: "other", ...draft, floor: "vitrified-tile", wallColor: "warm-white" });
      setDraft(null);
    }
    if (d?.kind === "wall" && wallDraft) {
      const horiz = wallDraft.y1 === wallDraft.y2;
      onSplit?.(d.roomId, horiz ? "y" : "x", horiz ? wallDraft.y1 : wallDraft.x1);
      setWallDraft(null);
    }
  };

  const sel = plan.rooms.find((r) => r.id === selectedId);
  const issueFurn = new Map<string, "warn" | "error">();
  if (overlays.clearance) for (const i of issues) for (const id of i.ids) if (plan.furniture.some((f) => f.id === id)) issueFurn.set(id, issueFurn.get(id) === "error" ? "error" : i.level);
  const badRooms = new Set(issues.filter((i) => i.level === "error").flatMap((i) => i.ids));
  const fp = plan.rooms.length ? plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height } : null;

  return (
    <svg
      ref={svgRef}
      data-testid="plan-canvas"
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      className={cn("h-full w-full touch-none select-none", tool !== "select" ? "cursor-crosshair" : hoverEdge ? (hoverEdge.side === "e" || hoverEdge.side === "w" ? "cursor-ew-resize" : "cursor-ns-resize") : "cursor-grab active:cursor-grabbing", dragging && "is-dragging", className)}
      onWheel={onWheel} onPointerDown={(e) => down(e)} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {/* open to sky: the hatch an architect draws over a court or a void */}
        <pattern id="ng-void" width="260" height="260" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="260" stroke="hsl(205 25% 60%)" strokeWidth="26" />
        </pattern>
        <pattern id="grid" width={1000} height={1000} patternUnits="userSpaceOnUse"><path d="M1000 0H0V1000" fill="none" stroke="hsl(240 8% 16%)" strokeWidth={px} /></pattern>
        <pattern id="hatch" width={120} height={120} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V120" stroke="hsl(240 8% 30%)" strokeWidth={20} /></pattern>
      </defs>
      <rect x={vb.x - vb.w} y={vb.y - vb.h} width={vb.w * 3} height={vb.h * 3} fill="url(#grid)" />
      {plan.underlay && <image href={plan.underlay.src} x={plan.underlay.x} y={plan.underlay.y} width={plan.underlay.w} height={plan.underlay.h} opacity={plan.underlay.opacity} preserveAspectRatio="none" />}
      {plan.cad && (
        <g>
          {paths.map(({ layer, d }) => {
            const Lr = plan.cad!.layers[layer];
            if (!Lr?.visible) return null;
            return <path key={layer} d={d} fill="none" stroke={Lr.isWall ? "hsl(240 10% 92%)" : "hsl(254 70% 70% / 0.75)"} strokeWidth={Lr.isWall ? 1.6 : 0.9} vectorEffect="non-scaling-stroke" />;
          })}
          {plan.cad.texts.map((t, i) => <text key={i} x={t.x} y={t.y} fontSize={Math.max(t.h, px * 9)} fill="hsl(186 78% 60%)">{t.text}</text>)}
        </g>
      )}

      {/* floors */}
      {plan.rooms.map((r) => {
        const hl = highlightIds.includes(r.id);
        return (
          <g key={r.id} data-room={r.id} onPointerDown={(e) => down(e, { roomId: r.id })} className="cursor-pointer">
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.voidSpace ? "hsl(200 30% 92%)" : floorMat(plan, r).hex} fillOpacity={plan.underlay ? 0.3 : r.voidSpace ? 0.5 : isOutdoor(r) ? 0.35 : 0.7} />
            {r.voidSpace && (
              <g pointerEvents="none" opacity={0.75}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="url(#ng-void)" />
                <line x1={r.x} y1={r.y} x2={r.x + r.w} y2={r.y + r.h} stroke="hsl(205 25% 55%)" strokeWidth={30} />
                <line x1={r.x + r.w} y1={r.y} x2={r.x} y2={r.y + r.h} stroke="hsl(205 25% 55%)" strokeWidth={30} />
              </g>
            )}
            {!isOutdoor(r) && <rect x={r.x + 60} y={r.y + 60} width={Math.max(r.w - 120, 0)} height={Math.max(r.h - 120, 0)} fill="none" stroke={wallMat(plan, r).hex} strokeWidth={70} strokeOpacity={0.9} pointerEvents="none" />}
            {(hl || r.id === selectedId || badRooms.has(r.id)) && (
              <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={hl ? "hsl(330 90% 60% / 0.18)" : "none"} stroke={badRooms.has(r.id) ? "hsl(0 80% 60%)" : hl ? "hsl(330 90% 65%)" : "hsl(254 89% 72%)"} strokeWidth={2.5} vectorEffect="non-scaling-stroke" className={hl ? "ng-pulse" : undefined} pointerEvents="none" />
            )}
          </g>
        );
      })}

      {/* lux heatmap (25 cm grid) */}
      {lux.map((rl) => <g key={rl.roomId} pointerEvents="none" opacity={0.55}>{rl.cells.map((c, i) => <rect key={i} x={c.x - 125} y={c.y - 125} width={250} height={250} fill={luxColor(c.lux, rl.target)} />)}</g>)}

      {/* walls (shared once, 230 ext / 115 int) */}
      <g pointerEvents="none">
        {walls.map((s, i) => <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.compound ? "hsl(240 6% 45%)" : "hsl(240 6% 88%)"} strokeWidth={s.thick} strokeLinecap="square" />)}
        {walls.flatMap((s) => s.openings.map((o) => {
          const L = o.b - o.a;
          const x = s.horiz ? s.x1 + o.a : s.x1, y = s.horiz ? s.y1 : s.y1 + o.a;
          return <rect key={`${o.id}-${x}-${y}`} x={s.horiz ? x : x - s.thick / 2 - 2} y={s.horiz ? y - s.thick / 2 - 2 : y} width={s.horiz ? L : s.thick + 4} height={s.horiz ? s.thick + 4 : L} fill="hsl(240 14% 8%)" />;
        }))}
      </g>

      {/* openings: door leaf + swing, window frames */}
      <g pointerEvents="none">
        {plan.openings.map((o) => {
          const g = openingGeom(plan, o); if (!g) return null;
          if (o.kind === "window") return <g key={o.id} stroke="hsl(195 80% 70%)" strokeWidth={1.2} vectorEffect="non-scaling-stroke">{[-40, 0, 40].map((k) => g.horiz ? <line key={k} x1={g.x1} y1={g.y1 + k} x2={g.x2} y2={g.y2 + k} vectorEffect="non-scaling-stroke" /> : <line key={k} x1={g.x1 + k} y1={g.y1} x2={g.x2 + k} y2={g.y2} vectorEffect="non-scaling-stroke" />)}</g>;
          if (o.kind === "opening") return <line key={o.id} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="hsl(240 6% 60%)" strokeDasharray="60 60" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
          const sw = doorSwingRect(plan, o); if (!sw) return null;
          // hinge at the opening start; leaf drawn perpendicular, arc to the far jamb
          const hx = g.x1, hy = g.y1, w = o.width;
          const into = { n: 1, s: -1, w: 1, e: -1 }[o.side] * ((o.swing ?? "in") === "in" ? 1 : -1);
          const leaf = g.horiz ? { x: hx, y: hy + into * w } : { x: hx + into * w, y: hy };
          const far = g.horiz ? { x: hx + w, y: hy } : { x: hx, y: hy + w };
          const sweep = g.horiz ? (into > 0 ? 1 : 0) : (into > 0 ? 0 : 1);
          return <g key={o.id} stroke="hsl(35 70% 70%)" fill="none"><line x1={hx} y1={hy} x2={leaf.x} y2={leaf.y} strokeWidth={2} vectorEffect="non-scaling-stroke" /><path d={`M${leaf.x} ${leaf.y}A${w} ${w} 0 0 ${sweep} ${far.x} ${far.y}`} strokeWidth={1} strokeDasharray="40 30" vectorEffect="non-scaling-stroke" /></g>;
        })}
      </g>

      {/* furniture */}
      {plan.furniture.map((f) => {
        const turned = f.rot === 90 || f.rot === 270;
        const W = turned ? f.h : f.w, D = turned ? f.w : f.h;
        const isSel = f.id === selectedId, hl = highlightIds.includes(f.id), iss = issueFurn.get(f.id), bl = blocked === f.id;
        const c = FURNITURE_CATALOG[f.kind];
        return (
          <g key={f.id} data-furniture={f.kind} data-fid={f.id} onPointerDown={(e) => down(e, { furnId: f.id })} className={readOnly ? undefined : f.locked ? "cursor-not-allowed" : "cursor-move"}>
            <g style={{ transform: `translate(${f.x + f.w / 2}px, ${f.y + f.h / 2}px) rotate(${-f.rot}deg)`, transition: dragging ? "none" : "transform 180ms cubic-bezier(0.2,0.8,0.2,1)" }} opacity={f.kind === "rug" ? 1 : 0.92}><FurnitureSymbol f={f} W={W} D={D} /></g>
            {(isSel || hl || iss || bl || commentIds.includes(f.id)) && (
              <rect x={f.x - 20} y={f.y - 20} width={f.w + 40} height={f.h + 40} rx={60} fill="none" pointerEvents="none"
                stroke={bl ? "hsl(0 85% 60%)" : hl ? "hsl(330 90% 65%)" : iss === "error" ? "hsl(0 85% 60%)" : iss === "warn" ? "hsl(45 95% 55%)" : commentIds.includes(f.id) ? "hsl(186 78% 60%)" : "hsl(254 89% 72%)"}
                strokeWidth={2.5} strokeDasharray={iss && !isSel ? "6 4" : undefined} vectorEffect="non-scaling-stroke" className={hl ? "ng-pulse" : undefined} />
            )}
            {f.w > 800 && f.h > 400 && f.kind !== "rug" && <text x={f.x + f.w / 2} y={f.y + f.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(f.w / 8, 150)} fill="hsl(240 14% 8%)" pointerEvents="none" opacity={0.75}>{c.name.split(" (")[0]}</text>}
          </g>
        );
      })}

      {/* lights */}
      {plan.lights.map((l) => (
        <g key={l.id} pointerEvents="none" opacity={0.9}>
          <circle cx={l.x} cy={l.y} r={Math.max(90, px * 5)} fill="hsl(48 100% 70% / 0.25)" stroke="hsl(48 100% 65%)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={`M${l.x - 60} ${l.y - 60}L${l.x + 60} ${l.y + 60}M${l.x + 60} ${l.y - 60}L${l.x - 60} ${l.y + 60}`} stroke="hsl(48 100% 65%)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </g>
      ))}

      {/* clearance rectangles (door swings blocked etc.) */}
      {overlays.clearance && issues.filter((i) => i.rect).map((i, k) => <rect key={k} x={i.rect!.x} y={i.rect!.y} width={i.rect!.w} height={i.rect!.h} fill={i.level === "error" ? "hsl(0 85% 60% / 0.15)" : "hsl(45 95% 55% / 0.15)"} stroke={i.level === "error" ? "hsl(0 85% 60%)" : "hsl(45 95% 55%)"} strokeDasharray="8 6" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />)}

      {/* labels and dimensions (mm and ft) */}
      {plan.rooms.map((r) => r.w > 1100 && r.h > 900 && (
        <g key={`l-${r.id}`} pointerEvents="none">
          <text x={r.x + r.w / 2} y={r.y + r.h / 2 - Math.min(r.h * 0.07, 170)} textAnchor="middle" fontSize={Math.min(Math.max(px * 12, 140), r.w / 8, 320)} fontWeight={600} fill="hsl(240 10% 96%)" stroke="hsl(240 14% 5%)" strokeWidth={Math.min(Math.max(px * 3, 30), 60)} paintOrder="stroke">{r.name}</text>
          {overlays.dims && <text x={r.x + r.w / 2} y={r.y + r.h / 2 + Math.min(r.h * 0.1, 240)} textAnchor="middle" fontSize={Math.min(Math.max(px * 10, 110), r.w / 11, 220)} fill="hsl(186 78% 62%)" stroke="hsl(240 14% 5%)" strokeWidth={Math.min(Math.max(px * 3, 25), 50)} paintOrder="stroke" style={{ fontFamily: "var(--font-geist-mono)" }}>{formatFtIn(r.w)} × {formatFtIn(r.h)}</text>}
        </g>
      ))}
      {sel && <DimensionLines r={sel} px={px} onEdit={readOnly ? undefined : onEditDimension} />}
      {/* eslint-disable-next-line react-hooks/refs -- hover hint hides while a drag is live; the next pointermove re-renders */}
      {hoverEdge && !drag.current && <line x1={hoverEdge.side === "w" ? hoverEdge.room.x : hoverEdge.side === "e" ? hoverEdge.room.x + hoverEdge.room.w : hoverEdge.room.x} y1={hoverEdge.side === "n" ? hoverEdge.room.y : hoverEdge.side === "s" ? hoverEdge.room.y + hoverEdge.room.h : hoverEdge.room.y} x2={hoverEdge.side === "w" ? hoverEdge.room.x : hoverEdge.side === "e" ? hoverEdge.room.x + hoverEdge.room.w : hoverEdge.room.x + hoverEdge.room.w} y2={hoverEdge.side === "n" ? hoverEdge.room.y : hoverEdge.side === "s" ? hoverEdge.room.y + hoverEdge.room.h : hoverEdge.room.y + hoverEdge.room.h} stroke="hsl(330 90% 65%)" strokeWidth={4} vectorEffect="non-scaling-stroke" pointerEvents="none" />}

      {draft && (
        <g pointerEvents="none">
          <rect x={draft.x} y={draft.y} width={draft.w} height={draft.h} fill="hsl(254 89% 68% / 0.15)" stroke="hsl(254 89% 72%)" strokeDasharray={`${px * 6} ${px * 4}`} strokeWidth={2 * px} />
          <text x={draft.x + draft.w / 2} y={draft.y - px * 10} textAnchor="middle" fontSize={px * 13} fill="hsl(186 78% 62%)">{formatFtIn(draft.w)} × {formatFtIn(draft.h)}</text>
        </g>
      )}
      {wallDraft && <line x1={wallDraft.x1} y1={wallDraft.y1} x2={wallDraft.x2} y2={wallDraft.y2} stroke="hsl(330 90% 65%)" strokeWidth={115} strokeOpacity={0.7} pointerEvents="none" />}
      {calA && <circle cx={calA.x} cy={calA.y} r={px * 6} fill="hsl(330 90% 65%)" />}
      {edgeMsg && <text x={vb.x + vb.w / 2} y={vb.y + px * 30} textAnchor="middle" fontSize={px * 13} fill="hsl(0 85% 70%)" stroke="hsl(240 14% 5%)" strokeWidth={px * 3} paintOrder="stroke">{edgeMsg}</text>}

      {/* the main entrance and the road side */}
      {fp && <EntranceMark plan={plan} fp={fp} px={px} />}

      {/* north arrow and scale bar */}
      {fp && (
        <g pointerEvents="none" transform={`translate(${fp.x + fp.w + px * 40} ${fp.y + px * 20})`} fill="hsl(240 6% 70%)" fontSize={px * 11}>
          <path d={`M0 ${-px * 18}L${px * 7} ${px * 6}L0 0L${-px * 7} ${px * 6}Z`} /><text y={-px * 22} textAnchor="middle">N</text>
          <g transform={`translate(${-px * 20} ${px * 40})`}><rect width={1000} height={px * 4} /><rect x={1000} width={1000} height={px * 4} fill="none" stroke="hsl(240 6% 70%)" strokeWidth={1} vectorEffect="non-scaling-stroke" /><text y={px * 16}>0</text><text x={2000} y={px * 16} textAnchor="middle">2 m</text></g>
        </g>
      )}
    </svg>
  );
}

/** An arrow pointing in through the main door, marked "Entrance", and "Road" along the side the plot faces. */
function EntranceMark({ plan, fp, px }: { plan: Plan; fp: { x: number; y: number; w: number; h: number }; px: number }) {
  const e = plan.openings.find((o) => o.entrance);
  const g = e ? openingGeom(plan, e) : null;
  const f = plan.facing;
  const red = "hsl(0 85% 65%)";
  const roadAt = f === "n" ? { x: fp.x + fp.w / 2, y: fp.y - px * 16, rot: 0 } : f === "s" ? { x: fp.x + fp.w / 2, y: fp.y + fp.h + px * 26, rot: 0 }
    : f === "w" ? { x: fp.x - px * 16, y: fp.y + fp.h / 2, rot: -90 } : f === "e" ? { x: fp.x + fp.w + px * 16, y: fp.y + fp.h / 2, rot: 90 } : null;
  let arrow: React.ReactNode = null;
  if (e && g) {
    const [ox, oy] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[e.side];
    const mx = (g.x1 + g.x2) / 2, my = (g.y1 + g.y2) / 2, L = px * 46, hd = px * 9;
    const sx = mx + ox * L, sy = my + oy * L, qx = -oy, qy = ox;
    arrow = (
      <g data-testid="entrance-mark" stroke={red} fill="none" strokeWidth={2.4} vectorEffect="non-scaling-stroke">
        <line x1={sx} y1={sy} x2={mx} y2={my} vectorEffect="non-scaling-stroke" />
        <polyline points={`${mx + ox * hd + qx * hd * 0.7},${my + oy * hd + qy * hd * 0.7} ${mx},${my} ${mx + ox * hd - qx * hd * 0.7},${my + oy * hd - qy * hd * 0.7}`} vectorEffect="non-scaling-stroke" />
        <text x={sx + ox * px * 6} y={sy + oy * px * 6 + (oy > 0 ? px * 10 : oy === 0 ? px * 4 : 0)} textAnchor={ox > 0 ? "start" : ox < 0 ? "end" : "middle"} fontSize={px * 12} fontWeight={700} fill={red} stroke="hsl(240 14% 5%)" strokeWidth={px * 3} paintOrder="stroke">Entrance</text>
      </g>
    );
  }
  return (
    <g pointerEvents="none">
      {roadAt && <text data-testid="road-mark" transform={`translate(${roadAt.x} ${roadAt.y}) rotate(${roadAt.rot})`} textAnchor="middle" fontSize={px * 11} letterSpacing={px * 3} fill="hsl(240 6% 65%)">ROAD</text>}
      {arrow}
    </g>
  );
}

function nearestEdge(r: Room, p: { x: number; y: number }): { room: Room; side: Side } {
  const d: [Side, number][] = [["n", p.y - r.y], ["s", r.y + r.h - p.y], ["w", p.x - r.x], ["e", r.x + r.w - p.x]];
  return { room: r, side: d.sort((a, b) => a[1] - b[1])[0][0] };
}

function DimensionLines({ r, px, onEdit }: { r: Room; px: number; onEdit?: (roomId: string, dim: "w" | "h") => void }) {
  const off = px * 24, fs = px * 12, c = "hsl(186 78% 62%)";
  return (
    <g style={{ fontFamily: "var(--font-geist-mono)" }}>
      <g pointerEvents="none">
        <line x1={r.x} y1={r.y - off} x2={r.x + r.w} y2={r.y - off} stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={r.x} y1={r.y - off - px * 5} x2={r.x} y2={r.y - off + px * 5} stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={r.x + r.w} y1={r.y - off - px * 5} x2={r.x + r.w} y2={r.y - off + px * 5} stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={r.x + r.w + off} y1={r.y} x2={r.x + r.w + off} y2={r.y + r.h} stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={r.x + r.w + off - px * 5} y1={r.y} x2={r.x + r.w + off + px * 5} y2={r.y} stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={r.x + r.w + off - px * 5} y1={r.y + r.h} x2={r.x + r.w + off + px * 5} y2={r.y + r.h} stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </g>
      <text data-testid="dim-w" x={r.x + r.w / 2} y={r.y - off - px * 5} textAnchor="middle" fontSize={fs} fill={c} className={onEdit ? "cursor-pointer underline decoration-dotted" : undefined}
        onPointerDown={(e) => { if (onEdit) { e.stopPropagation(); onEdit(r.id, "w"); } }}>{Math.round(r.w)} mm / {formatFtIn(r.w)}</text>
      <text data-testid="dim-h" x={r.x + r.w + off + px * 6} y={r.y + r.h / 2} fontSize={fs} fill={c} dominantBaseline="middle" className={onEdit ? "cursor-pointer underline decoration-dotted" : undefined}
        onPointerDown={(e) => { if (onEdit) { e.stopPropagation(); onEdit(r.id, "h"); } }}>{Math.round(r.h)} mm / {formatFtIn(r.h)}</text>
    </g>
  );
}

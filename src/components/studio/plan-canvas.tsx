"use client";
import * as React from "react";
import { FURNITURE_CATALOG, uid, type CadData, type Plan, type Room } from "@/lib/plan";
import { floorMaterial, wallColor } from "@/lib/materials";
import { formatFtIn } from "@/lib/units";
import { cn } from "@/lib/utils";

export type Tool = "select" | "room" | "calibrate";

type Props = {
  plan: Plan;
  selectedId?: string | null;
  highlightIds?: string[];
  issueIds?: string[];
  readOnly?: boolean;
  tool?: Tool;
  cadView?: { minX: number; maxX: number; minY: number; maxY: number } | null;
  onSelect?: (id: string | null) => void;
  onDragStart?: () => void;
  onDrag?: (fn: (p: Plan) => Plan) => void;
  onDragEnd?: () => void;
  onRoomDrawn?: (r: Room) => void;
  onCalibrate?: (a: { x: number; y: number }, b: { x: number; y: number }) => void;
  className?: string;
};

const SNAP = 50; // mm
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function cadPaths(cad: CadData) {
  const byLayer = new Map<number, string[]>();
  for (let i = 0; i < cad.segs.length; i += 5) {
    const l = cad.segs[i + 4];
    if (!byLayer.has(l)) byLayer.set(l, []);
    byLayer.get(l)!.push(`M${cad.segs[i]} ${cad.segs[i + 1]}L${cad.segs[i + 2]} ${cad.segs[i + 3]}`);
  }
  return [...byLayer.entries()].map(([l, d]) => ({ layer: l, d: d.join("") }));
}

export function PlanCanvas({
  plan, selectedId, highlightIds = [], issueIds = [], readOnly, tool = "select", cadView,
  onSelect, onDragStart, onDrag, onDragEnd, onRoomDrawn, onCalibrate, className,
}: Props) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const fit = React.useCallback(() => {
    const b = cadView ?? { minX: 0, minY: 0, maxX: plan.width, maxY: plan.height };
    const w = b.maxX - b.minX, h = b.maxY - b.minY, m = Math.max(w, h) * 0.08;
    return { x: b.minX - m, y: b.minY - m, w: w + 2 * m, h: h + 2 * m };
  }, [plan.width, plan.height, cadView]);
  const [vb, setVb] = React.useState(fit);
  React.useEffect(() => setVb(fit()), [fit]);

  const paths = React.useMemo(() => (plan.cad ? cadPaths(plan.cad) : []), [plan.cad]);
  const drag = React.useRef<
    | { kind: "pan"; sx: number; sy: number; vb: typeof vb }
    | { kind: "furn"; id: string; ox: number; oy: number }
    | { kind: "draw"; x0: number; y0: number }
    | null
  >(null);
  const [draft, setDraft] = React.useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [calA, setCalA] = React.useState<{ x: number; y: number } | null>(null);

  const toPlan = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };

  const onWheel = (e: React.WheelEvent) => {
    const p = toPlan(e);
    const k = Math.exp(Math.sign(e.deltaY) * 0.12);
    setVb((v) => {
      const w = Math.min(Math.max(v.w * k, 500), fit().w * 4);
      const r = w / v.w;
      return { x: p.x - (p.x - v.x) * r, y: p.y - (p.y - v.y) * r, w, h: v.h * r };
    });
  };

  const down = (e: React.PointerEvent, target?: { furnId?: string; roomId?: string }) => {
    const p = toPlan(e);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    if (tool === "calibrate" && !readOnly) {
      e.stopPropagation();
      if (!calA) setCalA(p); else { onCalibrate?.(calA, p); setCalA(null); }
      return;
    }
    if (tool === "room" && !readOnly) {
      e.stopPropagation();
      drag.current = { kind: "draw", x0: snap(p.x), y0: snap(p.y) };
      setDraft({ x: snap(p.x), y: snap(p.y), w: 0, h: 0 });
      return;
    }
    if (target?.furnId && !readOnly) {
      e.stopPropagation();
      const f = plan.furniture.find((x) => x.id === target.furnId)!;
      drag.current = { kind: "furn", id: f.id, ox: p.x - f.x, oy: p.y - f.y };
      onSelect?.(f.id);
      onDragStart?.();
      return;
    }
    if (target?.roomId) { e.stopPropagation(); onSelect?.(target.roomId); }
    else onSelect?.(null);
    drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vb };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (d.kind === "pan") {
      const svg = svgRef.current!; const scale = d.vb.w / svg.clientWidth;
      setVb({ ...d.vb, x: d.vb.x - (e.clientX - d.sx) * scale, y: d.vb.y - (e.clientY - d.sy) * scale });
    } else if (d.kind === "furn") {
      const p = toPlan(e);
      onDrag?.((pl) => {
        const f = pl.furniture.find((x) => x.id === d.id); if (!f) return pl;
        let nx = snap(p.x - d.ox), ny = snap(p.y - d.oy);
        const r = pl.rooms.find((x) => x.id === f.roomId);
        if (r) { nx = Math.min(Math.max(nx, r.x), r.x + r.w - f.w); ny = Math.min(Math.max(ny, r.y), r.y + r.h - f.h); }
        f.x = nx; f.y = ny; return pl;
      });
    } else if (d.kind === "draw") {
      const p = toPlan(e);
      const x1 = snap(p.x), y1 = snap(p.y);
      setDraft({ x: Math.min(d.x0, x1), y: Math.min(d.y0, y1), w: Math.abs(x1 - d.x0), h: Math.abs(y1 - d.y0) });
    }
  };

  const up = () => {
    const d = drag.current; drag.current = null;
    if (d?.kind === "furn") onDragEnd?.();
    if (d?.kind === "draw" && draft) {
      if (draft.w >= 600 && draft.h >= 600)
        onRoomDrawn?.({ id: uid("r"), name: `Room ${plan.rooms.length + 1}`, kind: "other", ...draft, floor: "vitrified-tile", wallColor: "warm-white" });
      setDraft(null);
    }
  };

  const px = vb.w / 1000; // ~1 screen px at 1000px width, used for stroke/text sizing
  const sel = plan.rooms.find((r) => r.id === selectedId);

  return (
    <svg
      ref={svgRef}
      data-testid="plan-canvas"
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      className={cn("h-full w-full touch-none select-none", tool !== "select" ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing", className)}
      onWheel={onWheel}
      onPointerDown={(e) => down(e)}
      onPointerMove={move}
      onPointerUp={up}
      onPointerLeave={up}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <pattern id="grid" width={1000} height={1000} patternUnits="userSpaceOnUse">
          <path d="M1000 0H0V1000" fill="none" stroke="hsl(240 8% 16%)" strokeWidth={px} />
        </pattern>
      </defs>
      <rect x={vb.x - vb.w} y={vb.y - vb.h} width={vb.w * 3} height={vb.h * 3} fill="url(#grid)" />

      {plan.underlay && (
        <image href={plan.underlay.src} x={plan.underlay.x} y={plan.underlay.y} width={plan.underlay.w} height={plan.underlay.h} opacity={plan.underlay.opacity} preserveAspectRatio="none" />
      )}

      {plan.cad && (
        <g>
          {paths.map(({ layer, d }) => {
            const L = plan.cad!.layers[layer];
            if (!L?.visible) return null;
            return <path key={layer} d={d} fill="none" stroke={L.isWall ? "hsl(240 10% 92%)" : "hsl(254 70% 70% / 0.75)"} strokeWidth={L.isWall ? 1.6 : 0.9} vectorEffect="non-scaling-stroke" />;
          })}
          {plan.cad.texts.map((t, i) => (
            <text key={i} x={t.x} y={t.y} fontSize={Math.max(t.h, px * 9)} fill="hsl(186 78% 60%)" style={{ fontFamily: "var(--font-geist-sans)" }}>{t.text}</text>
          ))}
        </g>
      )}

      {plan.rooms.map((r) => {
        const isSel = r.id === selectedId;
        const hl = highlightIds.includes(r.id);
        const bad = issueIds.includes(r.id);
        const floor = floorMaterial(r.floor);
        return (
          <g key={r.id} data-room={r.id} onPointerDown={(e) => down(e, { roomId: r.id })} className="cursor-pointer">
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={floor.hex} fillOpacity={plan.underlay ? 0.25 : 0.5} />
            <rect
              x={r.x + 40} y={r.y + 40} width={Math.max(r.w - 80, 0)} height={Math.max(r.h - 80, 0)}
              fill="none" stroke={wallColor(r.wallColor).hex} strokeWidth={80} strokeOpacity={0.95}
            />
            <rect
              x={r.x} y={r.y} width={r.w} height={r.h} fill="none"
              stroke={bad ? "hsl(0 80% 60%)" : hl ? "hsl(330 90% 65%)" : isSel ? "hsl(254 89% 72%)" : "hsl(240 8% 45%)"}
              strokeWidth={isSel || hl || bad ? 2.5 : 1} vectorEffect="non-scaling-stroke"
              className={hl ? "animate-pulse" : undefined}
            />
          </g>
        );
      })}

      {plan.furniture.map((f) => {
        const c = FURNITURE_CATALOG[f.kind];
        const isSel = f.id === selectedId;
        const hl = highlightIds.includes(f.id);
        return (
          <g key={f.id} data-furniture={f.kind} onPointerDown={(e) => down(e, { furnId: f.id })} className={readOnly ? undefined : "cursor-move"}>
            <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={60} fill={c.color} fillOpacity={0.85}
              stroke={hl ? "hsl(330 90% 65%)" : isSel ? "hsl(254 89% 72%)" : "hsl(240 14% 5%)"} strokeWidth={isSel || hl ? 2.5 : 1} vectorEffect="non-scaling-stroke" />
            {f.kind === "bed" || f.kind === "single-bed" ? (
              <rect x={f.x + 100} y={f.y + 100} width={f.w - 200} height={Math.min(450, f.h / 4)} rx={60} fill="hsl(0 0% 96%)" opacity={0.8} pointerEvents="none" />
            ) : null}
            {f.w > 700 && <text x={f.x + f.w / 2} y={f.y + f.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(f.w / 7, 160)} fill="hsl(240 14% 8%)" pointerEvents="none">{c.name.split(" (")[0]}</text>}
          </g>
        );
      })}

      {/* room labels sit above furniture so names and sizes stay readable */}
            {plan.rooms.map((r) => r.w > 1200 && r.h > 900 && (
              <g key={`l-${r.id}`} pointerEvents="none" style={{ fontFamily: "var(--font-geist-sans)" }}>
                <text x={r.x + r.w / 2} y={r.y + r.h / 2 - Math.min(r.h * 0.06, 160)} textAnchor="middle" fontSize={Math.min(Math.max(px * 12, 150), r.w / 8, 320)} fontWeight={600} fill="hsl(240 10% 96%)" stroke="hsl(240 14% 5%)" strokeWidth={Math.min(Math.max(px * 3, 30), 60)} paintOrder="stroke">
                  {r.name}
                </text>
                <text x={r.x + r.w / 2} y={r.y + r.h / 2 + Math.min(r.h * 0.1, 260)} textAnchor="middle" fontSize={Math.min(Math.max(px * 10, 120), r.w / 10, 240)} fill="hsl(186 78% 62%)" stroke="hsl(240 14% 5%)" strokeWidth={Math.min(Math.max(px * 3, 25), 50)} paintOrder="stroke" style={{ fontFamily: "var(--font-geist-mono)" }}>
                  {formatFtIn(r.w)} × {formatFtIn(r.h)}
                </text>
              </g>
            ))}
      {sel && <DimensionLines r={sel} px={px} />}

      {draft && (
        <g pointerEvents="none">
          <rect x={draft.x} y={draft.y} width={draft.w} height={draft.h} fill="hsl(254 89% 68% / 0.15)" stroke="hsl(254 89% 72%)" strokeDasharray={`${px * 6} ${px * 4}`} strokeWidth={2 * px} />
          <text x={draft.x + draft.w / 2} y={draft.y - px * 10} textAnchor="middle" fontSize={px * 13} fill="hsl(186 78% 62%)">{formatFtIn(draft.w)} × {formatFtIn(draft.h)}</text>
        </g>
      )}
      {calA && <circle cx={calA.x} cy={calA.y} r={px * 6} fill="hsl(330 90% 65%)" />}
    </svg>
  );
}

function DimensionLines({ r, px }: { r: Room; px: number }) {
  const off = px * 22;
  const fs = px * 12;
  const c = "hsl(186 78% 62%)";
  return (
    <g pointerEvents="none" style={{ fontFamily: "var(--font-geist-mono)" }}>
      <line x1={r.x} y1={r.y - off} x2={r.x + r.w} y2={r.y - off} stroke={c} strokeWidth={px} />
      <line x1={r.x} y1={r.y - off - px * 5} x2={r.x} y2={r.y - off + px * 5} stroke={c} strokeWidth={px} />
      <line x1={r.x + r.w} y1={r.y - off - px * 5} x2={r.x + r.w} y2={r.y - off + px * 5} stroke={c} strokeWidth={px} />
      <text x={r.x + r.w / 2} y={r.y - off - px * 5} textAnchor="middle" fontSize={fs} fill={c}>{Math.round(r.w)} mm / {formatFtIn(r.w)}</text>
      <line x1={r.x + r.w + off} y1={r.y} x2={r.x + r.w + off} y2={r.y + r.h} stroke={c} strokeWidth={px} />
      <line x1={r.x + r.w + off - px * 5} y1={r.y} x2={r.x + r.w + off + px * 5} y2={r.y} stroke={c} strokeWidth={px} />
      <line x1={r.x + r.w + off - px * 5} y1={r.y + r.h} x2={r.x + r.w + off + px * 5} y2={r.y + r.h} stroke={c} strokeWidth={px} />
      <text x={r.x + r.w + off + px * 6} y={r.y + r.h / 2} fontSize={fs} fill={c} dominantBaseline="middle">{Math.round(r.h)} mm / {formatFtIn(r.h)}</text>
    </g>
  );
}

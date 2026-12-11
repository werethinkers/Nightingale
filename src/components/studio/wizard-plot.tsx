"use client";
// Drawn diagrams for the New design questions: the plot from above with its neighbours, road,
// setbacks and a compass (the "Is this correct?" screen in the client's mockup), and a stacked
// building to pick the number of floors. Plain SVG drawn to the plot's own proportions.
import * as React from "react";
import { compass, setbacks, SIDE_NAME, type Neighbour, type Rear, type Requirements } from "@/lib/requirements";
import { MAX_FLOORS } from "@/lib/generator";
import { MM_PER_FT } from "@/lib/units";
import type { Side } from "@/lib/plan";
import { cn } from "@/lib/utils";

const FILL: Record<Rear, string> = { house: "#4B3F6B", open: "transparent", road: "#3A3A44", garden: "#2F5E3C" };
const LABEL: Record<Rear, string> = { house: "House", open: "Open land", road: "Road", garden: "Garden" };
const ft = (mm: number) => `${Math.round(mm / MM_PER_FT)} ft`;

type Edge = "left" | "right" | "rear";

function Block({ x, y, w, h, kind, edge, dir, onCycle }: { x: number; y: number; w: number; h: number; kind: Rear; edge: Edge; dir: Side; onCycle?: (e: Edge) => void }) {
  if (w < 6 || h < 6) return null;
  const cx = x + w / 2, cy = y + h / 2;
  const act = onCycle ? {
    role: "button", tabIndex: 0, "aria-label": `${edge === "rear" ? "Rear" : edge === "left" ? "Left side" : "Right side"}: ${LABEL[kind]}. Tap to change.`,
    onClick: () => onCycle(edge), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCycle(edge); } },
    className: "cursor-pointer outline-none focus-visible:[&>rect]:stroke-primary",
  } : {};
  const vertical = h > w * 1.4;
  return (
    <g data-testid={`map-${edge}`} data-kind={kind} {...act}>
      <rect x={x} y={y} width={w} height={h} rx={4} fill={FILL[kind]} stroke={kind === "open" ? "#7C6F9C" : "#5C4F80"} strokeDasharray={kind === "open" ? "4 3" : undefined} />
      {kind === "house" && <path d={`M${cx - 9} ${cy - 6} l9 -7 l9 7 v10 h-18 z`} fill="#6E5F98" />}
      {kind === "garden" && <g fill="#5FA36B"><circle cx={cx - 6} cy={cy - 6} r={4} /><circle cx={cx + 5} cy={cy - 8} r={5} /></g>}
      {kind === "road" && <line x1={vertical ? cx : x + 4} y1={vertical ? y + 4 : cy} x2={vertical ? cx : x + w - 4} y2={vertical ? y + h - 4 : cy} stroke="#BDBDC8" strokeDasharray="6 5" strokeWidth={1.2} />}
      <text x={cx} y={kind === "house" || kind === "garden" ? cy + 16 : cy + 3} textAnchor="middle" fontSize={8.5} className="fill-muted-foreground"
        transform={vertical && kind !== "house" && kind !== "garden" ? `rotate(-90 ${cx} ${cy})` : undefined}>{LABEL[kind]} · {dir.toUpperCase()}</text>
    </g>
  );
}

/** The plot from above, road at the bottom. Neighbour blocks can be tapped to change them. */
export function PlotMap({ r, onCycle, className }: { r: Pick<Requirements, "plotW" | "plotD" | "facing" | "left" | "right" | "rear">; onCycle?: (e: Edge) => void; className?: string }) {
  const W = 320, H = 250, top = 40, bottom = 202;
  const scale = Math.min(170 / r.plotW, (bottom - top) / r.plotD);
  const pw = r.plotW * scale, pd = r.plotD * scale;
  const px = W / 2 - pw / 2, py = bottom - pd;
  const sb = setbacks(r);
  const sw = sb.sideSetback * scale, rw = sb.rearSetback * scale;
  const c = compass(r.facing);
  // the screen direction of north: up is the rear, right is the plot's right side, down is the road
  const screen: Record<"rear" | "right" | "front" | "left", number> = { rear: 0, right: 90, front: 180, left: 270 };
  const north = (Object.keys(screen) as (keyof typeof screen)[]).find((k) => c[k] === "n") ?? "rear";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("w-full", className)} role="img" aria-label={`Plot ${ft(r.plotW)} by ${ft(r.plotD)}, road on the ${SIDE_NAME[c.front]} side`} data-testid="plot-map">
      {/* road */}
      <rect x={0} y={bottom + 8} width={W} height={H - bottom - 8} fill="#2E2E36" />
      <line x1={8} y1={(bottom + 8 + H) / 2} x2={W - 8} y2={(bottom + 8 + H) / 2} stroke="#8E8E9A" strokeDasharray="10 8" />
      <text x={W / 2} y={H - 8} textAnchor="middle" fontSize={9} className="fill-muted-foreground">Road (front) · {SIDE_NAME[c.front]}</text>
      {/* neighbours */}
      <Block x={6} y={py} w={px - 12} h={pd} kind={r.left} edge="left" dir={c.left} onCycle={onCycle} />
      <Block x={px + pw + 6} y={py} w={W - (px + pw) - 12} h={pd} kind={r.right} edge="right" dir={c.right} onCycle={onCycle} />
      <Block x={px} y={6} w={pw} h={py - 12} kind={r.rear} edge="rear" dir={c.rear} onCycle={onCycle} />
      {/* plot, setbacks, buildable area */}
      <rect x={px} y={py} width={pw} height={pd} fill="#E9E4F5" opacity={0.08} stroke="#C9B6E4" strokeWidth={1.5} />
      {sw > 0 && <><rect x={px} y={py} width={sw} height={pd} fill="#C9B6E4" opacity={0.14} /><rect x={px + pw - sw} y={py} width={sw} height={pd} fill="#C9B6E4" opacity={0.14} /></>}
      <rect x={px} y={py} width={pw} height={rw} fill="#C9B6E4" opacity={0.14} />
      <rect x={px + sw} y={py + rw} width={pw - 2 * sw} height={pd - rw} fill="hsl(330 80% 60%)" opacity={0.18} stroke="hsl(330 80% 65%)" strokeDasharray="3 2" />
      <text x={W / 2} y={py + rw + (pd - rw) / 2} textAnchor="middle" fontSize={10} className="fill-foreground font-medium">Your plot</text>
      <text x={W / 2} y={py + rw + (pd - rw) / 2 + 12} textAnchor="middle" fontSize={8} className="fill-muted-foreground">buildable area shaded</text>
      {/* dimensions */}
      <text x={W / 2} y={bottom - 5} textAnchor="middle" fontSize={9} className="fill-foreground" data-testid="map-frontage">{ft(r.plotW)}</text>
      <text x={px + pw - 6} y={py + pd / 2} textAnchor="middle" fontSize={9} className="fill-foreground" transform={`rotate(-90 ${px + pw - 6} ${py + pd / 2})`} data-testid="map-depth">{ft(r.plotD)}</text>
      {/* compass */}
      <g transform="translate(28 24)" data-testid="map-compass" data-north={north}>
        <circle r={15} fill="#1E1830" stroke="#5C4F80" />
        <g transform={`rotate(${screen[north]})`}>
          <path d="M0 -12 L4 0 L0 -3 L-4 0 Z" fill="hsl(330 80% 62%)" />
          <path d="M0 12 L4 0 L0 3 L-4 0 Z" fill="#6E5F98" />
          <text y={-16} textAnchor="middle" fontSize={8} className="fill-foreground font-semibold" transform="translate(0 -1)">N</text>
        </g>
      </g>
    </svg>
  );
}

export const cycleNeighbour = (edge: Edge, cur: Rear): Rear => {
  const order: Rear[] = edge === "rear" ? ["house", "open", "garden", "road"] : ["house", "open", "road"];
  return order[(order.indexOf(cur) + 1) % order.length] as Neighbour | Rear;
};

/** A stacked building; tapping a floor sets how many floors there are. */
export function Building({ floors, lift, stilt, onFloors }: { floors: number; lift: boolean; stilt: boolean; onFloors: (n: number) => void }) {
  const H = 26, base = 160, x = 50, w = 110;
  return (
    <svg viewBox="0 0 210 180" className="mx-auto h-44 w-auto" role="group" aria-label="Floors" data-testid="building">
      <rect x={0} y={base} width={210} height={4} fill="#3B3052" />
      {Array.from({ length: MAX_FLOORS }, (_, i) => {
        const y = base - (i + 1) * H, on = i < floors;
        const label = i === 0 ? "Ground" : `Floor ${i}`;
        return (
          <g key={i} role="button" tabIndex={0} aria-label={`${on ? "" : "Add up to "}${label}`} aria-pressed={on} data-testid={`floor-slot-${i + 1}`}
            onClick={() => onFloors(i + 1)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onFloors(i + 1); } }} className="cursor-pointer outline-none">
            <rect x={x} y={y + 1} width={w} height={H - 2} rx={2} fill={on ? "#4B3F6B" : "transparent"} stroke={on ? "#8E73C2" : "#4A3D66"} strokeDasharray={on ? undefined : "4 3"} />
            {on && (i === 0 && stilt
              ? [0, 1, 2, 3].map((k) => <rect key={k} x={x + 6 + k * 32} y={y + 4} width={5} height={H - 6} fill="#6E5F98" />)
              : [0, 1, 2, 3].map((k) => <rect key={k} x={x + 10 + k * 25} y={y + 7} width={14} height={10} rx={1} fill={i === 0 && k === 1 ? "#7A5236" : "#F4D9A6"} opacity={i === 0 && k === 1 ? 1 : 0.75} />))}
            {on && lift && <rect x={x + w - 12} y={y + 3} width={8} height={H - 6} fill="#9AA3AE" opacity={0.7} />}
            <text x={x - 6} y={y + H / 2 + 3} textAnchor="end" fontSize={9} className={on ? "fill-foreground" : "fill-muted-foreground"}>{i === 0 ? "G" : `G+${i}`}</text>
          </g>
        );
      })}
      <path d={`M${x - 6} ${base - floors * H} L${x + w / 2} ${base - floors * H - 12} L${x + w + 6} ${base - floors * H} Z`} fill="#6E5F98" />
    </svg>
  );
}

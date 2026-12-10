"use client";
// A small read-only render of the real generated plan (not a mock-up): room rectangles straight from
// generateHome()'s output, colour-coded by room kind. Deliberately separate from the full studio
// PlanCanvas (which is mouse/tool-driven) — this is just a preview for the results screen.
import * as React from "react";
import type { Plan, Room } from "@/lib/plan";
import { isOutdoor } from "@/lib/plan";

const KIND_FILL: Record<string, string> = {
  living: "hsl(254 60% 28%)", dining: "hsl(254 50% 24%)", kitchen: "hsl(28 55% 26%)", bedroom: "hsl(220 30% 22%)",
  toilet: "hsl(195 35% 24%)", puja: "hsl(38 70% 30%)", study: "hsl(170 30% 22%)", store: "hsl(240 8% 20%)",
  utility: "hsl(195 25% 22%)", stair: "hsl(240 8% 24%)", passage: "hsl(240 8% 15%)",
  porch: "hsl(240 10% 18%)", sitout: "hsl(120 20% 20%)", garden: "hsl(120 30% 18%)", balcony: "hsl(200 25% 20%)",
};
const kindFill = (k: string) => KIND_FILL[k] ?? "hsl(240 8% 20%)";

export function PlanPreview({ plan, className }: { plan: Plan; className?: string }) {
  const fp = plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height };
  const pad = Math.max(fp.w, fp.h) * 0.04;
  const vb = `${fp.x - pad} ${fp.y - pad} ${fp.w + pad * 2} ${fp.h + pad * 2}`;
  return (
    <svg viewBox={vb} className={className} role="img" aria-label={plan.name}>
      <rect x={fp.x - pad} y={fp.y - pad} width={fp.w + pad * 2} height={fp.h + pad * 2} fill="hsl(240 14% 7%)" />
      {plan.rooms.map((r: Room) => (
        <g key={r.id}>
          <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={kindFill(r.kind)} fillOpacity={isOutdoor(r) ? 0.5 : 0.9} stroke="hsl(240 8% 30%)" strokeWidth={Math.max(fp.w, fp.h) * 0.0015} />
          {r.w > fp.w * 0.07 && r.h > fp.h * 0.05 && (
            <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="middle"
              fontSize={Math.min(r.w, r.h) * 0.14} fill="hsl(240 10% 85%)" opacity={0.85}>
              {r.name.replace(/ \(.*\)/, "")}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

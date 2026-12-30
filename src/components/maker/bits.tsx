"use client";
import * as React from "react";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { draw } from "@/lib/maker/lines";
import { make, type Params } from "@/lib/maker/model";
import { templateFor } from "@/lib/maker/templates";
import type { Check } from "@/lib/maker/checks";

/** A small line drawing of the real piece, from the same engine as the shop drawings. */
export const Thumb = React.memo(function Thumb({ id, params }: { id: string; params?: Params }) {
  const g = React.useMemo(() => { const d = make(templateFor(id, params ?? {})!, params), v = draw(d, "iso", { parts: d.parts.filter((q) => !q.inner).map((q) => (q.at.length > 12 ? { ...q, at: q.at.filter((_, i) => i % 4 === 0) } : q)) }), { x0, x1, y0, y1 } = v.box, p = (x1 - x0) * 0.03; return { box: `${x0 - p} ${-y1 - p} ${x1 - x0 + 2 * p} ${y1 - y0 + 2 * p}`, d: v.lines.map((l) => `M${l.pts.map((q) => `${q[0].toFixed(0)} ${(-q[1]).toFixed(0)}`).join("L")}`).join("") }; }, [id, params]);
  return <svg viewBox={g.box} aria-hidden="true" preserveAspectRatio="xMidYMid meet"><path d={g.d} fill="none" stroke="#5B4A3A" strokeWidth="1.3" vectorEffect="non-scaling-stroke" strokeLinecap="round" /></svg>;
});
export const Mark = ({ state }: { state: Check["state"] }) => (state === "ok" ? <CircleCheck /> : state === "advice" ? <CircleAlert /> : <CircleX />);
export const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

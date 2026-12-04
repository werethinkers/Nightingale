"use client";
import * as React from "react";
import { PlanCanvas } from "@/components/studio/plan-canvas";
import { sampleImagePlan, costBreakdown } from "@/lib/plan";
import { formatINR } from "@/lib/units";
import { Mic } from "lucide-react";

const SCRIPT: { say: string; room: string; color: string; chip: string }[] = [
  { say: "Paint the living room sage green", room: "Living", color: "sage-green", chip: "Living.wall = Sage Green" },
  { say: "Kitchen ki deewar terracotta kar do", room: "Kitchen", color: "terracotta", chip: "Kitchen.wall = Terracotta" },
  { say: "Master bedroom ko powder blue karo", room: "Master Bedroom", color: "powder-blue", chip: "Master Bedroom.wall = Powder Blue" },
];

/** Live, read-only plan in the hero: replays a few voice commands on the real sample plan. */
export function HeroPreview() {
  const [base, setBase] = React.useState<ReturnType<typeof sampleImagePlan> | null>(null);
  React.useEffect(() => setBase(sampleImagePlan()), []); // ids use Date.now(), so build on the client
  const [step, setStep] = React.useState(-1);
  React.useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % (SCRIPT.length + 1)), 2600);
    return () => clearInterval(t);
  }, []);
  const plan = React.useMemo(() => {
    if (!base) return null;
    const p = structuredClone(base);
    for (let i = 0; i <= step && i < SCRIPT.length; i++) {
      const r = p.rooms.find((x) => x.name === SCRIPT[i].room);
      if (r) r.wallColor = SCRIPT[i].color;
    }
    return p;
  }, [base, step]);
  if (!plan) return <div className="aspect-[16/10] w-full animate-pulse rounded-xl bg-muted/40" data-testid="hero-preview" />;
  const cur = step >= 0 && step < SCRIPT.length ? SCRIPT[step] : null;
  const hi = cur ? plan.rooms.filter((r) => r.name === cur.room).map((r) => r.id) : [];
  const cost = costBreakdown(plan);
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-background" data-testid="hero-preview">
      <PlanCanvas plan={plan} readOnly highlightIds={hi} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2">
        <div className="rounded-xl border border-border bg-card/90 px-3 py-2 text-xs shadow-xl backdrop-blur">
          <p className="flex items-center gap-2 text-foreground"><Mic className="size-3.5 text-pink-400" />{cur ? `“${cur.say}”` : "Say a command…"}</p>
          {cur && <code className="mt-1 inline-block rounded border border-border px-1.5 py-0.5 font-mono text-[11px] text-accent">{cur.chip}</code>}
        </div>
        <div className="rounded-xl border border-primary/30 bg-card/90 px-3 py-2 text-right font-mono text-[11px] shadow-xl backdrop-blur">
          <span className="block text-muted-foreground">Finishing estimate</span>
          <span className="text-foreground">{formatINR(cost.low)} – {formatINR(cost.high)}</span>
        </div>
      </div>
    </div>
  );
}

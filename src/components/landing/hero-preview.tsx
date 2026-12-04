"use client";
import * as React from "react";
import { Mic } from "lucide-react";
import { PlanCanvas } from "@/components/studio/plan-canvas";
import { sampleImagePlan, type Plan } from "@/lib/plan";
import { parseCommand } from "@/lib/voice";
import { costPlan, formatINR } from "@/lib/cost";

// These go through the real voice parser on the real sample plan, the same as in the studio.
const SCRIPT = [
  "Paint the living room sage green",
  "Kitchen ki deewar terracotta kar do",
  "Make the living room 2 feet smaller",
  "Move the sofa to the north wall",
];

/** Live, read-only plan in the hero: replays voice commands and shows the cost change. */
export function HeroPreview() {
  const [frames, setFrames] = React.useState<{ plan: Plan; say: string; chips: string[]; hl: string[] }[] | null>(null);
  React.useEffect(() => {
    // ids use Date.now(), so build on the client
    let plan = sampleImagePlan();
    const out = [{ plan, say: "", chips: [] as string[], hl: [] as string[] }];
    for (const say of SCRIPT) {
      const r = parseCommand(say, { plan });
      if (r.ok) { plan = r.plan; out.push({ plan, say, chips: r.chips, hl: r.edits.flatMap((e) => (e.kind === "plan" ? e.highlight : [])) }); }
    }
    setFrames(out);
  }, []);
  const [step, setStep] = React.useState(0);
  React.useEffect(() => { const t = setInterval(() => setStep((s) => s + 1), 2800); return () => clearInterval(t); }, []);
  if (!frames) return <div className="aspect-[16/10] w-full animate-pulse rounded-xl bg-muted/40" data-testid="hero-preview" />;
  const f = frames[step % frames.length];
  const cost = costPlan(f.plan).total;
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-background" data-testid="hero-preview">
      <PlanCanvas plan={f.plan} readOnly highlightIds={f.hl} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2">
        <div className="rounded-xl border border-border bg-card/90 px-3 py-2 text-xs shadow-xl backdrop-blur">
          <p className="flex items-center gap-2 text-foreground"><Mic className="size-3.5 text-pink-400" />{f.say ? `“${f.say}”` : "Say a command…"}</p>
          {f.chips.map((c) => <code key={c} className="mr-1 mt-1 inline-block rounded border border-pink-500/30 px-1.5 py-0.5 font-mono text-[11px] text-pink-200">{c}</code>)}
        </div>
        <div className="rounded-xl border border-primary/30 bg-card/90 px-3 py-2 text-right font-mono text-[11px] shadow-xl backdrop-blur">
          <span className="block text-muted-foreground">Live estimate incl. GST</span>
          <span className="text-foreground">{formatINR(cost)}</span>
        </div>
      </div>
    </div>
  );
}

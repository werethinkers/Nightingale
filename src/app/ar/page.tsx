"use client";
// AR: WebXR immersive-ar on supported phones (Android Chrome) places the plan on the floor at
// real scale; everywhere else a 360° walk-through of the same plan is shown instead.
import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { loadLocal } from "@/lib/store";
import { sampleImagePlan, type Plan } from "@/lib/plan";

const Plan3D = dynamic(() => import("@/components/studio/plan-3d"), { ssr: false });
const ARScene = dynamic(() => import("@/components/studio/ar-scene"), { ssr: false });

export default function ARPage() {
  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [xr, setXr] = React.useState<boolean | null>(null);
  const [mode, setMode] = React.useState<"360" | "ar">("360");
  React.useEffect(() => {
    loadLocal().then((p) => setPlan(p ?? sampleImagePlan()));
    const nx = (navigator as Navigator & { xr?: { isSessionSupported: (m: string) => Promise<boolean> } }).xr;
    if (nx) nx.isSessionSupported("immersive-ar").then(setXr).catch(() => setXr(false)); else setXr(false);
  }, []);
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> Nightingale</Link>
        <span className="truncate text-sm text-muted-foreground">{plan?.name} · AR</span>
        <Button size="sm" variant="outline" className="ml-auto" asChild><Link href="/studio">Back to studio</Link></Button>
      </header>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs" data-testid="ar-status">
        {xr === null ? "Checking AR support…" : xr ? <>This device supports AR. <Button size="sm" onClick={() => setMode("ar")} data-testid="ar-start">Place in my room</Button></> : <>AR needs Chrome on an ARCore Android phone. Showing the 360° walk-through instead: drag to look around.</>}
      </div>
      <main className="relative flex-1" data-testid="ar-view">
        {plan && (mode === "ar" && xr ? <ARScene plan={plan} onEnd={() => setMode("360")} /> : <Plan3D plan={plan} mode="walk" />)}
      </main>
    </div>
  );
}

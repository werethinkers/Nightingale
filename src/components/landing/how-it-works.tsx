// From 21st.dev: ln-dev7/how-it-works-01 (copy and icons changed).
import Link from "next/link";
import { ArrowRight, FileUp, Mic, Send } from "lucide-react";
import { Button } from "@/components/ui/button";

const steps = [
  { n: "01", icon: FileUp, title: "Bring your plan", body: "Upload a floor-plan photo and set the scale with two clicks, or drop in the architect's AutoCAD DWG. It opens at true scale in seconds." },
  { n: "02", icon: Mic, title: "Say what you want", body: "“Make the master bedroom floor walnut.” “Kitchen ki deewar terracotta kar do.” You see what was understood before anything changes." },
  { n: "03", icon: Send, title: "Share and decide", body: "Walk through it in 3D, check the live cost, and send a link on WhatsApp. Clients comment without signing up." },
];

export default function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-24 bg-background py-20 sm:py-28">
      <div className="mx-auto max-w-5xl px-6 sm:px-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">How it works</span>
          <h2 className="text-balance font-semibold tracking-tight" style={{ fontSize: "clamp(1.85rem, 4vw, 2.75rem)", letterSpacing: "-0.03em", lineHeight: 1.08 }}>From drawing to decision in three steps</h2>
          <p className="max-w-md text-balance text-sm text-muted-foreground sm:text-base">No software to install. It runs in the browser on a laptop or phone.</p>
        </div>
        <ol className="mt-14 grid gap-6 sm:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm shadow-black/5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-foreground/5 text-foreground"><s.icon className="size-5" /></span>
                <span className="font-mono text-xs font-medium uppercase tracking-widest text-muted-foreground">{s.n}</span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight">{s.title}</h3>
              <p className="text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex justify-center">
          <Button asChild size="lg" className="rounded-full"><Link href="/studio">Try it with a sample plan <ArrowRight /></Link></Button>
        </div>
      </div>
    </section>
  );
}

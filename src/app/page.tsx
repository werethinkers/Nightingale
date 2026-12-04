import Link from "next/link";
import { Box, FileCode2, MessageCircle, Mic, Play, Ruler } from "lucide-react";
import { SiteHeader } from "@/components/landing/site-header";
import { Component as Hero } from "@/components/landing/hero-section";
import { BentoGridWithFeatures, type BentoFeature } from "@/components/landing/bento-grid";
import Stats from "@/components/landing/stats";
import HowItWorks from "@/components/landing/how-it-works";
import Pricing from "@/components/landing/pricing";
import CTA from "@/components/landing/cta";
import Footer from "@/components/landing/footer";
import { HeroPreview } from "@/components/landing/hero-preview";
import { WALL_COLORS, FLOORS } from "@/lib/materials";

const features: BentoFeature[] = [
  {
    id: "voice", title: "Edit by voice, in English or Hindi",
    description: "Every command is matched to real rooms, colours and materials. Unclear requests get a question, not a guess.",
    className: "md:col-span-4 border-b md:border-r border-border",
    content: (
      <div className="mt-4 space-y-2 rounded-xl border border-border bg-background/60 p-4 font-mono text-xs">
        <p className="flex items-center gap-2 font-sans text-sm text-foreground"><Mic className="size-4 text-pink-400" /> “Master bedroom ka farsh walnut kar do”</p>
        <p><span className="rounded border border-border px-1.5 py-0.5 text-accent">Master Bedroom.floor = Walnut Wood</span></p>
        <p className="text-emerald-300">✓ Master Bedroom floor is now Walnut Wood. · Undo</p>
        <p className="pt-2 font-sans text-sm text-foreground">“Paint the bedroom blue”</p>
        <p className="text-amber-200">? Which bedroom? Bedroom 2, Master Bedroom, Bedroom 3.</p>
      </div>
    ),
  },
  {
    id: "dwg", title: "Opens AutoCAD files", description: "DWG and DXF are read in your browser at true millimetre scale. Wall layers become 3D walls.",
    className: "md:col-span-2 border-b border-border",
    content: (
      <ul className="mt-4 space-y-1.5 text-xs">
        {["wall", "Door-Window", "FURNITURE", "STAIRCASE"].map((l, i) => (
          <li key={l} className="flex items-center justify-between rounded-md border border-border bg-background/60 px-2.5 py-1.5 font-mono"><span className="flex items-center gap-2"><FileCode2 className="size-3.5 text-primary" />{l}</span><span className="text-muted-foreground">{[612, 288, 1032, 140][i]} lines</span></li>
        ))}
      </ul>
    ),
  },
  {
    id: "materials", title: "Real materials, real costs", description: "Walls, floors and furniture update the cost estimate instantly, line by line with area × rate.",
    className: "md:col-span-2 md:border-r border-b md:border-b-0 border-border",
    content: (
      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">{WALL_COLORS.slice(0, 12).map((c) => <span key={c.id} title={c.name} className="size-6 rounded-md border border-black/20" style={{ background: c.hex }} />)}</div>
        <div className="flex flex-wrap gap-1.5">{FLOORS.slice(0, 6).map((f) => <span key={f.id} className="rounded-md border border-border px-2 py-0.5 text-[11px]">{f.name}</span>)}</div>
      </div>
    ),
  },
  {
    id: "3d", title: "2D ↔ 3D in one click", description: "The same plan drives both views, so the 3D always matches the drawing.",
    className: "md:col-span-2 md:border-r border-b md:border-b-0 border-border",
    content: <div className="mt-4 grid h-24 place-items-center rounded-xl border border-border bg-[radial-gradient(circle_at_50%_30%,hsl(var(--primary)/0.25),transparent_70%)]"><Box className="size-10 text-primary" /></div>,
  },
  {
    id: "share", title: "Share on WhatsApp", description: "One link shows 2D, 3D and cost. Clients comment without an account.",
    className: "md:col-span-2 border-border",
    content: <div className="mt-4 flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200"><MessageCircle className="size-5" /> “Here&apos;s the design for 3BHK…”</div>,
  },
];

export default function Home() {
  return (
    <div className="relative">
      <SiteHeader />
      <Hero
        badgeText="New: voice commands in Hindi & English"
        title={<>Design your home <span className="bg-gradient-to-r from-primary via-violet-300 to-accent bg-clip-text text-transparent">by talking to it</span></>}
        subtitle="Upload a floor-plan image or an AutoCAD DWG. Change walls, floors and furniture by voice, see it in 3D with a live cost, and share it on WhatsApp."
        primaryAction={{ label: "Open the Studio", href: "/studio" }}
        secondaryAction={{ label: "See how it works", href: "#how", icon: <Play className="size-3.5" /> }}
        footerNote="Free to try · No sign-up · Works in Chrome, Edge and Safari"
        previewContent={<HeroPreview />}
      />
      <Stats />
      <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-10 sm:px-6">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Everything from first sketch to client sign-off</h2>
          <p className="mt-3 text-muted-foreground">One plan drives the 2D drawing, the 3D view and the cost, so they always agree.</p>
        </div>
        <BentoGridWithFeatures features={features} className="bg-card/40" />
        <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground"><Ruler className="size-3.5" /> Sizes are shown in feet-inches and millimetres everywhere.</p>
      </section>
      <HowItWorks />
      <Pricing />
      <CTA />
      <Footer />
      <Link href="/studio" className="sr-only">Open Studio</Link>
    </div>
  );
}

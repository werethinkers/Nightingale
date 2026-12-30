import type React from "react";
import Link from "next/link";
import { Box, FileCode2, MessageCircle, Mic, Play, Ruler } from "lucide-react";
import { SiteHeader } from "@/components/landing/site-header";
import { Component as Hero } from "@/components/landing/hero-section";
import { BentoGridWithFeatures, type BentoFeature } from "@/components/landing/bento-grid";
import Stats from "@/components/landing/stats";
import HowItWorks from "@/components/landing/how-it-works";
import Pricing from "@/components/landing/pricing";
import CTA from "@/components/landing/cta";
import { ReferralCapture } from "@/components/landing/referral-capture";
import Footer from "@/components/landing/footer";
import { HeroPreview } from "@/components/landing/hero-preview";
import { BRANDS, PRODUCTS } from "@/lib/products";

const card = "md:col-span-2 border-b md:border-r border-border";
const Chip = ({ children, tone = "pink" }: { children: React.ReactNode; tone?: "pink" | "green" | "amber" }) => (
  <span className={tone === "pink" ? "rounded border border-pink-500/30 bg-pink-500/10 px-1.5 py-0.5 font-mono text-[11px] text-pink-200" : tone === "green" ? "text-emerald-300" : "text-amber-200"}>{children}</span>
);
const features: BentoFeature[] = [
  {
    id: "voice", title: "Talk to your plan", description: "English, Hindi and Hinglish. Several edits in one sentence; unclear requests get a question, never a guess.", className: card,
    content: (
      <div className="mt-4 space-y-1.5 rounded-xl border border-border bg-background/60 p-3 text-xs">
        <p className="flex items-center gap-2"><Mic className="size-3.5 text-pink-400" />“Living room 2 feet smaller, sofa to the north wall”</p>
        <p className="flex flex-wrap gap-1"><Chip>Living.w −610 mm</Chip><Chip>Dining.w +610 mm</Chip><Chip>Sofa → N wall</Chip></p>
        <p><Chip tone="green">✓ Dining grew to fill the gap · cost −₹4,180</Chip></p>
      </div>
    ),
  },
  {
    id: "generate", title: "Plan a home from a brief", description: "Answer a form or just say “3BHK on 30×40, east facing, parents live with us”. Rooms tile the plot exactly, with NBC and Vastu checks.", className: card,
    content: <div className="mt-4 grid grid-cols-4 gap-0.5 overflow-hidden rounded-xl border border-border text-[10px]">{["Parking", "Living", "Living", "Puja", "Bed 1", "Passage", "Dining", "Kitchen", "Toilet", "Passage", "Bed 2", "Utility"].map((r, i) => <span key={i} className="bg-secondary/60 px-1 py-2 text-center text-muted-foreground">{r}</span>)}</div>,
  },
  {
    id: "3d", title: "Real 3D: ISO, perspective, walk", description: "Walls with door and window cut-outs, textured floors, shadows and lights. 4K renders and a fly-through video.", className: "md:col-span-2 border-b border-border",
    content: <div className="mt-4 grid h-24 place-items-center rounded-xl border border-border bg-[radial-gradient(circle_at_50%_30%,hsl(var(--primary)/0.25),transparent_70%)]"><Box className="size-10 text-primary" /></div>,
  },
  {
    id: "furniture", title: "Parametric furniture you can build", description: "Six templates, 10+ components each. Change “arms up 20 mm” or “nailheads antique brass” and the BOM, 3D and cost follow.", className: card,
    content: <ul className="mt-4 space-y-1 text-xs">{[["Seat height", "450 mm"], ["Leg style", "Cabriole"], ["Nailheads", "Antique brass · 2 in"], ["Foam", "40 kg/m³ · 50 mm"]].map(([k, v]) => <li key={k} className="flex justify-between rounded-md border border-border bg-background/60 px-2 py-1"><span className="text-muted-foreground">{k}</span><span>{v}</span></li>)}</ul>,
  },
  {
    id: "inspect", title: "Inspect and shop drawings", description: "Solid, X-ray, exploded and section views with BOM balloons. Workshop drawings in PDF and DXF, A1 to A3.", className: card,
    content: <div className="mt-4 flex gap-1 text-[11px]">{["Solid", "X-ray 15%", "Exploded", "Section"].map((m) => <span key={m} className="flex-1 rounded-md border border-border bg-background/60 py-2 text-center">{m}</span>)}</div>,
  },
  {
    id: "dwg", title: "Opens and writes AutoCAD", description: "DWG and DXF read in your browser at true scale; walls become rooms. Export DXF with WALLS, DOORS, WINDOWS, FURNITURE, DIMENSIONS layers.", className: "md:col-span-2 border-b border-border",
    content: <ul className="mt-4 space-y-1 text-xs">{["WALLS", "DOORS", "DIMENSIONS"].map((l) => <li key={l} className="flex items-center gap-2 rounded-md border border-border bg-background/60 px-2.5 py-1 font-mono"><FileCode2 className="size-3.5 text-primary" />{l}</li>)}</ul>,
  },
  {
    id: "materials", title: "200+ materials, 40 rugs, India library", description: "Search and filter swatches, detect colours from a photo, get three palette ideas, and order samples.", className: "md:col-span-2 border-b md:border-b-0 md:border-r border-border",
    content: <div className="mt-4 flex flex-wrap gap-1">{["#A8B89A", "#C46A4A", "#E2C9A2", "#6B4A33", "#2F7F86", "#D9A93E", "#EFE6D6", "#3C3E42", "#8E2F2F", "#F1E5C6", "#5C3D2A", "#B3B4B2"].map((c) => <span key={c} className="size-6 rounded-md border border-black/20" style={{ background: c }} />)}</div>,
  },
  {
    id: "cost", title: "Live costing and BOQ", description: "City rate cards, 18% GST and your margin. Every change shows what it added or saved. BOQ in Excel and PDF.", className: "md:col-span-2 border-b md:border-b-0 md:border-r border-border",
    content: <div className="mt-4 space-y-1 rounded-xl border border-border bg-background/60 p-3 font-mono text-xs"><p className="flex justify-between"><span className="text-muted-foreground">Materials</span>₹4,12,300</p><p className="flex justify-between"><span className="text-muted-foreground">Labour</span>₹1,36,900</p><p className="flex justify-between"><span className="text-muted-foreground">GST 18%</span>₹98,856</p><p className="flex justify-between font-semibold">Total<span>₹6,48,056</span></p></div>,
  },
  {
    id: "share", title: "Share, comment, approve", description: "WhatsApp links per role: client, contractor, carpenter. Comments pinned to rooms and furniture. Approval stamped with name, IST time and SHA-256.", className: "md:col-span-2 border-border",
    content: <div className="mt-4 flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200"><MessageCircle className="size-5" /> Approved by Priya · 4 Dec, 6:12 pm IST</div>,
  },
];

export default function Home() {
  return (
    <div className="relative">
      <SiteHeader />
      <ReferralCapture />
      <Hero
        badgeText="New: turn a furniture photo into workshop drawings"
        title={<>Design your home <span className="bg-gradient-to-r from-primary via-violet-300 to-accent bg-clip-text text-transparent">by talking to it</span></>}
        subtitle="Describe the home or answer a few questions and get an exact floor plan. Change rooms, walls and furniture by voice, see it in real 3D with a live cost, export DXF and BOQ, and get client approval on WhatsApp."
        primaryAction={{ label: "Make furniture from a photo", href: "/create" }}
        secondaryAction={{ label: "Plan a home", href: "/studio?new=1", icon: <Play className="size-3.5" /> }}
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
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6" data-testid="brands">
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center sm:p-8">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Real products, real prices</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">Click any sofa, bed, wardrobe or table to compare {PRODUCTS.length} products you can actually buy, checked to fit your room. Every room also suggests fans and lights, with a link to the seller.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {BRANDS.map((b) => <span key={b} className="rounded-full border border-border bg-background/60 px-3.5 py-1.5 text-sm text-foreground/90">{b}</span>)}
          </div>
        </div>
      </section>
      <HowItWorks />
      <Pricing />
      <CTA />
      <Footer />
      <Link href="/studio" className="sr-only">Open Studio</Link>
    </div>
  );
}

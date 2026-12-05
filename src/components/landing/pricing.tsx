"use client";
// From 21st.dev: uiable/block-pricing-18 (prices in ₹, plans from the Nightingale blueprint).
import { useCallback, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Plan { name: string; tagline: string; monthly: number; yearly: number; yearlyTotal: number; cta: string; featuresHeading: string; features: string[]; featured?: boolean }

const EASE_ENTRANCE = [0.21, 0.47, 0.32, 0.98] as const;
const REVEAL_VIEWPORT = { once: true, margin: "0px 0px -12% 0px" } as const;

const plans: Plan[] = [
  { name: "Free", tagline: "Every design tool on one project", monthly: 0, yearly: 0, yearlyTotal: 0, cta: "Start free", featuresHeading: "Includes",
    features: ["Plan a home by form or voice", "Real 3D, ISO and walk-through", "Voice in English, Hindi & Hinglish", "DWG / DXF / image import", "Plan PDF, 2K renders, WhatsApp share"] },
  { name: "Pro", tagline: "For independent designers", monthly: 799, yearly: 666, yearlyTotal: 7990, cta: "Go Pro", featuresHeading: "Everything in Free, plus:",
    features: ["Unlimited cloud projects", "DXF export with layers", "BOQ in Excel + PDF", "Shop drawings (PDF + DXF, A1–A3)", "4K renders + fly-through video", "Revisions A/B/C + client approval stamp", "WhatsApp versions per role"], featured: true },
  { name: "Firm", tagline: "For architecture & interior studios", monthly: 3999, yearly: 3333, yearlyTotal: 39990, cta: "Start Firm", featuresHeading: "Everything in Pro, plus:",
    features: ["5 seats, then ₹499/seat/month", "Roles + magic-link invites", "Firm portal across projects", "Your logo on client links", "Firm margin + rate card"] },
];

function useIsCompact() {
  const subscribe = useCallback((cb: () => void) => { const l = window.matchMedia("(max-width: 767px)"); l.addEventListener("change", cb); return () => l.removeEventListener("change", cb); }, []);
  return useSyncExternalStore(subscribe, () => window.matchMedia("(max-width: 767px)").matches, () => false);
}
const inr = (n: number) => "₹" + n.toLocaleString("en-IN");

export default function Pricing() {
  const [yearly, setYearly] = useState(false);
  const reduce = useReducedMotion();
  const cardsSelfReveal = useIsCompact();
  return (
    <section id="pricing" className="scroll-mt-24 bg-background py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <h2 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Simple plans, priced for India</h2>
          <p className="mt-4 text-base text-muted-foreground sm:text-lg">Voice, 3D and WhatsApp sharing are free on every plan. GST extra. Cancel anytime.</p>
        </div>
        <div className="mb-14 flex justify-center">
          <div className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 p-1.5">
            {(["monthly", "yearly"] as const).map((option) => {
              const isActive = (option === "yearly") === yearly;
              return (
                <button key={option} onClick={() => setYearly(option === "yearly")} className={cn("relative flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-colors", isActive ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {isActive && <motion.span layoutId="billing-toggle-pill" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", duration: 0.5, bounce: 0.2 }} />}
                  <span className="relative z-10 capitalize">{option}</span>
                  {option === "yearly" && <Badge variant="secondary" className={cn("relative z-10 text-[11px] text-primary", isActive && "bg-white/20 text-primary-foreground")}>2 months free</Badge>}
                </button>
              );
            })}
          </div>
        </div>
        <motion.div
          initial={cardsSelfReveal ? undefined : "hidden"} whileInView={cardsSelfReveal ? undefined : "show"} viewport={cardsSelfReveal ? undefined : REVEAL_VIEWPORT}
          variants={cardsSelfReveal ? undefined : { hidden: {}, show: { transition: { staggerChildren: 0.12 } } }}
          className="grid grid-cols-1 items-end gap-6 md:grid-cols-3"
        >
          {plans.map((plan) => {
            const price = yearly ? plan.yearly : plan.monthly;
            const isFree = price === 0;
            return (
              <motion.div key={plan.name}
                initial={cardsSelfReveal ? "hidden" : undefined} whileInView={cardsSelfReveal ? "show" : undefined} viewport={cardsSelfReveal ? REVEAL_VIEWPORT : undefined}
                variants={{ hidden: { opacity: 0, y: reduce ? 0 : 28 }, show: { opacity: 1, y: 0 } }} transition={{ duration: 0.5, ease: EASE_ENTRANCE }}
                className={cn("relative flex h-full flex-col rounded-2xl p-8 transition-all duration-300 hover:-translate-y-1",
                  plan.featured ? "border border-primary/40 bg-[linear-gradient(160deg,hsl(var(--primary)/0.28)_0%,hsl(var(--card))_100%)] text-white shadow-xl shadow-primary/20 md:scale-105 md:hover:scale-[1.07]" : "border border-border bg-card hover:shadow-xl")}
              >
                {plan.featured && (
                  <motion.span animate={reduce ? undefined : { scale: [1, 1.05, 1] }} transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm">Most popular</motion.span>
                )}
                <div className={cn("mb-6", plan.featured && "mt-3")}>
                  <h3 className="mb-1 text-xl font-semibold">{plan.name}</h3>
                  <p className={cn("text-sm", plan.featured ? "text-white/60" : "text-muted-foreground")}>{plan.tagline}</p>
                </div>
                <div className="mb-2 flex items-baseline gap-1">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={`${plan.name}-${price}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="text-4xl font-bold tracking-tight">{inr(price)}</motion.span>
                  </AnimatePresence>
                  <span className={cn("text-sm", plan.featured ? "text-white/60" : "text-muted-foreground")}>{isFree ? "forever" : "/mo"}</span>
                </div>
                <p className={cn("mb-8 h-4 text-xs", plan.featured ? "text-white/50" : "text-muted-foreground")}>{!isFree && yearly ? `${inr(plan.yearlyTotal)} billed yearly` : ""}</p>
                <Button asChild variant={plan.featured ? "default" : "outline"} size="lg" className="mb-8 w-full rounded-lg">
                  <Link href={plan.monthly ? "/pricing" : "/studio?new=1"}>{plan.cta}</Link>
                </Button>
                <div className="flex-1">
                  <p className={cn("mb-4 text-xs font-semibold uppercase tracking-widest", plan.featured ? "text-white/50" : "text-muted-foreground")}>{plan.featuresHeading}</p>
                  <ul className="space-y-4">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" /><span className={cn("text-sm", plan.featured ? "text-white/90" : "text-foreground")}>{f}</span></li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}

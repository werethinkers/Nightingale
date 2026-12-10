"use client";
// The wizard's screen frame: slim top progress bar + back arrow (from 21st.dev's "Wizard Steps"
// pattern — https://21st.dev/@ddoemonn/components/wizard-steps — adapted here as a single full-bleed
// mobile screen with direction-aware slide transitions, instead of its numbered rail, to match the
// one-question-per-screen flow in the product mockups), a title/subtitle, scrollable content, and a
// sticky "Continue" button.
import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

const EASE = [0.23, 1, 0.32, 1] as const;

export function OnboardShell({
  step, total, title, subtitle, onBack, children, footer, direction,
}: {
  step: number; total: number; title: string; subtitle?: string;
  onBack?: () => void; children: React.ReactNode; footer?: React.ReactNode; direction: 1 | -1;
}) {
  const reduced = useReducedMotion();
  const pct = Math.round(((step + 1) / total) * 100);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background">
      <div className="sticky top-0 z-10 bg-background/90 px-5 pb-3 pt-5 backdrop-blur">
        <div className="mb-3 flex items-center justify-between">
          {onBack ? (
            <button onClick={onBack} aria-label="Back" className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground">
              <ChevronLeft className="size-4.5" />
            </button>
          ) : <span className="size-8" />}
          <Logo className="h-5 w-auto opacity-80" />
          <span className="w-8 text-right text-[11px] tabular-nums text-muted-foreground">{step + 1}/{total}</span>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
          <motion.div className="h-full rounded-full bg-gradient-to-r from-primary to-accent" initial={false}
            animate={{ width: `${pct}%` }} transition={reduced ? { duration: 0 } : { duration: 0.35, ease: EASE }} />
        </div>
        <div className="mt-4 min-h-14">
          <motion.h1 key={`t-${title}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="text-[1.35rem] font-semibold tracking-tight text-balance">{title}</motion.h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.div
            key={step}
            custom={direction}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: direction * 24 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: direction * -24, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: EASE }}
            className="absolute inset-0 overflow-y-auto px-5 pb-28 pt-1"
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
      {footer && (
        <div className="sticky bottom-0 z-10 border-t border-border bg-background/95 px-5 py-4 backdrop-blur">
          {footer}
        </div>
      )}
    </div>
  );
}

export function ContinueButton({ onClick, children = "Continue", disabled, testId }: { onClick: () => void; children?: React.ReactNode; disabled?: boolean; testId?: string }) {
  return (
    <button data-testid={testId} onClick={onClick} disabled={disabled}
      className={cn(
        "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-transform active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100",
      )}>
      {children}
    </button>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground first:mt-0">{children}</p>;
}

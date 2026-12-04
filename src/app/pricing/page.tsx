"use client";
import * as React from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import Pricing from "@/components/landing/pricing";
import { Button } from "@/components/ui/button";
import { UpgradeDialog, useTier } from "@/components/studio/upgrade";
import { TIERS, FEATURE_LABEL, type Feature } from "@/lib/tiers";

export default function PricingPage() {
  const { tier, setTier } = useTier();
  const [open, setOpen] = React.useState(false);
  const all = Object.keys(FEATURE_LABEL) as Feature[];
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> Nightingale</Link>
        <span className="ml-auto text-sm text-muted-foreground">You&apos;re on <b className="text-foreground">{TIERS[tier].name}</b></span>
        <Button size="sm" onClick={() => setOpen(true)} data-testid="upgrade-open">Upgrade</Button>
      </header>
      <Pricing />
      <section className="mx-auto max-w-4xl px-6 pb-16">
        <h2 className="mb-3 text-xl font-semibold">Compare plans</h2>
        <table className="w-full text-sm" data-testid="compare">
          <thead><tr className="border-b border-border text-left"><th className="py-2">Feature</th>{(Object.keys(TIERS) as (keyof typeof TIERS)[]).map((t) => <th key={t} className="py-2 text-center">{TIERS[t].name}</th>)}</tr></thead>
          <tbody>
            <tr className="border-b border-border/60"><td className="py-1.5">Projects</td><td className="text-center">1</td><td className="text-center">Unlimited</td><td className="text-center">Unlimited</td></tr>
            <tr className="border-b border-border/60"><td className="py-1.5">Seats</td><td className="text-center">1</td><td className="text-center">1</td><td className="text-center">5 + ₹499 each</td></tr>
            {all.map((f) => <tr key={f} className="border-b border-border/60"><td className="py-1.5">{FEATURE_LABEL[f]}</td>{(["free", "pro", "firm"] as const).map((t) => <td key={t} className="text-center">{TIERS[t].features.includes(f) ? "✓" : "—"}</td>)}</tr>)}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">Payments by Razorpay (UPI, cards, netbanking). Voice, 3D and WhatsApp sharing are free on every plan.</p>
      </section>
      <UpgradeDialog open={open} onClose={() => setOpen(false)} onUpgraded={setTier} />
    </div>
  );
}

"use client";
import * as React from "react";
import { Check } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cloudConfigured, supabase } from "@/lib/supabase";
import { TIERS, FEATURE_LABEL, EXTRA_SEAT, type Tier, type Feature } from "@/lib/tiers";
import { cn } from "@/lib/utils";

// Lifetime firm-tier accounts — no payment needed, no expiry.
const LIFETIME_EMAILS = new Set([
  "abhijayjain3@gmail.com",
  "work.abhijayjain@gmail.com",
  "werethinkers@gmail.com",
]);

/** The signed-in user's plan. Guests are on Free. */
export function useTier() {
  const [tier, setTier] = React.useState<Tier>("free");
  const [user, setUser] = React.useState<{ id: string; email?: string } | null>(null);
  React.useEffect(() => {
    if (!cloudConfigured) {
      if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_E2E === "1") { try { const o = localStorage.getItem("nightingale:tier"); if (o === "pro" || o === "firm") setTier(o); } catch { /* storage disabled */ } }
      return;
    }
    let off = false;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const run = ++generation;
      try {
        const { data } = await supabase().auth.getUser();
        if (off || run !== generation) return;
        const email = data.user?.email?.toLowerCase().trim() ?? "";
        setUser(data.user ? { id: data.user.id, email: data.user.email ?? undefined } : null);
        setTier("free");
        if (data.user) {
          // Lifetime premium — bypass Supabase plan check entirely
          if (LIFETIME_EMAILS.has(email)) { if (!off) setTier("firm"); return; }
          // every Nightingale user gets a profile row (always created on Free; only payments change the plan)
          await supabase().from("ng_profiles").upsert({ id: data.user.id, plan: "free" }, { onConflict: "id", ignoreDuplicates: true });
          const { data: p } = await supabase().from("ng_profiles").select("plan,plan_expires_at").eq("id", data.user.id).maybeSingle();
          const live = p?.plan && (!p.plan_expires_at || new Date(p.plan_expires_at) > new Date());
          if (!off && run === generation) setTier(live && (p?.plan === "pro" || p?.plan === "firm") ? p.plan : "free");
        }
      } catch { /* offline */ }
      // local development and E2E tests only
      if (!off && run === generation && (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_E2E === "1")) { try { const o = localStorage.getItem("nightingale:tier"); if (o === "pro" || o === "firm") setTier(o); } catch { /* storage disabled */ } }
    };
    load();
    const { data: sub } = supabase().auth.onAuthStateChange(() => { clearTimeout(timer); timer = setTimeout(() => void load(), 0); });
    return () => { off = true; clearTimeout(timer); sub.subscription.unsubscribe(); };
  }, []);
  return { tier, user, setTier };
}

declare global { interface Window { Razorpay?: new (o: object) => { open: () => void } } }

export function UpgradeDialog({ open, onClose, feature, onUpgraded }: { open: boolean; onClose: () => void; feature?: Feature | null; onUpgraded?: (t: Tier) => void }) {
  const [cycle, setCycle] = React.useState<"monthly" | "yearly">("yearly");
  const [busy, setBusy] = React.useState<Tier | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const buy = async (tier: "pro" | "firm") => {
    setBusy(tier); setMsg(null);
    try {
      const { data } = await supabase().auth.getSession();
      if (!data.session) { window.location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); return; }
      // Orders are created and verified by the ng-razorpay Supabase function, which holds the keys.
      const call = async (body: object) => {
        const { data: d, error } = await supabase().functions.invoke("ng-razorpay", { body });
        if (error) { const ctx = (error as { context?: Response }).context; const j = ctx ? await ctx.json().catch(() => null) : null; throw new Error(j?.error ?? error.message); }
        return d;
      };
      const j = await call({ action: "order", tier, cycle });
      if (!window.Razorpay) await new Promise<void>((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = () => res(); s.onerror = () => rej(new Error("Could not load Razorpay")); document.body.appendChild(s); });
      new window.Razorpay!({
        key: j.keyId, amount: j.amount, currency: j.currency, order_id: j.orderId, name: "Nightingale", description: `${TIERS[tier].name} · ${cycle}`, theme: { color: "#ec4899" },
        prefill: { email: j.email },
        handler: async (resp: Record<string, string>) => {
          try { await call({ action: "verify", ...resp }); onUpgraded?.(tier); setMsg(`You're on ${TIERS[tier].name}. Thank you!`); }
          catch (e) { setMsg(`Payment received, but we couldn't confirm it yet (${e instanceof Error ? e.message : "error"}). Contact support with payment id ${resp.razorpay_payment_id}.`); }
        },
      }).open();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Payment failed."); } finally { setBusy(null); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={feature ? `${FEATURE_LABEL[feature]} is on Pro` : "Upgrade Nightingale"} description="Prices in ₹, GST extra. Cancel any time." className="max-w-3xl">
      <div className="mb-4 flex justify-center gap-1">
        {(["monthly", "yearly"] as const).map((c) => <button key={c} onClick={() => setCycle(c)} className={cn("rounded-full border px-4 py-1 text-xs capitalize", cycle === c ? "border-pink-500 bg-pink-500/15" : "border-border text-muted-foreground")}>{c}{c === "yearly" && " · 2 months free"}</button>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3" data-testid="upgrade-tiers">
        {(Object.keys(TIERS) as Tier[]).map((t) => {
          const T = TIERS[t];
          return (
            <div key={t} className={cn("rounded-xl border p-4", t === "pro" ? "border-pink-500/60 bg-pink-500/5" : "border-border")}>
              <p className="font-semibold">{T.name}</p>
              <p className="mt-1 text-2xl font-bold">₹{(cycle === "yearly" ? T.yearly : T.monthly).toLocaleString("en-IN")}<span className="text-xs font-normal text-muted-foreground">/{cycle === "yearly" ? "yr" : "mo"}</span></p>
              <p className="text-xs text-muted-foreground">{T.blurb}</p>
              <ul className="mt-3 space-y-1 text-xs">
                {t === "free" ? ["Every design tool", "1 project", "PDF export", "Voice in English, Hindi, Hinglish"].map((x) => <li key={x} className="flex gap-1.5"><Check className="size-3.5 text-emerald-400" />{x}</li>)
                  : T.features.filter((f) => t === "pro" || !TIERS.pro.features.includes(f)).map((f) => <li key={f} className={cn("flex gap-1.5", f === feature && "text-pink-300")}><Check className="size-3.5 text-emerald-400" />{FEATURE_LABEL[f]}</li>)}
                {t === "firm" && <li className="flex gap-1.5"><Check className="size-3.5 text-emerald-400" />5 seats, then ₹{EXTRA_SEAT}/seat/mo</li>}
                {t === "firm" && <li className="flex gap-1.5"><Check className="size-3.5 text-emerald-400" />Everything in Pro</li>}
              </ul>
              {t !== "free" && <Button className="mt-4 w-full" variant={t === "pro" ? "default" : "outline"} disabled={!!busy} onClick={() => buy(t)}>{busy === t ? "Opening…" : `Choose ${T.name}`}</Button>}
            </div>
          );
        })}
      </div>
      {msg && <p className="mt-3 rounded-md bg-secondary p-2 text-sm" data-testid="upgrade-msg">{msg}</p>}
    </Dialog>
  );
}

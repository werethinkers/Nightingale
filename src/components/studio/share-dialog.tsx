"use client";
import * as React from "react";
import { Check, Copy, Link2, MessageCircle } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { costBreakdown, type Plan } from "@/lib/plan";
import { formatINR } from "@/lib/units";

/** Shared plans drop very large embedded images so links stay fast; the drawing itself is kept. */
function shareable(plan: Plan): Plan {
  const p = structuredClone(plan);
  if (p.underlay && p.underlay.src.startsWith("data:") && p.underlay.src.length > 700_000) delete p.underlay;
  return p;
}

export function ShareDialog({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: Plan }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [phone, setPhone] = React.useState("");
  const cost = costBreakdown(plan);

  React.useEffect(() => { if (!open) { setUrl(null); setErr(null); } }, [open]);

  const create = async () => {
    setBusy(true); setErr(null);
    try {
      const { data, error } = await supabase().rpc("ng_create_share", { p_name: plan.name, p_plan: shareable(plan) });
      if (error) throw error;
      setUrl(`${window.location.origin}/share/${data}`);
    } catch (e) { setErr(e instanceof Error ? e.message : String((e as { message?: string }).message ?? e)); }
    finally { setBusy(false); }
  };

  const message = url ? `Hi! Here's the design for "${plan.name}". Estimated finishing cost ${formatINR(cost.low)}–${formatINR(cost.high)}. View it in 2D and 3D and leave comments: ${url}` : "";
  const digits = phone.replace(/\D/g, "");
  const waNumber = digits.length === 10 ? "91" + digits : digits; // Indian 10-digit numbers get +91
  const wa = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;

  return (
    <Dialog open={open} onClose={onClose} title="Share with client" description="Creates a view-only link (valid 30 days). Clients can comment without signing in.">
      {!url ? (
        <div className="space-y-3">
          <Button data-testid="create-share" onClick={create} disabled={busy}><Link2 /> {busy ? "Creating link…" : "Create share link"}</Button>
          {err && <p className="text-sm text-destructive" role="alert">Could not create link: {err}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input data-testid="share-url" readOnly value={url} className="font-mono text-xs" />
            <Button variant="outline" onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check /> : <Copy />} Copy</Button>
          </div>
          <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <p className="text-sm font-medium">Send on WhatsApp <span className="text-xs font-normal text-muted-foreground">(free, opens WhatsApp with the message ready)</span></p>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number (optional), e.g. 98xxxxxx10" inputMode="tel" />
            <p className="rounded-lg bg-background/60 p-2.5 text-xs text-muted-foreground" data-testid="wa-message">{message}</p>
            <Button asChild className="bg-emerald-600 hover:bg-emerald-600/90"><a data-testid="wa-link" href={wa} target="_blank" rel="noreferrer"><MessageCircle /> Open WhatsApp</a></Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

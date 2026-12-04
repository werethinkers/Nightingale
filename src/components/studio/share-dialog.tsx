"use client";
// Share with client / contractor / carpenter. Each role gets its own link (its own version of the
// plan: client sees client prices and can approve; contractor sees quantities; carpenter sees
// furniture specs) and its own WhatsApp message. WhatsApp via wa.me links: free, no API needed.
import * as React from "react";
import { Check, Copy, Link2, MessageCircle, Plus, Trash2 } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { type Plan } from "@/lib/plan";
import { costPlan, formatINR } from "@/lib/cost";
import { FURNITURE_CATALOG } from "@/lib/furniture";
import { cn } from "@/lib/utils";

export type ShareRole = "client" | "contractor" | "carpenter";
export const ROLE_LABEL: Record<ShareRole, string> = { client: "Client", contractor: "Contractor", carpenter: "Carpenter" };

/** The version of the plan each role sees. Large embedded images are dropped so links stay fast. */
export function planForRole(plan: Plan, role: ShareRole, marginRate: number, projectId?: string | null): Plan & { shareRole: ShareRole; marginRate: number; projectId?: string } {
  const p = structuredClone(plan) as Plan & { shareRole: ShareRole; marginRate: number; projectId?: string };
  if (projectId) p.projectId = projectId;
  if (p.underlay && p.underlay.src.startsWith("data:") && p.underlay.src.length > 700_000) delete p.underlay;
  p.shareRole = role; p.marginRate = role === "client" ? marginRate : 0;
  return p;
}

export function messageFor(plan: Plan, role: ShareRole, url: string, name: string, marginRate: number) {
  const c = costPlan(plan, { marginRate });
  const hi = name ? `Hi ${name.split(" ")[0]}!` : "Hi!";
  if (role === "client") return `${hi} Here's the design for "${plan.name}" (Rev ${plan.revision}). Estimate ${formatINR(c.clientTotal)} incl. GST. View it in 2D and 3D, comment on anything, and approve when you're happy: ${url}`;
  if (role === "contractor") return `${hi} Drawings and quantities for "${plan.name}" Rev ${plan.revision}: ${c.quantities.floorSqm} m² flooring, ${c.quantities.wallSqm} m² walls (${c.quantities.paintLitres} L paint), ${c.quantities.skirtingM} m skirting, ${plan.openings.length} doors/windows. Plan, BOQ and dimensions: ${url}`;
  const pieces = plan.furniture.filter((f) => FURNITURE_CATALOG[f.kind]?.code).map((f) => FURNITURE_CATALOG[f.kind].code).join(", ");
  return `${hi} Furniture for "${plan.name}" Rev ${plan.revision}: ${pieces || "see link"}. Sizes, BOM and finishes for each piece: ${url}`;
}

type Recipient = { name: string; phone: string; role: ShareRole };
const waLink = (phone: string, text: string) => {
  const d = phone.replace(/\D/g, "");
  const n = d.length === 10 ? "91" + d : d; // Indian 10-digit numbers get +91
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
};

export function ShareDialog({ open, onClose, plan, marginRate = 0.25, projectId }: { open: boolean; onClose: () => void; plan: Plan; marginRate?: number; projectId?: string | null }) {
  const [urls, setUrls] = React.useState<Partial<Record<ShareRole, string>>>({});
  const [busy, setBusy] = React.useState<ShareRole | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [people, setPeople] = React.useState<Recipient[]>([{ name: "", phone: "", role: "client" }]);
  React.useEffect(() => { if (!open) { setUrls({}); setErr(null); } }, [open]);

  const link = async (role: ShareRole) => {
    if (urls[role]) return urls[role]!;
    setBusy(role); setErr(null);
    try {
      const { data, error } = await supabase().rpc("ng_create_share", { p_name: `${plan.name}${role === "client" ? "" : ` · ${ROLE_LABEL[role]}`}`, p_plan: planForRole(plan, role, marginRate, projectId) });
      if (error) throw error;
      const u = `${window.location.origin}/share/${data}`;
      setUrls((x) => ({ ...x, [role]: u }));
      return u;
    } catch (e) { setErr(e instanceof Error ? e.message : String((e as { message?: string }).message ?? e)); return null; }
    finally { setBusy(null); }
  };
  const send = async (r: Recipient) => {
    const w = window.open("", "_blank"); // open synchronously so pop-up blockers allow it
    const u = await link(r.role);
    if (!u) { w?.close(); return; }
    const href = waLink(r.phone, messageFor(plan, r.role, u, r.name, marginRate));
    if (w) w.location.replace(href); else window.location.assign(href);
  };

  return (
    <Dialog open={open} onClose={onClose} title="Share" description="Each role gets its own link and message. Links are view-only for 30 days; people can comment without signing in.">
      <div className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(ROLE_LABEL) as ShareRole[]).map((role) => (
          <div key={role} className="rounded-xl border border-border p-3 text-xs">
            <p className="font-medium">{ROLE_LABEL[role]} link</p>
            <p className="mb-2 text-muted-foreground">{role === "client" ? "Client price, comments, approval" : role === "contractor" ? "Plan, dimensions, BOQ quantities" : "Furniture sizes, BOM, finishes"}</p>
            {urls[role] ? (
              <div className="flex gap-1"><Input readOnly value={urls[role]} className="h-8 font-mono text-[10px]" data-testid={`share-url-${role}`} />
                <Button size="icon" variant="outline" className="size-8" aria-label="Copy" onClick={() => { navigator.clipboard?.writeText(urls[role]!); setCopied(role); setTimeout(() => setCopied(null), 1500); }}>{copied === role ? <Check /> : <Copy />}</Button></div>
            ) : <Button size="sm" variant="outline" disabled={!!busy} onClick={() => link(role)} data-testid={role === "client" ? "create-share" : `create-share-${role}`}><Link2 /> {busy === role ? "Creating…" : "Create link"}</Button>}
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <p className="text-sm font-medium">Send on WhatsApp <span className="text-xs font-normal text-muted-foreground">(free: opens WhatsApp with each person&apos;s message ready)</span></p>
        {people.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2" data-testid="recipient">
            <Input value={r.name} onChange={(e) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Name" className="h-8 w-28 text-xs" />
            <Input value={r.phone} onChange={(e) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} placeholder="98xxxxxx10" inputMode="tel" className="h-8 w-32 text-xs" />
            <select value={r.role} onChange={(e) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, role: e.target.value as ShareRole } : x)))} className="h-8 rounded-md border border-input bg-background px-2 text-xs" aria-label="Role">
              {(Object.keys(ROLE_LABEL) as ShareRole[]).map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}
            </select>
            <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-600/90" disabled={!!busy || r.phone.replace(/\D/g, "").length < 10} onClick={() => send(r)} data-testid="wa-send"><MessageCircle /> Send</Button>
            {people.length > 1 && <button onClick={() => setPeople((p) => p.filter((_, j) => j !== i))} aria-label="Remove recipient" className="text-muted-foreground hover:text-foreground"><Trash2 className="size-4" /></button>}
          </div>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setPeople((p) => [...p, { name: "", phone: "", role: "contractor" }])}><Plus /> Add person</Button>
        {urls.client && <p className={cn("rounded-lg bg-background/60 p-2.5 text-xs text-muted-foreground")} data-testid="wa-message">{messageFor(plan, "client", urls.client, people[0]?.name ?? "", marginRate)}</p>}
      </div>
      {err && <p className="mt-2 text-sm text-destructive" role="alert">Could not create link: {err}</p>}
    </Dialog>
  );
}

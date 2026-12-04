"use client";
import * as React from "react";
import { GitCompare, Save } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PlanCanvas } from "@/components/studio/plan-canvas";
import { useStudio } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { migrate, type Plan } from "@/lib/plan";
import { diffPlans, nextRev } from "@/lib/revisions";
import { formatINR } from "@/lib/cost";
import { can, type Feature, type Tier } from "@/lib/tiers";
import { cn } from "@/lib/utils";

type Rev = { rev: string; note: string; at: string; plan: Plan };
const key = (name: string) => `nightingale:revisions:${name}`;

export function RevisionsDialog({ open, onClose, tier, onGate }: { open: boolean; onClose: () => void; tier: Tier; onGate: (f: Feature) => void }) {
  const { plan, cloudId, setPlan } = useStudio();
  const [revs, setRevs] = React.useState<Rev[]>([]);
  const [note, setNote] = React.useState("");
  const [a, setA] = React.useState<number | null>(null);
  const [b, setB] = React.useState<number | null>(null);
  const load = React.useCallback(async () => {
    let list: Rev[] = [];
    if (cloudId) {
      const { data } = await supabase().from("ng_drawing_revisions").select("rev,note,plan,created_at").eq("project_id", cloudId).order("created_at");
      list = (data ?? []).map((d) => ({ rev: d.rev, note: d.note ?? "", at: d.created_at, plan: migrate(d.plan) }));
    }
    if (!list.length) try { list = (JSON.parse(localStorage.getItem(key(plan.name)) ?? "[]") as Rev[]).map((r) => ({ ...r, plan: migrate(r.plan) })); } catch { /* ignore */ }
    setRevs(list);
  }, [cloudId, plan.name]);
  React.useEffect(() => { if (open) load(); }, [open, load]);

  const issue = async () => {
    if (revs.length >= 1 && !can(tier, "revisions")) { onGate("revisions"); return; }
    const snap: Rev = { rev: plan.revision, note: note || `Issued Rev ${plan.revision}`, at: new Date().toISOString(), plan: structuredClone(plan) };
    const list = [...revs, snap];
    try { localStorage.setItem(key(plan.name), JSON.stringify(list.map((r) => ({ ...r, plan: { ...r.plan, underlay: undefined } })))); } catch { /* quota */ }
    if (cloudId) await supabase().from("ng_drawing_revisions").insert({ project_id: cloudId, rev: snap.rev, note: snap.note, plan: snap.plan });
    setRevs(list); setNote("");
    // continue working on the next revision letter
    setPlan({ ...plan, revision: nextRev(plan.revision), status: "in-progress" }, { label: `Issued Rev ${snap.rev}` });
  };
  const d = a != null && b != null && revs[a] && revs[b] ? diffPlans(revs[a].plan, revs[b].plan) : a != null && revs[a] ? diffPlans(revs[a].plan, plan) : null;
  const right = b != null && revs[b] ? revs[b].plan : plan;
  return (
    <Dialog open={open} onClose={onClose} title="Revisions" description="Issue Rev A, B, C… as fixed snapshots, then compare any two (or a revision against the current drawing)." className="max-w-5xl">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={`Note for Rev ${plan.revision}, e.g. "client asked for a bigger kitchen"`} className="h-9 flex-1" />
        <Button onClick={issue} data-testid="issue-rev"><Save /> Issue Rev {plan.revision}</Button>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2" data-testid="rev-list">
        {revs.map((r, i) => (
          <li key={i} className={cn("rounded-lg border p-2 text-xs", a === i || b === i ? "border-pink-500 bg-pink-500/10" : "border-border")}>
            <p className="font-semibold">Rev {r.rev}</p><p className="text-muted-foreground">{r.note}</p>
            <p className="text-[10px] text-muted-foreground">{new Date(r.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</p>
            <div className="mt-1 flex gap-1"><button className="rounded border border-border px-1.5" onClick={() => setA(i)}>Left</button><button className="rounded border border-border px-1.5" onClick={() => setB(i)}>Right</button></div>
          </li>
        ))}
        {!revs.length && <li className="text-xs text-muted-foreground">No revisions issued yet.</li>}
      </ul>
      {a != null && revs[a] && (
        <div className="mt-4 space-y-3" data-testid="rev-compare">
          <p className="flex items-center gap-2 text-sm font-medium"><GitCompare className="size-4" />Rev {revs[a].rev} → {b != null && revs[b] ? `Rev ${revs[b].rev}` : "current drawing"}</p>
          <div className="grid h-64 grid-cols-2 gap-2">
            <div className="overflow-hidden rounded-lg border border-border"><PlanCanvas plan={revs[a].plan} readOnly /></div>
            <div className="overflow-hidden rounded-lg border border-border"><PlanCanvas plan={right} readOnly /></div>
          </div>
          {d && (
            <div className="text-xs">
              <p className="mb-1">Cost {formatINR(d.costA)} → {formatINR(d.costB)} <span className={d.costB > d.costA ? "text-amber-300" : "text-emerald-300"}>({d.costB >= d.costA ? "+" : "−"}{formatINR(Math.abs(d.costB - d.costA))})</span></p>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto">{d.items.map((x, i) => <li key={i}><span className={x.kind === "added" ? "text-emerald-300" : x.kind === "removed" ? "text-red-300" : "text-amber-200"}>{x.kind}</span> {x.what}</li>)}{!d.items.length && <li className="text-muted-foreground">No differences.</li>}</ul>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

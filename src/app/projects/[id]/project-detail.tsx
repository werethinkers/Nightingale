"use client";
import * as React from "react";
import Link from "next/link";

import { ArrowLeft, BadgeCheck, Loader2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PlanCanvas } from "@/components/studio/plan-canvas";
import { cloudConfigured, supabase } from "@/lib/supabase";
import { migrate, roomAreaSqft, type Plan } from "@/lib/plan";
import { costPlan, formatINR } from "@/lib/cost";
import { formatFtIn } from "@/lib/units";

type Rev = { rev: string; note: string | null; created_at: string };
type Appr = { rev: string; client_name: string; approved_at: string; plan_sha256: string };

export function ProjectDetail({ id }: { id: string }) {

  const [p, setP] = React.useState<{ name: string; plan: Plan; status: string | null; updated_at: string } | null | "missing">(null);
  const [revs, setRevs] = React.useState<Rev[]>([]);
  const [appr, setAppr] = React.useState<Appr[]>([]);
  React.useEffect(() => {
    if (!cloudConfigured) { setP("missing"); return; }
    (async () => {
      const sb = supabase();
      const { data } = await sb.from("ng_projects").select("name,plan,status,updated_at").eq("id", id).maybeSingle();
      if (!data) { setP("missing"); return; }
      setP({ ...data, plan: migrate(data.plan) });
      const r = await sb.from("ng_drawing_revisions").select("rev,note,created_at").eq("project_id", id).order("created_at"); setRevs((r.data as Rev[]) ?? []);
      const a = await sb.from("ng_approvals").select("rev,client_name,approved_at,plan_sha256").eq("project_id", id).order("approved_at"); setAppr((a.data as Appr[]) ?? []);
    })().catch(() => setP("missing"));
  }, [id]);
  if (p === null) return <div className="grid min-h-dvh place-items-center"><Loader2 className="animate-spin" /></div>;
  if (p === "missing") return <div className="grid min-h-dvh place-items-center text-sm text-muted-foreground">Project not found, or you don&apos;t have access. <Link href="/projects" className="text-pink-300">Back to projects</Link></div>;
  const c = costPlan(p.plan);
  const ist = (t: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(t));
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/projects" className="flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> Projects</Link>
        <Logo className="size-6" /><h1 className="font-semibold">{p.name}</h1><Badge variant="outline">Rev {p.plan.revision}</Badge><Badge variant="secondary">{p.status ?? "in-progress"}</Badge>
        <Button size="sm" className="ml-auto" asChild><Link href={`/studio?project=${id}`}>Open in studio</Link></Button>
      </header>
      <main className="mx-auto grid max-w-6xl gap-6 p-6 lg:grid-cols-[1fr_360px]">
        <div className="h-[60vh] overflow-hidden rounded-xl border border-border"><PlanCanvas plan={p.plan} readOnly /></div>
        <aside className="space-y-5 text-sm">
          <section className="rounded-xl border border-pink-500/30 bg-pink-500/10 p-3">
            <p className="text-xs text-muted-foreground">Total incl. GST · {c.city}</p><p className="font-mono text-xl font-semibold">{formatINR(c.total)}</p>
            <p className="text-xs text-muted-foreground">Client price at 25% margin {formatINR(c.clientTotal)}</p>
          </section>
          <section><h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rooms</h2>
            <ul className="space-y-0.5 text-xs">{p.plan.rooms.map((r) => <li key={r.id} className="flex justify-between"><span>{r.name}</span><span className="font-mono text-muted-foreground">{formatFtIn(r.w)} × {formatFtIn(r.h)} · {roomAreaSqft(r).toFixed(0)} sqft</span></li>)}</ul></section>
          <section><h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Revisions</h2>
            {revs.length ? <ul className="space-y-1 text-xs">{revs.map((r, i) => <li key={i}><b>Rev {r.rev}</b> · {ist(r.created_at)} IST · <span className="text-muted-foreground">{r.note}</span></li>)}</ul> : <p className="text-xs text-muted-foreground">None issued yet.</p>}</section>
          <section><h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Approvals</h2>
            {appr.length ? <ul className="space-y-1 text-xs">{appr.map((a, i) => <li key={i} className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2"><BadgeCheck className="mr-1 inline size-3.5 text-emerald-400" />Rev {a.rev} approved by <b>{a.client_name}</b>, {ist(a.approved_at)} IST<p className="break-all font-mono text-[10px] text-muted-foreground">SHA-256 {a.plan_sha256}</p></li>)}</ul> : <p className="text-xs text-muted-foreground">No client approval yet. Share from the studio to collect one.</p>}</section>
        </aside>
      </main>
    </div>
  );
}

"use client";
// Client share page: 2D / ISO / 3D, comments tagged to a room or a piece of furniture,
// role-specific panels, and the approval stamp (name + IST time + SHA-256, then locked).
import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { BadgeCheck, CheckCircle2, Loader2, MessageSquare, Send } from "lucide-react";
import { PlanCanvas } from "@/components/studio/plan-canvas";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cloudConfigured, CLOUD_UNAVAILABLE, supabase } from "@/lib/supabase";
import { migrate, roomAreaSqft, wallMat, floorMat, type Plan } from "@/lib/plan";
import { costPlan, formatINR } from "@/lib/cost";
import { FURNITURE_CATALOG, bom } from "@/lib/furniture";
import { MATERIAL_BY_ID } from "@/lib/library";
import { formatFtIn } from "@/lib/units";
import { planHash } from "@/lib/exports";
import { cn } from "@/lib/utils";

const Plan3D = dynamic(() => import("@/components/studio/plan-3d"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-muted-foreground">Loading 3D…</div> });

type Comment = { id: string; author_name: string; body: string; element_id: string | null; created_at: string; resolved?: boolean };
type Shared = Plan & { shareRole?: "client" | "contractor" | "carpenter"; marginRate?: number };
type Approval = { client_name: string; sha: string; rev: string; at: string } | null;

export function ShareView({ token }: { token: string }) {
  const [state, setState] = React.useState<{ status: "loading" } | { status: "error"; msg: string } | { status: "ok"; name: string; plan: Shared; expires: string; approval: Approval }>({ status: "loading" });
  const [view, setView] = React.useState<"2d" | "iso" | "3d">("2d");
  const [sel, setSel] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<Comment[]>([]);
  const [author, setAuthor] = React.useState("");
  const [body, setBody] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  const [postErr, setPostErr] = React.useState<string | null>(null);
  const [approveName, setApproveName] = React.useState("");
  const [approving, setApproving] = React.useState(false);
  const [approveErr, setApproveErr] = React.useState<string | null>(null);
  const [sha, setSha] = React.useState("");

  const load = React.useCallback(() => {
    if (!cloudConfigured) { setState({status: "error", msg: CLOUD_UNAVAILABLE}); return; }
    supabase().rpc("ng_get_share", { p_token: token }).then(({ data, error }) => {
      if (error || !data) setState({ status: "error", msg: error?.message ?? "This link has expired or does not exist." });
      else {
        const plan = { ...migrate(data.plan), shareRole: data.plan.shareRole, marginRate: data.plan.marginRate } as Shared;
        setState({ status: "ok", name: data.name, plan, expires: data.expires_at, approval: data.approval ?? null });
        planHash(plan).then(setSha);
      }
    });
  }, [token]);
  React.useEffect(() => { try { setAuthor(localStorage.getItem("nightingale:author") ?? ""); } catch { /* storage disabled */ } load(); }, [load]);

  const loadComments = React.useCallback(async () => {
    if (!cloudConfigured) return;
    const { data } = await supabase().rpc("ng_list_comments", { p_token: token });
    if (Array.isArray(data)) setComments(data as Comment[]);
  }, [token]);
  React.useEffect(() => { loadComments(); const t = setInterval(loadComments, 10000); return () => clearInterval(t); }, [loadComments]);

  if (state.status === "loading") return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Loader2 className="animate-spin" /></div>;
  if (state.status === "error") return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm space-y-3"><Logo className="mx-auto size-10" /><h1 className="text-xl font-semibold">Link not available</h1><p className="text-sm text-muted-foreground">{state.msg}</p><Button asChild><Link href="/">Go to Nightingale</Link></Button></div>
    </div>
  );

  const { plan, approval } = state;
  const role = plan.shareRole ?? "client";
  const cost = costPlan(plan, { marginRate: plan.marginRate ?? 0 });
  const room = plan.rooms.find((r) => r.id === sel);
  const furn = plan.furniture.find((f) => f.id === sel);
  const nameOf = (id: string | null) => plan.rooms.find((r) => r.id === id)?.name ?? (plan.furniture.find((f) => f.id === id) ? FURNITURE_CATALOG[plan.furniture.find((f) => f.id === id)!.kind].name : undefined);
  const locked = !!approval;

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!author.trim() || !body.trim()) return;
    setPosting(true); setPostErr(null);
    try { localStorage.setItem("nightingale:author", author.trim()); } catch { /* storage unavailable */ }
    const { error } = await supabase().rpc("ng_add_comment", { p_token: token, p_author: author.trim().slice(0, 60), p_body: body.trim().slice(0, 1000), p_element: sel });
    setPosting(false);
    if (error) setPostErr(error.message);
    else { setBody(""); loadComments(); fetch("/api/notify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, kind: "comment", on: nameOf(sel) ?? null }) }).catch(() => {}); }
  };
  const approve = async () => {
    if (approveName.trim().length < 2) { setApproveErr("Type your full name to approve."); return; }
    setApproving(true); setApproveErr(null);
    const { error } = await supabase().rpc("ng_approve_share", { p_token: token, p_name: approveName.trim(), p_sha: sha });
    setApproving(false);
    if (error) setApproveErr(error.message); else { load(); fetch("/api/notify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, kind: "approval" }) }).catch(() => {}); }
  };
  const ist = (t: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(t));

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> <span className="hidden sm:inline">Nightingale</span></Link>
        <span className="text-muted-foreground">/</span>
        <h1 className="truncate font-medium" data-testid="share-name">{state.name}</h1>
        <Badge variant="outline" className="hidden capitalize sm:inline-flex">{role} view · Rev {plan.revision}</Badge>
        {locked && <Badge className="bg-emerald-600"><BadgeCheck className="mr-1 size-3" />Approved</Badge>}
        <div className="ml-auto flex rounded-lg border border-border p-0.5">
          {(["2d", "iso", "3d"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} data-testid={`share-view-${v}`} className={cn("rounded-md px-3 py-1 text-sm uppercase", view === v ? "bg-secondary text-foreground" : "text-muted-foreground")}>{v}</button>
          ))}
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="relative min-h-[50vh] flex-1">
          {view === "2d" ? <PlanCanvas plan={plan} readOnly selectedId={sel} onSelect={setSel} commentIds={comments.filter((c) => !c.resolved).map((c) => c.element_id!).filter(Boolean)} className="h-full w-full" />
            : <Plan3D plan={plan} mode={view} selectedId={sel} onSelect={setSel} />}
        </main>
        <aside className="w-full shrink-0 space-y-5 overflow-y-auto border-t border-border p-4 lg:w-96 lg:border-l lg:border-t-0">
          {role === "client" && (
            <section className="rounded-lg border border-pink-500/30 bg-pink-500/10 p-3">
              <p className="text-xs text-muted-foreground">Estimate incl. 18% GST</p>
              <p className="mt-1 font-mono text-lg font-semibold" data-testid="share-cost">{formatINR(cost.clientTotal)}</p>
              <p className="text-[11px] text-muted-foreground">{cost.city} rates · {cost.lines.length} line items</p>
            </section>
          )}
          {role === "contractor" && (
            <section className="space-y-1 rounded-lg border border-border p-3 text-xs" data-testid="share-quantities">
              <p className="font-medium">Quantities</p>
              <p>Flooring {cost.quantities.floorSqm} m² · walls {cost.quantities.wallSqm} m² · paint {cost.quantities.paintLitres} L · skirting {cost.quantities.skirtingM} m</p>
              <details><summary className="cursor-pointer text-muted-foreground">BOQ ({cost.lines.length} lines)</summary>
                <ul className="mt-1 space-y-0.5">{cost.lines.map((l) => <li key={l.id} className="flex justify-between gap-2"><span>{l.room} · {l.item}</span><span className="font-mono">{l.qty.toFixed(1)} {l.unit}</span></li>)}</ul></details>
            </section>
          )}
          {room ? (
            <section className="space-y-1 rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">{room.name}</p>
              <p className="font-mono text-xs text-muted-foreground">{formatFtIn(room.w)} × {formatFtIn(room.h)} · {roomAreaSqft(room).toFixed(1)} sqft · {Math.round(room.w)} × {Math.round(room.h)} mm</p>
              <p className="text-xs">Walls: {wallMat(plan, room).name} · Floor: {floorMat(plan, room).name}</p>
            </section>
          ) : furn ? (
            <section className="space-y-1 rounded-lg border border-border p-3 text-sm" data-testid="share-furniture">
              <p className="font-medium">{FURNITURE_CATALOG[furn.kind].code} {FURNITURE_CATALOG[furn.kind].name}</p>
              <p className="font-mono text-xs text-muted-foreground">{furn.w} × {furn.h} mm</p>
              {(role === "carpenter" || role === "contractor") && (
                <ol className="mt-1 space-y-0.5 text-[11px]">{bom(furn.kind, furn.params ?? {}, furn.w, furn.h).map((b) => <li key={b.no}><b>{b.no}.</b> {b.component} · {MATERIAL_BY_ID.get(b.material)?.name ?? b.material} · {b.qty} {b.unit} · {b.size}</li>)}</ol>
              )}
            </section>
          ) : <p className="text-xs text-muted-foreground">Tap a room or a piece of furniture to see it, or to comment on it.</p>}

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><MessageSquare className="size-4" /> Comments <Badge variant="secondary">{comments.filter((c) => !c.resolved).length}</Badge></h2>
            <ul className="space-y-2" data-testid="comments">
              {comments.map((c) => (
                <li key={c.id} className={cn("rounded-lg border border-border bg-card/60 p-2.5 text-sm", c.resolved && "opacity-50")}>
                  <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{c.author_name}</span>{ist(c.created_at)} IST</p>
                  {c.element_id && nameOf(c.element_id) && <button onClick={() => setSel(c.element_id)} className="mt-1 text-[11px] text-pink-300">on {nameOf(c.element_id)}</button>}
                  <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                  {!c.resolved && <button className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground" onClick={async () => { await supabase().rpc("ng_resolve_comment", { p_token: token, p_id: c.id }); loadComments(); }}><CheckCircle2 className="size-3" />Resolve</button>}
                </li>
              ))}
              {!comments.length && <li className="text-xs text-muted-foreground">No comments yet.</li>}
            </ul>
            <form onSubmit={post} className="space-y-2">
              <Input data-testid="comment-author" placeholder="Your name" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={60} required />
              <textarea data-testid="comment-body" placeholder={sel ? `Comment on ${nameOf(sel)}…` : "Write a comment…"} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} required
                className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              {postErr && <p className="text-xs text-destructive">{postErr}</p>}
              <Button type="submit" size="sm" disabled={posting} data-testid="comment-submit">{posting ? <Loader2 className="animate-spin" /> : <Send />} Post comment</Button>
            </form>
          </section>

          {role === "client" && (
            <section className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm" data-testid="approval">
              {approval ? (
                <>
                  <p className="flex items-center gap-1.5 font-medium text-emerald-300"><BadgeCheck className="size-4" />Approved by {approval.client_name}</p>
                  <p className="text-xs">{ist(approval.at)} IST · Rev {approval.rev}</p>
                  <p className="break-all font-mono text-[10px] text-muted-foreground">SHA-256 {approval.sha}</p>
                  <p className="text-[11px] text-muted-foreground">This revision is locked. Any change creates a new revision.</p>
                </>
              ) : (
                <>
                  <p className="font-medium">Approve this design</p>
                  <p className="text-xs text-muted-foreground">Your name, the time (IST) and a SHA-256 fingerprint of exactly this revision are recorded, and the revision is locked.</p>
                  <Input value={approveName} onChange={(e) => setApproveName(e.target.value)} placeholder="Your full name" data-testid="approve-name" />
                  {approveErr && <p className="text-xs text-destructive">{approveErr}</p>}
                  <Button size="sm" className="bg-emerald-600 hover:bg-emerald-600/90" disabled={approving || !sha} onClick={approve} data-testid="approve-btn">{approving ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Approve Rev {plan.revision}</Button>
                </>
              )}
            </section>
          )}
          <p className="text-[11px] text-muted-foreground">Link expires {new Date(state.expires).toLocaleDateString("en-IN", { dateStyle: "medium" })}. Designed with Nightingale.</p>
        </aside>
      </div>
    </div>
  );
}

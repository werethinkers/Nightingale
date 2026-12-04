"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Box, Layers, Loader2, MessageSquare, Send } from "lucide-react";
import { PlanCanvas } from "@/components/studio/plan-canvas";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/lib/supabase";
import { costBreakdown, roomAreaSqft, type Plan } from "@/lib/plan";
import { formatFtIn, formatINR } from "@/lib/units";
import { wallColor, floorMaterial } from "@/lib/materials";
import { cn } from "@/lib/utils";

const Plan3D = dynamic(() => import("@/components/studio/plan-3d"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-muted-foreground">Loading 3D…</div> });

type Comment = { id: string; author_name: string; body: string; element_id: string | null; created_at: string };

export function ShareView({ token }: { token: string }) {
  const [state, setState] = React.useState<{ status: "loading" } | { status: "error"; msg: string } | { status: "ok"; name: string; plan: Plan; expires: string }>({ status: "loading" });
  const [view, setView] = React.useState<"2d" | "3d">("2d");
  const [sel, setSel] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<Comment[]>([]);
  const [author, setAuthor] = React.useState("");
  const [body, setBody] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  const [postErr, setPostErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    setAuthor(localStorage.getItem("nightingale:author") ?? "");
    supabase().rpc("ng_get_share", { p_token: token }).then(({ data, error }) => {
      if (error || !data) setState({ status: "error", msg: error?.message ?? "This link has expired or does not exist." });
      else setState({ status: "ok", name: data.name, plan: data.plan as Plan, expires: data.expires_at });
    });
  }, [token]);

  const loadComments = React.useCallback(async () => {
    const { data } = await supabase().rpc("ng_list_comments", { p_token: token });
    if (Array.isArray(data)) setComments(data as Comment[]);
  }, [token]);
  React.useEffect(() => {
    loadComments();
    const t = setInterval(loadComments, 10000);
    return () => clearInterval(t);
  }, [loadComments]);

  if (state.status === "loading") return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Loader2 className="animate-spin" /></div>;
  if (state.status === "error") return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm space-y-3"><Logo className="mx-auto size-10" /><h1 className="text-xl font-semibold">Link not available</h1><p className="text-sm text-muted-foreground">{state.msg}</p><Button asChild><Link href="/">Go to Nightingale</Link></Button></div>
    </div>
  );

  const { plan } = state;
  const cost = costBreakdown(plan);
  const room = plan.rooms.find((r) => r.id === sel);
  const nameOf = (id: string | null) => plan.rooms.find((r) => r.id === id)?.name;

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!author.trim() || !body.trim()) return;
    setPosting(true); setPostErr(null);
    localStorage.setItem("nightingale:author", author.trim());
    const { error } = await supabase().rpc("ng_add_comment", { p_token: token, p_author: author.trim().slice(0, 60), p_body: body.trim().slice(0, 1000), p_element: sel });
    setPosting(false);
    if (error) setPostErr(error.message); else { setBody(""); loadComments(); }
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> <span className="hidden sm:inline">Nightingale</span></Link>
        <span className="text-muted-foreground">/</span>
        <h1 className="truncate font-medium" data-testid="share-name">{state.name}</h1>
        <Badge variant="outline" className="hidden sm:inline-flex">View only</Badge>
        <div className="ml-auto flex rounded-lg border border-border p-0.5">
          {(["2d", "3d"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} data-testid={`share-view-${v}`} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1 text-sm", view === v ? "bg-secondary text-foreground" : "text-muted-foreground")}>
              {v === "2d" ? <Layers className="size-3.5" /> : <Box className="size-3.5" />}{v.toUpperCase()}
            </button>
          ))}
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="relative min-h-[50vh] flex-1 bg-grid">
          {view === "2d" ? <PlanCanvas plan={plan} readOnly selectedId={sel} onSelect={setSel} className="h-full w-full" /> : <Plan3D plan={plan} />}
        </main>
        <aside className="w-full shrink-0 space-y-5 overflow-y-auto border-t border-border p-4 lg:w-96 lg:border-l lg:border-t-0">
          <section className="rounded-lg border border-primary/30 bg-primary/10 p-3">
            <p className="text-xs text-muted-foreground">Finishing estimate (floors + paint)</p>
            <p className="mt-1 font-mono text-lg font-semibold" data-testid="share-cost">{formatINR(cost.low)} – {formatINR(cost.high)}</p>
          </section>
          {room ? (
            <section className="space-y-1 rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">{room.name}</p>
              <p className="font-mono text-xs text-muted-foreground">{formatFtIn(room.w)} × {formatFtIn(room.h)} · {roomAreaSqft(room).toFixed(1)} sqft</p>
              <p className="text-xs">Walls: {wallColor(room.wallColor).name} · Floor: {floorMaterial(room.floor).name}</p>
              <button className="text-xs text-primary" onClick={() => setSel(null)}>Clear selection</button>
            </section>
          ) : <p className="text-xs text-muted-foreground">Tap a room to see its size and finishes, or to comment on it.</p>}

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><MessageSquare className="size-4" /> Comments <Badge variant="secondary">{comments.length}</Badge></h2>
            <ul className="space-y-2" data-testid="comments">
              {comments.map((c) => (
                <li key={c.id} className="rounded-lg border border-border bg-card/60 p-2.5 text-sm">
                  <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{c.author_name}</span>{new Date(c.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
                  {c.element_id && nameOf(c.element_id) && <button onClick={() => setSel(c.element_id)} className="mt-1 text-[11px] text-accent">on {nameOf(c.element_id)}</button>}
                  <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                </li>
              ))}
              {!comments.length && <li className="text-xs text-muted-foreground">No comments yet.</li>}
            </ul>
            <form onSubmit={post} className="space-y-2">
              <Input data-testid="comment-author" placeholder="Your name" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={60} required />
              <textarea data-testid="comment-body" placeholder={room ? `Comment on ${room.name}…` : "Write a comment…"} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} required
                className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              {postErr && <p className="text-xs text-destructive">{postErr}</p>}
              <Button type="submit" size="sm" disabled={posting} data-testid="comment-submit">{posting ? <Loader2 className="animate-spin" /> : <Send />} Post comment</Button>
            </form>
          </section>
          <p className="text-[11px] text-muted-foreground">Link expires {new Date(state.expires).toLocaleDateString("en-IN", { dateStyle: "medium" })}.</p>
        </aside>
      </div>
    </div>
  );
}

"use client";
// Projects + firm portal: your projects, the firm's pipeline (in progress → client review →
// approved), seats (5 included, ₹499 each after), roles and magic-link invites.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderOpen, Loader2, LogOut, Mail, Plus, Trash2, Users } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cloudConfigured, CLOUD_UNAVAILABLE, supabase, authRedirect } from "@/lib/supabase";
import { loadLocal } from "@/lib/store";
import { costPlan, formatINR } from "@/lib/cost";
import { migrate, type Plan } from "@/lib/plan";
import { EXTRA_SEAT, TIERS } from "@/lib/tiers";
import { useTier, UpgradeDialog } from "@/components/studio/upgrade";
import { cn } from "@/lib/utils";

type Row = { id: string; name: string; updated_at: string; plan: Plan; status: string | null; revision: string | null; client_name: string | null; firm_id: string | null; user_id: string };
type Firm = { id: string; name: string; owner_id: string; seats: number; margin_rate: number; city: string | null };
type Member = { firm_id: string; user_id: string | null; email: string; role: string; status: string; invited_at: string };
const STATUSES = ["in-progress", "client-review", "approved", "archived"] as const;
const STATUS_LABEL: Record<string, string> = { "in-progress": "In progress", "client-review": "Client review", approved: "Approved", archived: "Archived" };

export default function ProjectsPage() {
  const router = useRouter();
  const { tier, user } = useTier();
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [local, setLocal] = React.useState<Plan | null>(null);
  const [firm, setFirm] = React.useState<Firm | null>(null);
  const [members, setMembers] = React.useState<Member[]>([]);
  const [tab, setTab] = React.useState<"mine" | "firm">("mine");
  const [invite, setInvite] = React.useState({ email: "", role: "designer" });
  const [firmName, setFirmName] = React.useState("");
  const [msg, setMsg] = React.useState<string | null>(null);
  const [upgrade, setUpgrade] = React.useState(false);
  const [isAdmin, setIsAdmin] = React.useState(false);
  React.useEffect(() => { if (user) supabase().rpc("ng_is_admin").then(({ data }) => setIsAdmin(data === true)); }, [user]);

  const load = React.useCallback(async () => {
    if (!cloudConfigured) { setRows([]); setMsg(CLOUD_UNAVAILABLE); return; }
    const sb = supabase();
    const { data: { user: u } } = await sb.auth.getUser();
    if (!u) { setRows([]); return; }
    await sb.rpc("ng_accept_invites"); // any pending invites for this email become active
    const { data, error } = await sb.from("ng_projects").select("id,name,updated_at,plan,status,revision,client_name,firm_id,user_id").order("updated_at", { ascending: false });
    if (error) setMsg(error.message);
    setRows((data as Row[]) ?? []);
    const { data: f } = await sb.from("ng_firms").select("*").limit(1).maybeSingle();
    setFirm(f as Firm | null);
    if (f) { const { data: m } = await sb.from("ng_firm_members").select("*").eq("firm_id", f.id).order("invited_at"); setMembers((m as Member[]) ?? []); }
  }, []);
  React.useEffect(() => { document.title = "Projects · Nightingale"; loadLocal().then(setLocal); load(); }, [load]);

  const del = async (id: string) => {
    if (!confirm("Delete this project from the cloud? This cannot be undone.")) return;
    const { error } = await supabase().from("ng_projects").delete().eq("id", id);
    if (error) { setMsg(error.message); return; }
    setRows((r) => r?.filter((x) => x.id !== id) ?? null);
  };
  const setStatus = async (r: Row, value: string) => {
    const status = STATUSES.find((s) => s === value);
    if (!status) return;
    const plan: Plan = { ...r.plan, status, ...(r.plan.building ? { building: { ...r.plan.building, levels: r.plan.building.levels.map((level) => ({ ...level, status })) } } : {}) };
    const { error } = await supabase().from("ng_projects").update({ status, plan }).eq("id", r.id);
    if (error) { setMsg(error.message); return; }
    setRows((x) => x?.map((y) => (y.id === r.id ? { ...y, status, plan } : y)) ?? null);
  };
  const createFirm = async () => {
    if (tier !== "firm") { setUpgrade(true); return; }
    const { data, error } = await supabase().from("ng_firms").insert({ name: firmName || "My studio", owner_id: user!.id, seats: 5, margin_rate: 0.25 }).select().single();
    if (error) { setMsg(error.message); return; }
    setFirm(data as Firm); setTab("firm");
  };
  const sendInvite = async () => {
    if (!firm) return;
    const email = invite.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) { setMsg("Enter a valid email."); return; }
    const used = members.filter((m) => m.status !== "removed").length + 1;
    if (used >= firm.seats && !confirm(`All ${firm.seats} seats are used. Add a seat for ₹${EXTRA_SEAT}/month?`)) return;
    const { error } = await supabase().from("ng_firm_members").insert({ firm_id: firm.id, email, role: invite.role, status: "invited" });
    if (error) { setMsg(error.message); return; }
    if (used >= firm.seats) await supabase().from("ng_firms").update({ seats: firm.seats + 1 }).eq("id", firm.id);
    // the magic link signs them in; /projects then activates the invite
    const { error: e2 } = await supabase().auth.signInWithOtp({ email, options: { emailRedirectTo: authRedirect("/projects"), shouldCreateUser: true } });
    setMsg(e2 ? `Invite saved, but the email could not be sent: ${e2.message}` : `Magic-link invite sent to ${email}.`);
    setInvite({ email: "", role: "designer" }); load();
  };

  const mine = rows?.filter((r) => r.user_id === user?.id) ?? [];
  const firmRows = rows?.filter((r) => firm && r.firm_id === firm.id) ?? [];
  const isOwner = firm && user && firm.owner_id === user.id;

  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> Nightingale</Link>
        <Badge variant="outline" className="capitalize">{TIERS[tier].name}</Badge>
        <div className="ml-auto flex items-center gap-2">
          {isAdmin && <Button variant="outline" size="sm" asChild><Link href="/admin" data-testid="admin-link">Admin</Link></Button>}
          {user ? <Button variant="ghost" size="sm" onClick={async () => { await supabase().auth.signOut(); router.replace("/"); }}><LogOut /> Sign out</Button>
            : <Button variant="outline" size="sm" asChild><Link href="/login?next=/projects">Sign in</Link></Button>}
          <Button size="sm" asChild><Link href="/studio?new=1"><Plus /> New design</Link></Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-8 p-6">
        <div className="flex items-center gap-2">
          <h1 className="mr-auto text-2xl font-semibold">Projects</h1>
          {firm && (["mine", "firm"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={cn("rounded-full border px-3 py-1 text-sm", tab === t ? "border-pink-500 bg-pink-500/10" : "border-border text-muted-foreground")}>{t === "mine" ? "Mine" : firm.name}</button>)}
        </div>
        {msg && <p className="rounded-md bg-secondary p-2 text-sm">{msg}</p>}
        {local && tab === "mine" && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">On this device</h2>
            <Link href="/studio" className="flex items-center justify-between rounded-xl border border-border bg-card/60 p-4 hover:border-primary/50">
              <span className="flex items-center gap-3"><FolderOpen className="size-5 text-primary" />{local.name}</span>
              <Badge variant="secondary">{local.rooms.length} rooms · autosaved</Badge>
            </Link>
          </section>
        )}
        {rows === null ? <Loader2 className="animate-spin text-muted-foreground" />
          : !user ? <p className="text-sm text-muted-foreground">Sign in to keep projects in the cloud, work as a firm and share for approval.</p>
          : (
            <section className="grid gap-4 lg:grid-cols-4" data-testid="pipeline">
              {STATUSES.map((st) => {
                const list = (tab === "mine" ? mine : firmRows).filter((r) => (r.status ?? "in-progress") === st);
                return (
                  <div key={st} className="space-y-2 rounded-xl border border-border bg-card/30 p-3">
                    <h2 className="flex justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">{STATUS_LABEL[st]}<span>{list.length}</span></h2>
                    {list.map((r) => {
                      const p = migrate(r.plan);
                      return (
                        <div key={r.id} className="rounded-lg border border-border bg-card/70 p-3 text-sm">
                          <Link href={`/projects/${r.id}`} className="block font-medium hover:text-pink-300">{r.name}</Link>
                          <p className="text-xs text-muted-foreground">Rev {r.revision ?? p.revision} · {p.rooms.length} rooms · {formatINR(costPlan(p).total)}</p>
                          <p className="text-[11px] text-muted-foreground">{new Date(r.updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
                          <div className="mt-2 flex items-center gap-1">
                            <select value={r.status ?? "in-progress"} onChange={(e) => setStatus(r, e.target.value)} className="h-7 flex-1 rounded border border-input bg-background px-1 text-[11px]" aria-label="Status">{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
                            <Button size="sm" variant="ghost" className="h-7" asChild><Link href={`/studio?project=${r.id}`}>Open</Link></Button>
                            {r.user_id === user.id && <Button size="icon" variant="ghost" className="size-7" aria-label="Delete" onClick={() => del(r.id)}><Trash2 className="size-3.5" /></Button>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          )}

        {user && (
          <section className="space-y-3 rounded-xl border border-border p-4" data-testid="firm">
            <h2 className="flex items-center gap-2 font-semibold"><Users className="size-4" /> Firm</h2>
            {!firm ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input value={firmName} onChange={(e) => setFirmName(e.target.value)} placeholder="Studio name" className="h-9 max-w-xs" />
                <Button onClick={createFirm}>Create firm</Button>
                <span className="text-xs text-muted-foreground">Firm plan: 5 seats included, then ₹{EXTRA_SEAT}/seat/month.</span>
              </div>
            ) : (
              <>
                <p className="text-sm">{firm.name} · {members.filter((m) => m.status !== "removed").length + 1} / {firm.seats} seats used · margin {Math.round(firm.margin_rate * 100)}%</p>
                <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                  <li className="flex justify-between p-2"><span>{user.email}</span><Badge>{isOwner ? "owner" : "member"}</Badge></li>
                  {members.map((m) => (
                    <li key={m.email} className="flex items-center justify-between gap-2 p-2">
                      <span>{m.email}</span>
                      <span className="flex items-center gap-2">
                        {isOwner ? <select value={m.role} onChange={async (e) => { await supabase().from("ng_firm_members").update({ role: e.target.value }).eq("firm_id", firm.id).eq("email", m.email); load(); }} className="h-7 rounded border border-input bg-background px-1 text-xs" aria-label="Role">{["admin", "designer", "viewer"].map((r) => <option key={r}>{r}</option>)}</select> : <Badge variant="secondary">{m.role}</Badge>}
                        <Badge variant={m.status === "active" ? "accent" : "secondary"}>{m.status}</Badge>
                        {isOwner && <button aria-label="Remove member" onClick={async () => { await supabase().from("ng_firm_members").delete().eq("firm_id", firm.id).eq("email", m.email); load(); }}><Trash2 className="size-3.5 text-muted-foreground" /></button>}
                      </span>
                    </li>
                  ))}
                </ul>
                {isOwner && (
                  <div className="flex flex-wrap gap-2">
                    <Input value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} placeholder="colleague@studio.in" className="h-9 max-w-xs" data-testid="invite-email" />
                    <select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })} className="h-9 rounded-md border border-input bg-background px-2 text-sm" aria-label="Invite role">{["admin", "designer", "viewer"].map((r) => <option key={r}>{r}</option>)}</select>
                    <Button onClick={sendInvite}><Mail /> Send magic-link invite</Button>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </main>
      <UpgradeDialog open={upgrade} onClose={() => setUpgrade(false)} feature="firm-portal" />
    </div>
  );
}

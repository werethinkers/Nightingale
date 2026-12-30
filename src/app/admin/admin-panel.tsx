"use client";
// Admin panel: users, payments, plans, projects, shares, firms and sample requests.
// Data comes from the ng_admin_overview() database function, which refuses anyone not in ng_admins.
import * as React from "react";
import Link from "next/link";
import { Download, Loader2, RefreshCw, Search } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { formatINR } from "@/lib/cost";
import { cn } from "@/lib/utils";
import { AiCosts } from "./ai-costs";

type Row = Record<string, unknown>;
type Overview = { stats: Record<string, number>; users: Row[]; payments: Row[]; projects: Row[]; shares: Row[]; firms: Row[]; samples: Row[]; subscriptions: Row[] };
const TABS = ["users", "payments", "subscriptions", "projects", "shares", "firms", "samples"] as const;
type Tab = (typeof TABS)[number];

const COLS: Record<Tab, [string, string][]> = {
  users: [["email", "Email"], ["name", "Name"], ["provider", "Sign-in"], ["plan", "Plan"], ["plan_expires_at", "Plan until"], ["projects", "Projects"], ["paid_inr", "Paid"], ["created_at", "Joined"], ["last_sign_in_at", "Last sign-in"]],
  payments: [["created_at", "Created"], ["email", "Email"], ["tier", "Plan"], ["cycle", "Cycle"], ["inr_amount", "Amount"], ["status", "Status"], ["razorpay_order_id", "Order"], ["razorpay_payment_id", "Payment"], ["paid_at", "Paid at"]],
  subscriptions: [["created_at", "Started"], ["email", "Email"], ["plan", "Plan"], ["cycle", "Cycle"], ["status", "Status"], ["current_end", "Ends"]],
  projects: [["updated_at", "Updated"], ["name", "Project"], ["email", "Owner"], ["rooms", "Rooms"], ["city", "City"], ["status", "Status"], ["revision", "Rev"], ["client_name", "Client"]],
  shares: [["created_at", "Created"], ["name", "Name"], ["email", "By"], ["comments", "Comments"], ["approved_at", "Approved"], ["expires_at", "Expires"], ["token", "Link"]],
  firms: [["created_at", "Created"], ["name", "Firm"], ["owner", "Owner"], ["members", "Members"], ["seats", "Seats"], ["city", "City"]],
  samples: [["created_at", "Requested"], ["name", "Name"], ["phone", "Phone"], ["pincode", "PIN"], ["material_ids", "Materials"], ["status", "Status"]],
};
const MONEY = new Set(["paid_inr", "inr_amount"]);
const DATE = /(_at|_end)$/;

function show(k: string, v: unknown): React.ReactNode {
  if (v == null || v === "") return <span className="text-muted-foreground">—</span>;
  if (MONEY.has(k)) return formatINR(Number(v));
  if (DATE.test(k)) return new Date(String(v)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  if (k === "token") return <a className="text-primary hover:underline" href={`/share/${v}`} target="_blank" rel="noreferrer">open</a>;
  if (k === "status" || k === "plan" || k === "tier") return <span className={cn("rounded-full border px-2 py-px text-[11px] capitalize", v === "paid" || v === "active" || v === "pro" || v === "firm" ? "border-emerald-400/40 text-emerald-300" : v === "failed" ? "border-red-400/40 text-red-300" : "border-border text-muted-foreground")}>{String(v)}</span>;
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}
const csvCell = (v: unknown) => { const s = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function AdminPanel() {
  const [state, setState] = React.useState<"loading" | "guest" | "denied" | "ok" | "error">("loading");
  const [data, setData] = React.useState<Overview | null>(null);
  const [err, setErr] = React.useState("");
  const [tab, setTab] = React.useState<Tab>("users");
  const [q, setQ] = React.useState("");
  const load = React.useCallback(async () => {
    setState("loading");
    const sb = supabase();
    const { data: s } = await sb.auth.getSession();
    if (!s.session) return setState("guest");
    const { data: d, error } = await sb.rpc("ng_admin_overview");
    if (error) { if (error.code === "42501" || /admins only/i.test(error.message)) return setState("denied"); setErr(error.message); return setState("error"); }
    setData(d as Overview); setState("ok");
  }, []);
  React.useEffect(() => { document.title = "Admin · Arqzen"; load(); }, [load]);

  if (state !== "ok" || !data) return (
    <div className="grid min-h-dvh place-items-center p-6 text-center" data-testid="admin-gate">
      {state === "loading" ? <Loader2 className="size-5 animate-spin text-muted-foreground" />
        : state === "guest" ? <div className="space-y-3"><p className="font-semibold">Sign in to open the admin panel</p><Button asChild><Link href="/login?next=/admin">Sign in</Link></Button></div>
        : state === "denied" ? <div className="space-y-2"><p className="font-semibold">Admins only</p><p className="text-sm text-muted-foreground">This account doesn&apos;t have admin access.</p><Link href="/" className="text-sm text-primary hover:underline">Home</Link></div>
        : <div className="space-y-2"><p className="font-semibold">Couldn&apos;t load</p><p className="text-sm text-muted-foreground">{err}</p><Button variant="outline" onClick={load}>Retry</Button></div>}
    </div>
  );

  const st = data.stats;
  const rows = (data[tab] ?? []).filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
  const cols = COLS[tab];
  const csv = () => {
    const text = [cols.map((c) => c[1]).join(","), ...rows.map((r) => cols.map(([k]) => csvCell(r[k])).join(","))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = `nightingale-${tab}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const cards: [string, string][] = [
    ["Users", String(st.users)], ["Paying users", String(st.paid_users)], ["Revenue", formatINR(st.revenue_inr)], ["Last 30 days", formatINR(st.revenue_30d_inr)],
    ["Projects", String(st.projects)], ["Shared links", String(st.shares)], ["Client approvals", String(st.approvals)], ["Firms", String(st.firms)],
    ["Sample requests", String(st.samples)], ["Referral events", String(st.referrals)],
  ];

  return (
    <div className="min-h-dvh" data-testid="admin">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> Arqzen</Link>
        <span className="rounded-full border border-pink-500/40 px-2 py-px text-xs text-pink-300">Admin</span>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" onClick={load}><RefreshCw /> Refresh</Button>
          <Button variant="outline" size="sm" asChild><Link href="/projects">My projects</Link></Button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        <AiCosts />
        <h2 className="pt-4 text-lg font-semibold">Studio, users and plans</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="admin-stats">
          {cards.map(([k, v]) => (
            <div key={k} className="rounded-xl border border-border bg-card/60 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{k}</p>
              <p className="mt-1 font-mono text-xl font-semibold">{v}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)} data-testid={`admin-tab-${t}`}
              className={cn("rounded-full border px-3 py-1 text-sm capitalize", tab === t ? "border-pink-500 bg-pink-500/10" : "border-border text-muted-foreground hover:text-foreground")}>
              {t} <span className="text-xs text-muted-foreground">{(data[t] ?? []).length}</span>
            </button>
          ))}
          <div className="relative ml-auto">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-9 w-56 pl-8" />
          </div>
          <Button variant="outline" size="sm" onClick={csv} disabled={!rows.length}><Download /> CSV</Button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm" data-testid="admin-table">
            <thead className="bg-secondary/40 text-left text-xs text-muted-foreground">
              <tr>{cols.map(([k, l]) => <th key={k} className="whitespace-nowrap px-3 py-2 font-medium">{l}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border/60 hover:bg-secondary/20">
                  {cols.map(([k]) => <td key={k} className="whitespace-nowrap px-3 py-2">{show(k, r[k])}</td>)}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-muted-foreground">Nothing here yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

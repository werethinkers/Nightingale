"use client";
// Admin: who made which design, what the AI cost us and what was charged. Opening a design lists every AI call behind it.
import * as React from "react";
import { ChevronDown, ChevronRight, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Design = { user_id: string | null; design_id: string | null; email: string | null; name: string | null; unsaved: boolean; created_at: string; last_at: string; calls: number; tokens: number; apis: string; cost_inr: number; charged_inr: number; free: boolean };
type Totals = Record<"cost_inr" | "charged_inr" | "tokens" | "calls" | "unpriced" | "topups_inr" | "wallets_inr", number>;
type Data = { settings: { usd_inr: number; margin_pct: number }; totals: Totals; designs: Design[] };
type Call = { id: number; provider: string; model: string; ok: boolean; input_tokens: number; cached_tokens: number; output_tokens: number; image_tokens: number; seconds?: number; cost_usd: number; cost_inr: number; priced: boolean; ms: number | null };
type Req = { id: string; kind: string; status: string; free: boolean; created_at: string; cost_inr: number; charged_inr: number; margin_pct: number; calls: Call[] };
const KIND: Record<string, string> = { look: "Read the photo", fix: "Compared with photo", ask: "Changed the design", picture: "Realistic picture", voice: "Studio voice request", dwg: "Made the DWG" };
const rs = (n: number) => `${Number(n) < 0 ? "−" : ""}₹${Math.abs(Number(n)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number) => Number(n).toLocaleString("en-IN");
const when = (s: string) => new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const cell = "whitespace-nowrap px-3 py-2", small = "whitespace-nowrap px-3 py-1.5", right = "text-right tabular-nums";
const outcome = (r: Req) => (r.status === "open" ? "In progress" : r.status === "failed" ? "Not charged, no result" : r.free ? "Free account" : `Charged ${rs(r.charged_inr)} (cost + ${num(r.margin_pct)}%)`);
const csvCell = (v: unknown) => { const s = String(v ?? ""), safe = /^[=+@-]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };

function Calls({ d }: { d: Design }) {
  const [list, setList] = React.useState<Req[] | null>(null), [err, setErr] = React.useState(false);
  React.useEffect(() => { supabase().rpc("ng_admin_ai_calls", { p_user: d.user_id, p_design: d.design_id }).then(({ data, error }) => { if (error) setErr(true); else setList(data as Req[]); }); }, [d.user_id, d.design_id]);
  if (err) return <p role="alert" className="p-4 text-sm text-destructive">The costs couldn’t be loaded. Close this row and open it again.</p>;
  if (!list) return <Loader2 className="m-4 size-4 animate-spin text-muted-foreground" />;
  if (!list.length) return <p className="p-4 text-sm text-muted-foreground">No AI or DWG use is recorded for this design.</p>;
  return (
    <div className="space-y-4 p-4" data-testid="ai-calls">
      {list.map((r) => (
        <div key={r.id} className="rounded-lg border border-border bg-background/60">
          <p className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-sm"><b>{KIND[r.kind] ?? r.kind}</b><span className="text-muted-foreground">{when(r.created_at)}</span><span className="ml-auto">Cost {rs(r.cost_inr)}</span><span>{outcome(r)}</span></p>
          {r.calls.length > 0 && (
            <table className="w-full text-xs">
              <thead className="text-left text-muted-foreground"><tr>{["API", "Model", "Tokens in", "Tokens out", "Picture tokens", "AutoCAD time", "Cost in $", "Cost in ₹", "Time"].map((h, i) => <th key={h} className={cn(small, "font-medium", i > 1 && "text-right")}>{h}</th>)}</tr></thead>
              <tbody>{r.calls.map((c) => (
                <tr key={c.id} className="border-t border-border/60">
                  <td className={small}>{c.provider}{!c.ok && <span className="text-red-300"> · no usable answer</span>}</td><td className={cn(small, "font-mono")}>{c.model}</td>
                  <td className={cn(small, right)}>{num(c.input_tokens)}{c.cached_tokens > 0 && ` (${num(c.cached_tokens)} cached)`}</td><td className={cn(small, right)}>{num(c.output_tokens)}</td><td className={cn(small, right)}>{num(c.image_tokens)}</td><td className={cn(small, right)}>{c.seconds ? `${num(c.seconds)} s` : "—"}</td>
                  <td className={cn(small, right)}>{c.priced ? `$${Number(c.cost_usd).toFixed(5)}` : "No price set"}</td><td className={cn(small, right)}>{c.priced ? rs(c.cost_inr) : "—"}</td><td className={cn(small, right)}>{c.ms ? `${(c.ms / 1000).toFixed(1)} s` : "—"}</td>
                </tr>))}</tbody>
            </table>)}
        </div>
      ))}
    </div>
  );
}
export function AiCosts() {
  const [data, setData] = React.useState<Data | null>(null), [err, setErr] = React.useState(""), [q, setQ] = React.useState(""), [open, setOpen] = React.useState("");
  const load = React.useCallback(() => { supabase().rpc("ng_admin_ai").then(({ data: d, error }) => { if (error) setErr(error.message); else { setErr(""); setData(d as Data); } }); }, []);
  React.useEffect(load, [load]);
  if (err) return <p role="alert" className="text-sm text-destructive">Couldn’t load the AI costs: {err} <button className="underline" onClick={load}>Try again</button></p>;
  if (!data) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;
  const t = data.totals, rows = data.designs.filter((d) => !q || `${d.email} ${d.name} ${d.apis}`.toLowerCase().includes(q.toLowerCase()));
  const csv = () => {
    const lines = [["Last used", "User", "Design", "APIs", "Calls", "Tokens", "Cost INR", "Charged INR"], ...rows.map((d) => [d.last_at, d.email, d.name, d.apis, d.calls, d.tokens, d.cost_inr, d.charged_inr])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.map((l) => l.map(csvCell).join(",")).join("\n")], { type: "text/csv" })); a.download = "arqzen-ai-costs.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const cards: [string, string][] = [["Our cost", rs(t.cost_inr)], ["Charged to users", rs(t.charged_inr)], ["Charged minus cost", rs(t.charged_inr - t.cost_inr)], ["Money added", rs(t.topups_inr)], ["Held in wallets", rs(t.wallets_inr)], ["Tokens", num(t.tokens)], ["Calls", num(t.calls)]];
  return (
    <section className="space-y-4" data-testid="ai-costs">
      <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-lg font-semibold">Designs, AI and DWG costs</h2><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search user or design" aria-label="Search user or design" className="h-9 w-56" /><Button variant="outline" size="sm" onClick={csv} disabled={!rows.length}><Download /> CSV</Button></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">{cards.map(([k, v]) => <div key={k} className="rounded-xl border border-border bg-card/60 p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 text-lg font-semibold tabular-nums">{v}</p></div>)}</div>
      <p className="text-xs text-muted-foreground">Costs are the tokens each AI reported, at its published price, with $1 = ₹{data.settings.usd_inr}. DWG cost is AutoCAD’s time at Autodesk’s price of $3 for 12 minutes. Autodesk’s first 300 minutes each month are free, so its bill can be lower than shown. Users pay the cost plus {num(data.settings.margin_pct)}%. Taxes on these companies’ bills aren’t included.{Number(t.unpriced) > 0 && ` ${num(t.unpriced)} calls used a model with no price set, so their cost shows as zero.`}</p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/40 text-left text-xs text-muted-foreground"><tr>{["Design", "User", "Created", "Services used", "Calls", "Tokens", "Our cost", "Charged"].map((h, i) => <th key={h} className={cn(cell, "font-medium", i > 3 && "text-right")}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((d) => {
              const k = `${d.user_id}/${d.design_id}`, on = open === k, gone = d.unsaved && d.design_id && d.name;
              return (
                <React.Fragment key={k}>
                  <tr className="border-t border-border/60 hover:bg-secondary/20">
                    <td className={cell}><button className="flex items-center gap-1.5 text-left font-medium hover:underline" aria-expanded={on} onClick={() => setOpen(on ? "" : k)}>{on ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{d.name ?? (d.design_id ? "Photo with no design" : "Studio")}{gone && <span className="font-normal text-muted-foreground"> · not saved or deleted</span>}</button></td>
                    <td className={cell}>{d.email ?? "Deleted account"}</td><td className={cell}>{when(d.created_at)}</td><td className={cell}>{d.apis || "None"}</td><td className={cn(cell, right)}>{num(d.calls)}</td><td className={cn(cell, right)}>{num(d.tokens)}</td><td className={cn(cell, right)}>{rs(d.cost_inr)}</td><td className={cn(cell, right)}>{d.free && !Number(d.charged_inr) ? "Free account" : rs(d.charged_inr)}</td>
                  </tr>
                  {on && <tr><td colSpan={8} className="border-t border-border/60 bg-secondary/10 p-0"><Calls d={d} /></td></tr>}
                </React.Fragment>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">{q ? "Nothing matches that search." : "No furniture designs yet."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

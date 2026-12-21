"use client";
// Design assistant: Gemini suggests room sizes, interiors and the facade; the engine checks and applies them.
// Cost card layout after "Cost Display" by aadixc0de on 21st.dev (https://21st.dev/@aadixc0de/components/cost-display).
import * as React from "react";
import { Building2, LayoutGrid, Loader2, Receipt, Sofa, TriangleAlert } from "lucide-react";
import { useStudio } from "@/lib/store";
import type { Plan } from "@/lib/plan";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MODELS, DEFAULT_MODEL, type Conflict, type Recommendation } from "@/lib/design-ai/contract";
import { designFacade, designInteriors, planRooms } from "@/lib/design-ai/client";
import { readLedger, totals, byTask, formatInr, USD_INR, type CallRecord } from "@/lib/design-ai/cost";
import { readErrors, clearErrors, onErrorsChange, errorsText, type ErrorEntry } from "@/lib/error-log";

type Run = { busy: boolean; note?: string; error?: string; recs?: Recommendation[]; conflicts?: Conflict[]; issues?: string[] };
const PRI = { critical: "text-red-500", high: "text-amber-500", medium: "text-foreground", low: "text-muted-foreground" } as const;

function Item({ icon: Icon, title, summary, children }: { icon: React.ElementType; title: string; summary?: string; children: React.ReactNode }) {
  return (
    <details name="design-ai" className="group rounded-lg border border-border bg-background/50 text-xs open:bg-background">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-2.5">
        <Icon className="size-4 shrink-0 text-primary" />
        <b className="flex-1 text-sm font-medium">{title}</b>
        {summary && <span className="truncate text-muted-foreground">{summary}</span>}
      </summary>
      <div className="space-y-2 border-t border-border p-2.5">{children}</div>
    </details>
  );
}

function Result({ run }: { run: Run }) {
  if (run.busy) return <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />Working…</p>;
  return (
    <>
      {run.error && <p className="text-red-500">{run.error}</p>}
      {run.note && <p>{run.note}</p>}
      {!!run.recs?.length && (
        <ul className="space-y-1">{run.recs.map((r, i) => <li key={i}><b className={cn("font-medium", PRI[r.pri] ?? "")}>{r.pri[0].toUpperCase() + r.pri.slice(1)}:</b> {r.text}</li>)}</ul>
      )}
      {!!run.conflicts?.length && <ul className="space-y-1">{run.conflicts.map((c, i) => <li key={i} className="text-amber-500">{c.text}</li>)}</ul>}
      {!!run.issues?.length && (
        <details className="text-muted-foreground"><summary className="cursor-pointer">{run.issues.length} things the checks left out</summary>
          <ul className="mt-1 list-disc pl-4">{run.issues.slice(0, 20).map((x, i) => <li key={i}>{x}</li>)}</ul></details>
      )}
    </>
  );
}

export function DesignAssistant() {
  const { plan, levels, levelIndex, genReport, requirements, setLevels, replaceLevels, cloudId, aiNote,selectedId } = useStudio();
  const [model, setModel] = React.useState(DEFAULT_MODEL);
  const [ledger, setLedger] = React.useState<CallRecord[]>([]);
  const [plan1, setPlan1] = React.useState<Run>({ busy: false });
  const [inner, setInner] = React.useState<Run>({ busy: false });
  const [front, setFront] = React.useState<Run>({ busy: false });
  React.useEffect(() => setLedger(readLedger()), [aiNote]);
  const all = (): Plan[] => (levels ? levels.map((l, i) => (i === levelIndex ? plan : l)) : [plan]);
  const opts = { model, economy:true, project: cloudId ?? undefined };
  const selectedRoom=plan.rooms.find(r=>r.id===selectedId || r.id===plan.furniture.find(f=>f.id===selectedId)?.roomId);
  const assertCurrent=()=>{
    const s=useStudio.getState();
    if(s.plan!==plan || s.levels!==levels || s.levelIndex!==levelIndex)throw new Error("Your plan changed while the request was running. Your latest edits were kept.");
  };
  const done = () => setLedger(readLedger());
  const spent = (rs: CallRecord[]) => formatInr(rs.reduce((s, r) => s + r.inr, 0));

  async function doPlan() {
    const brief = genReport?.brief;
    if (!brief) return setPlan1({ busy: false, error: "Room sizing works on a house made in New design in this session. Make the house there first." });
    if(all().some(p=>p.furniture.some(f=>f.locked || !!f.sku || !f.generated)))return setPlan1({busy:false,error:"This layout has locked, purchased or manually placed furniture. Keep this version and start a new design for a different floor plan."});
    setPlan1({ busy: true });
    try {
      const r = await planRooms(brief, all(), genReport, opts);
      assertCurrent();
      if (r.generated) setLevels(r.generated.plans, r.generated.report, requirements);
      setPlan1({ busy: false, error: r.error ?? (r.generated ? undefined : "The answer could not be used, so nothing changed."), note: r.env ? `${r.env.result.concept} Rooms resized: ${r.env.result.rooms.length}. Cost ${spent(r.records)}.` : undefined, recs: r.env?.recommendations, conflicts: r.env?.conflicts, issues: r.errors });
    } catch (e) { setPlan1({ busy: false, error: (e as Error).message }); }
    done();
  }
  async function doInterior() {
    setInner({ busy: true });
    try {
      const r = await designInteriors(all(), { ...opts, only:[levelIndex],roomIds:selectedRoom?[selectedRoom.id]:undefined, style: plan.style, city: plan.city, brief: genReport?.brief });
      assertCurrent();
      if (r.floors.some((f) => f.log)) replaceLevels(r.levels, "Design assistant: interiors");
      const placed = r.floors.reduce((s, f) => s + (f.log ? f.log.placed.length + f.log.resized.length + f.log.fallback.length : 0), 0);
      const failed = r.floors.flatMap((f) => f.log?.failed ?? []);
      const deltas = r.floors.flatMap((f) => f.log?.matches ?? []);
      const worst = deltas.length ? Math.max(...deltas.map((m) => m.deltaE)) : 0;
      setInner({
        busy: false, error: r.records.length && !r.floors.some((f) => f.log) ? "The answer could not be used, so nothing changed." : undefined,
        note: `${r.floors.filter((f) => f.log).length} floors, ${placed} pieces placed${failed.length ? `, ${failed.length} left out for lack of room` : ""}. ${r.palette?.length ?? 0} colours, closest stocked finish within ΔE ${worst.toFixed(1)}. Cost ${spent(r.records)}.`,
        recs: r.recommendations, conflicts: r.conflicts,
        issues: [...r.floors.flatMap((f) => f.errors), ...failed.map((f) => `${f.kind} in ${f.room}: ${f.reason}`)],
      });
    } catch (e) { setInner({ busy: false, error: (e as Error).message }); }
    done();
  }
  async function doFacade() {
    setFront({ busy: true });
    try {
      const pal = Object.values(plan.palette).filter((p) => p.hex && p.role).map((p, i) => ({ id: `H${i + 1}`, role: p.role!, hex: p.hex!, cat: "paint" }));
      const r = await designFacade(all(), { ...opts, style: plan.facade, palette: pal, brief: genReport?.brief });
      assertCurrent();
      if (r.levels) replaceLevels(r.levels, "Design assistant: facade");
      setFront({ busy: false, error: r.error ?? (r.levels ? undefined : "The answer could not be used, so nothing changed."), note: r.env ? `${r.env.result.style}, ${r.env.result.surfaces.length} surfaces coloured. Cost ${spent(r.records)}.` : undefined, recs: r.env?.recommendations, conflicts: r.env?.conflicts, issues: r.errors });
    } catch (e) { setFront({ busy: false, error: (e as Error).message }); }
    done();
  }

  const t = totals(ledger), tasks = byTask(ledger);
  const busy = plan1.busy || inner.busy || front.busy;
  return (
    <div className="space-y-2" data-testid="design-assistant">
      {aiNote && (
        <div className={cn("rounded-lg border p-2.5 text-xs", aiNote.ok ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10")} data-testid="ai-note">
          <p>{aiNote.text}</p>
          {!!aiNote.issues?.length && <ul className="mt-1 list-disc pl-4 text-muted-foreground">{aiNote.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        </div>
      )}
      <label className="block text-xs text-muted-foreground">Model
        <select value={model} onChange={(e) => setModel(e.target.value)} className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs" aria-label="Design model">
          {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · ${m.input}/${m.output} per 1M tokens</option>)}
        </select>
      </label>
      <Item icon={LayoutGrid} title="Plan rooms" summary="sizes and links">
        <p className="text-muted-foreground">Suggests a size range for every room and which rooms sit together, then lays the floors out again.</p>
        <Button size="sm" disabled={busy} onClick={doPlan} data-testid="ai-plan">Plan rooms</Button>
        <Result run={plan1} />
      </Item>
      <Item icon={Sofa} title="Design interiors" summary="colours, furniture, lights">
        <p className="text-muted-foreground">One Gemini request for {selectedRoom?.name??"the current floor"}. Select a room to limit the scope. Manual and locked furniture stays in place.</p>
        <Button size="sm" disabled={busy} onClick={doInterior} data-testid="ai-interior">Design {selectedRoom?.name??"this floor"}</Button>
        <Result run={inner} />
      </Item>
      <Item icon={Building2} title="Design facade" summary="front elevation">
        <p className="text-muted-foreground">A colour and finish for each part of the front, matched to the interior palette.</p>
        <Button size="sm" disabled={busy} onClick={doFacade} data-testid="ai-facade">Design facade</Button>
        <Result run={front} />
      </Item>
      <Item icon={Receipt} title="Cost of calls" summary={`${t.calls} calls · ${formatInr(t.inr)}`}>
        <div className="flex items-end justify-between">
          <div><p className="text-muted-foreground">Total</p><p className="font-mono text-xl font-semibold" data-testid="ai-cost-total">{formatInr(t.inr)}</p></div>
          <div className="grid grid-cols-3 gap-3 text-right font-mono">
            <span><span className="block text-muted-foreground">Calls</span>{t.calls}</span>
            <span><span className="block text-muted-foreground">Failed</span>{t.failed}</span>
            <span><span className="block text-muted-foreground">Tokens</span>{((t.input + t.output + t.thinking) / 1000).toFixed(1)}k</span>
          </div>
        </div>
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1 border-t border-border pt-2 font-mono">
          {(Object.keys(tasks) as (keyof typeof tasks)[]).filter((k) => tasks[k].calls).map((k) => (
            <React.Fragment key={k}><span className="capitalize text-muted-foreground">{k}</span><span className="text-right">{tasks[k].calls}</span><span className="text-right">{formatInr(tasks[k].inr)}</span></React.Fragment>
          ))}
        </div>
        {!!ledger.length && (
          <ul className="max-h-40 space-y-1 overflow-y-auto border-t border-border pt-2 font-mono">
            {ledger.slice(-12).reverse().map((r, i) => (
              <li key={i} className="flex gap-2"><span className={cn("flex-1 truncate", !r.valid && "text-amber-500")}>{r.task} · {r.scope}</span>
                <span className="text-muted-foreground">{((r.input + r.output + r.thinking) / 1000).toFixed(1)}k</span><span>{formatInr(r.inr)}</span></li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-muted-foreground">Kept on this device. Rupees at ₹{USD_INR} to the dollar.</p>
      </Item>
      <ErrorLog />
    </div>
  );
}

const SOURCE: Record<ErrorEntry["source"], string> = { gemini: "Gemini", design: "Design", save: "Cloud save", page: "Page" };

/** What went wrong on this device, newest first, with a download for the team. */
function ErrorLog() {
  const [list, setList] = React.useState<ErrorEntry[]>([]);
  React.useEffect(() => { const f = () => setList(readErrors()); f(); return onErrorsChange(f); }, []);
  const download = () => {
    const url = URL.createObjectURL(new Blob([errorsText(list)], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `nightingale-errors-${new Date().toISOString().slice(0, 10)}.txt` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Item icon={TriangleAlert} title="Error log" summary={list.length ? `${list.length} recorded` : "none yet"}>
      {list.length ? (
        <ul className="max-h-48 space-y-2 overflow-y-auto font-mono" data-testid="error-log">
          {list.slice(-30).reverse().map((e, i) => (
            <li key={i}>
              <span className="text-muted-foreground">{new Date(e.at).toLocaleString()} · {SOURCE[e.source]}</span>
              <span className="block break-words">{e.message}</span>
              {e.detail && <span className="block break-words text-muted-foreground">{e.detail}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="text-muted-foreground">Nothing has gone wrong on this device yet.</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!list.length} onClick={download} data-testid="error-log-download">Download</Button>
        <Button size="sm" variant="ghost" disabled={!list.length} onClick={clearErrors}>Clear</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Kept on this device, with keys and tokens cut out.</p>
    </Item>
  );
}

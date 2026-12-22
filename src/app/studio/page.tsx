"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sofa, Cloud, CloudOff, ShoppingBag, DoorOpen, Download, FilePlus2, FolderOpen, GitCompare, Layers, Lightbulb, MousePointer2, Redo2, Ruler, Scissors, Share2, SquareDashed, Undo2, AppWindow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/logo";
import { PlanCanvas, type Tool } from "@/components/studio/plan-canvas";
import { InteriorPanel } from "@/components/studio/interior-panel";
import { PropertiesPanel } from "@/components/studio/properties-panel";
import { VoiceBar } from "@/components/studio/voice-bar";
import { FurnitureCard } from "@/components/studio/furniture-card";
import { OptionsPage } from "@/components/studio/options-page";
import { ImportDialog } from "@/components/studio/import-dialog";
import { ShareDialog } from "@/components/studio/share-dialog";
import { NewProjectDialog } from "@/components/studio/new-project-dialog";
import { ExportMenu } from "@/components/studio/export-menu";
import { RevisionsDialog } from "@/components/studio/revisions";
import { UpgradeDialog, useTier } from "@/components/studio/upgrade";
import { bundle, loadLocal, restore, saveLocal, useStudio } from "@/lib/store";
import { checkPlan, migrate, splitRoom, addOpening, resizeRoom, neighbours, uid, type Side } from "@/lib/plan";
import { splitViews } from "@/lib/cad";
import { floorLabel } from "@/lib/generator";
import { parseLength, formatFtIn } from "@/lib/units";
import { cloudConfigured, CLOUD_UNAVAILABLE, supabase } from "@/lib/supabase";
import { logError, watchPageErrors } from "@/lib/error-log";
import type { Feature } from "@/lib/tiers";
import type { ViewMode } from "@/lib/voice";
import { cn } from "@/lib/utils";

const Plan3D = dynamic(() => import("@/components/studio/plan-3d"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-muted-foreground">Loading 3D…</div> });
const Inspect3D = dynamic(() => import("@/components/studio/inspect-3d"), { ssr: false });

function ToolBtn({ t, icon: Icon, label, tool, setTool }: { t: Tool; icon: React.ElementType; label: string; tool: Tool; setTool: (t: Tool) => void }) {
  return (
    <button onClick={() => setTool(t)} title={label} aria-label={label} aria-pressed={tool === t} data-testid={`tool-${t}`}
      className={cn("grid size-10 place-items-center rounded-lg transition-colors", tool === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
      <Icon className="size-4.5" />
    </button>
  );
}

const VIEWS: { v: ViewMode; label: string }[] = [{ v: "2d", label: "2D" }, { v: "iso", label: "ISO" }, { v: "3d", label: "3D" }, { v: "elevation", label: "Elevation" }, { v: "walk", label: "Walk" }, { v: "ar", label: "AR" }];

export default function StudioPage() {
  const s = useStudio();
  const [interior,setInterior]=React.useState(false);
  const router = useRouter();
  const { plan, view, selectedId, highlightIds, overlays } = s;
  const { tier, user, setTier } = useTier();
  const [tool, setTool] = React.useState<Tool>("select");
  const [newWith, setNewWith] = React.useState<"plans" | undefined>(undefined);
  const [dlg, setDlg] = React.useState<null | "import" | "share" | "new" | "export" | "revisions">(null);
  const [gate, setGate] = React.useState<Feature | null>(null);
  const [upgradeOpen, setUpgradeOpen] = React.useState(false);
  const [cal, setCal] = React.useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const [calText, setCalText] = React.useState("");
  const [calErr, setCalErr] = React.useState<string | null>(null);
  const [viewIdx, setViewIdx] = React.useState(0);
  const [toast, setToast] = React.useState<string | null>(null);
  const [dimEdit, setDimEdit] = React.useState<{ roomId: string; dim: "w" | "h"; text: string; err?: string; sides?: Side[] } | null>(null);
  const [sync, setSync] = React.useState<"local" | "pending" | "saving" | "saved" | "error">("local");
  const [referral, setReferral] = React.useState<string | undefined>();
  const loaded = React.useRef(false);
  const [restored, setRestored] = React.useState(false);
  const saving = React.useRef(false);
  const issues = React.useMemo(() => checkPlan(plan), [plan]);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? null : t)), 3500); };
  const gateTo = (f: Feature) => { setGate(f); setUpgradeOpen(true); };
  // after New design, say what Gemini did (or why it didn't run); the Design assistant keeps the full note
  React.useEffect(() => {
    if (s.aiNote) say(s.aiNote.text);
  }, [s.aiNote]);

  // restore: ?project=<id> from cloud, ?new=1 opens the generator, else the last local plan
  React.useEffect(() => {
    if (loaded.current) return; loaded.current = true;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("project");
    s.setCloudId(null);
    const version = useStudio.getState().documentVersion;
    const restoreLocal = async () => { const local = await loadLocal(); if (local && useStudio.getState().documentVersion === version) restore(local); };
    const finishRestore = () => {
      const opt = q.get("options");
      if (opt) s.setOptions({ tab: opt === "estimate" ? "estimate" : "browse", roomId: q.get("room") ?? undefined, category: q.get("cat") ?? undefined });
      if (q.get("new")) setDlg("new");
      setRestored(true);
    };
    if (id && cloudConfigured) {
      Promise.resolve(supabase().from("ng_projects").select("id,plan").eq("id", id).single()).then(async ({ data }) => {
        if (useStudio.getState().documentVersion !== version) return;
        if (data) { restore(migrate(data.plan)); s.setCloudId(data.id); setSync("saved"); }
        else { say("Couldn't open that project. It may have been deleted or not shared with you."); await restoreLocal(); }
      }).catch(async () => { say("Could not open that project."); await restoreLocal(); }).finally(finishRestore);
    } else {
      if (id) say(CLOUD_UNAVAILABLE);
      restoreLocal().finally(finishRestore);
    }
  }, [s]);
  React.useEffect(() => { if (user) supabase().from("ng_profiles").select("referral_code").eq("id", user.id).maybeSingle().then(({ data }) => setReferral(data?.referral_code)); }, [user]);

  // local autosave (debounced, every floor and the brief) + cloud autosave every 30 s when signed in
  const warnedLocal = React.useRef(false);
  React.useEffect(() => {
    if (!restored) return; // don't overwrite the saved design before it has loaded
    const t = setTimeout(() => {
      saveLocal(bundle()).then((ok) => {
        if (ok) { warnedLocal.current = false; return; }
        if (!warnedLocal.current) { warnedLocal.current = true; say(user ? "This browser is out of space for the design, so save it to the cloud with Save." : "This browser is out of space for the design. Sign in and press Save to keep it in the cloud."); }
      });
    }, 600);
    setSync((x) => (s.cloudId ? "pending" : x === "saved" ? "pending" : "local"));
    return () => clearTimeout(t);
  }, [restored, plan, s.levels, s.levelIndex, s.requirements]); // eslint-disable-line react-hooks/exhaustive-deps
  /** manual: the Save button. fresh: a new design just made, saved as a new project when signed in. */
  const saveCloud = React.useCallback(async (manual = false, fresh = false) => {
    if (!cloudConfigured) { if (manual) say(CLOUD_UNAVAILABLE); return; }
    if (saving.current) { if (manual) say("A save is already in progress."); return; }
    saving.current = true;
    try {
      const version = useStudio.getState().documentVersion;
      const { data } = await supabase().auth.getUser();
      if (version !== useStudio.getState().documentVersion) return;
      if (!data.user) { if (manual) router.push("/login?next=/studio"); return; }
      const st = useStudio.getState();
      if (!manual && !fresh && !st.cloudId) return;
      setSync("saving");
      const { data: prof } = await supabase().from("ng_profiles").select("firm_id").eq("id", data.user.id).maybeSingle();
      const row = { ...(st.cloudId ? {} : { user_id: data.user.id, firm_id: prof?.firm_id ?? null }), name: st.plan.name, plan: bundle(st), revision: st.plan.revision, status: st.plan.status ?? "in-progress", city: st.plan.city, updated_at: new Date().toISOString() };
      if (useStudio.getState().documentVersion !== version) return;
      const res = st.cloudId ? await supabase().from("ng_projects").update(row).eq("id", st.cloudId).select("id").single() : await supabase().from("ng_projects").insert(row).select("id").single();
      if (useStudio.getState().documentVersion !== version) return;
      if (res.error) {
        setSync("error");
        logError("save", `Cloud save failed${manual ? "" : " (autosave)"}: ${res.error.message}`, [res.error.code, res.error.details, res.error.hint].filter(Boolean).join(" · ") || undefined);
        if (manual) say("Cloud save failed: " + res.error.message);
        return;
      }
      const current = useStudio.getState();
      // A save that finished after a different project was opened must not attach its ID.
      if (current.documentVersion !== st.documentVersion || current.cloudId !== st.cloudId) return;
      st.setCloudId(res.data.id); setSync(current.plan === st.plan && current.levels === st.levels ? "saved" : "pending");
      if (manual) say(current.plan === st.plan && current.levels === st.levels ? "Saved to your projects, with every floor." : "Saved the earlier version. Latest changes are pending sync.");
    } catch (error) { setSync("error"); if (manual) say(error instanceof Error ? error.message : "Cloud save failed."); }
    finally { saving.current = false; }
  }, [router]);
  React.useEffect(() => { const t = setInterval(() => { if (useStudio.getState().cloudId) saveCloud(false); }, 30000); return () => clearInterval(t); }, [saveCloud]);
  React.useEffect(() => watchPageErrors(), []);

  // keyboard
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if (e.key === "Escape") { setTool("select"); s.select(null); setDimEdit(null); }
      else if ((e.key === "Delete" || e.key === "Backspace") && useStudio.getState().plan.furniture.some((f) => f.id === useStudio.getState().selectedId)) {
        const id = useStudio.getState().selectedId; s.update((p) => ({ ...p, furniture: p.furniture.filter((f) => f.id !== id) }), "Removed furniture"); s.select(null);
      }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [s]);

  const views = React.useMemo(() => (plan.cad ? splitViews(plan.cad) : []), [plan.cad]);
  const cadView = views.length ? views[Math.min(viewIdx, views.length - 1)] : null;

  const applyCalibration = () => {
    if (!cal || !plan.underlay) return;
    const mm = parseLength(calText);
    if (mm == null) { setCalErr("Add a unit, e.g. 50 ft, 15.24 m or 15240 mm."); return; }
    const drawn = Math.hypot(cal.b.x - cal.a.x, cal.b.y - cal.a.y);
    if (drawn < 1) { setCalErr("The two points are the same. Click two different points."); return; }
    const k = mm / drawn;
    s.update((p) => {
      const u = p.underlay!;
      p.underlay = { ...u, x: u.x * k, y: u.y * k, w: u.w * k, h: u.h * k };
      p.width = p.underlay.w; p.height = p.underlay.h;
      for (const r of p.rooms) { r.x *= k; r.y *= k; r.w *= k; r.h *= k; }
      p.notes = [`Scale set: your two points are ${formatFtIn(mm)} (${Math.round(mm)} mm) apart. The drawing is now ${formatFtIn(p.width)} wide. Use “Draw room” to trace each room.`];
      return p;
    }, "Set scale");
    setCal(null); setCalText(""); setCalErr(null); setTool("room");
  };

  const commitDim = (prefer?: Side) => {
    if (!dimEdit) return;
    const mm = parseLength(dimEdit.text);
    if (mm == null) { setDimEdit({ ...dimEdit, err: "Add a unit: 12 ft 6 in, 3.8 m or 3810 mm" }); return; }
    const res = resizeRoom(plan, dimEdit.roomId, dimEdit.dim, Math.round(mm), prefer);
    if (!res.ok) { setDimEdit({ ...dimEdit, err: res.reason }); return; }
    if (res.options && !prefer) { setDimEdit({ ...dimEdit, err: undefined, sides: res.options }); return; }
    const r = plan.rooms.find((x) => x.id === dimEdit.roomId)!;
    s.setPlan(res.plan, { label: `${r.name} ${dimEdit.dim === "w" ? "width" : "length"} ${formatFtIn(mm)}` }); s.select(r.id);
    const nb = res.moved.filter((id) => id !== r.id).map((id) => res.plan.rooms.find((x) => x.id === id)?.name).filter(Boolean);
    say(`${r.name} is now ${formatFtIn(mm)}${nb.length ? `; ${nb.join(", ")} adjusted so there's no gap` : ""}.`);
    setDimEdit(null);
  };

  const setViewMode = (v: ViewMode) => { if(v!=="3d" && v!=="2d")setInterior(false); if (v === "ar") { saveLocal(bundle()).finally(() => router.push("/ar")); return; } s.setView(v); };
  const inspectF = s.inspect ? plan.furniture.find((f) => f.id === s.inspect!.id) : undefined;
  const levels = s.levels;

  if (!restored) return <div className="grid min-h-dvh place-items-center text-sm text-muted-foreground" role="status">Opening your design…</div>;
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {/* The left part scrolls sideways on narrow screens; Export, Save, Options and Share stay pinned on the right so they never slide out of view. */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none]">
        <Link href="/" className="flex items-center gap-2 pr-1"><Logo className="size-7" /><span className="hidden font-semibold xl:inline">Nightingale</span></Link>
        <Input value={plan.name} onChange={(e) => s.update((p) => ({ ...p, name: e.target.value }), "Renamed")} className="hidden h-8 max-w-52 border-transparent bg-transparent font-medium hover:border-border sm:block" aria-label="Project name" />
        <span className="hidden rounded-md border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground md:inline" title="Revision">Rev {plan.revision}</span>
        <div className="mx-auto flex items-center rounded-lg border border-border p-0.5" role="tablist">
          {VIEWS.map(({ v, label }) => (
            <button key={v} role="tab" aria-selected={view === v} data-testid={`view-${v}`} onClick={() => setViewMode(v)}
              className={cn("rounded-md px-2.5 py-1 text-xs font-semibold transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{label}</button>
          ))}
        </div>
        <span className="hidden items-center gap-1 text-xs text-muted-foreground lg:flex" data-testid="save-status" title={user ? `Signed in as ${user.email}` : "Guest: saved on this device"}>
          {sync === "saved" ? <Cloud className="size-3.5 text-emerald-400" /> : sync === "error" ? <CloudOff className="size-3.5 text-red-400" /> : <Cloud className="size-3.5" />}
          {sync === "local" ? "On this device" : sync === "pending" ? <span className="rounded-full bg-amber-500/20 px-1.5 text-amber-200">Pending sync</span> : sync === "saving" ? "Saving…" : sync === "saved" ? "Synced" : "Sync failed"}
        </span>
        <Button variant="ghost" size="icon" onClick={s.undo} disabled={!s.past.length} aria-label="Undo"><Undo2 /></Button>
        <Button variant="ghost" size="icon" onClick={s.redo} disabled={!s.future.length} aria-label="Redo"><Redo2 /></Button>
        <Button variant="outline" size="sm" data-testid="open-new" aria-label="New design" onClick={() => setDlg("new")}><FilePlus2 /> <span className="hidden sm:inline">New</span></Button>
        <Button variant="outline" size="sm" data-testid="open-import" onClick={() => setDlg("import")}><FolderOpen /> <span className="hidden sm:inline">Import</span></Button>
        <Button variant="outline" size="sm" data-testid="open-revisions" onClick={() => setDlg("revisions")} className="hidden md:inline-flex"><GitCompare /> Revisions</Button>
        </div>
        <div className="flex shrink-0 items-center gap-2 border-l border-border pl-2">
        <Button variant="outline" size="sm" data-testid="open-export" onClick={() => setDlg("export")} title="Export: project ZIP, plans, DXF, BOQ, renders"><Download /> <span className="hidden sm:inline">Export</span></Button>
        <Button variant="outline" size="sm" onClick={() => saveCloud(true)} data-testid="save-cloud">{user ? "Save" : <><span className="hidden lg:inline">Sign in to save</span><span className="lg:hidden">Save</span></>}</Button>
        <Button variant="outline" size="sm" data-testid="open-options" onClick={() => s.setOptions({ roomId: s.plan.rooms.find((r) => r.id === s.selectedId)?.id, tab: "browse" })} className="border-primary/40"><ShoppingBag /> <span className="hidden sm:inline">Options</span></Button>
        <Button size="sm" data-testid="open-share" onClick={() => setDlg("share")}><Share2 /> <span className="hidden sm:inline">Share</span></Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-border py-3">
          <button data-testid="mobile-new" className="flex w-12 flex-col items-center gap-1 py-2 text-[10px] font-semibold md:hidden" onClick={()=>{setInterior(false);setDlg("new");}}><FilePlus2 size={18}/>New</button>
          <button data-testid="open-interiors" className="flex w-12 flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-semibold hover:bg-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground" aria-pressed={interior} onClick={()=>{if(!interior){s.setInspect(null);s.setView("3d");setTool("select");}setInterior(!interior);}}><Sofa size={18}/>Interiors</button>
          <ToolBtn tool={tool} setTool={setTool} t="select" icon={MousePointer2} label="Select, move, drag walls (Esc)" />
          <ToolBtn tool={tool} setTool={setTool} t="room" icon={SquareDashed} label="Draw room" />
          <ToolBtn tool={tool} setTool={setTool} t="wall" icon={Scissors} label="Wall: split a room" />
          <ToolBtn tool={tool} setTool={setTool} t="door" icon={DoorOpen} label="Door: click a wall" />
          <ToolBtn tool={tool} setTool={setTool} t="window" icon={AppWindow} label="Window: click an outside wall" />
          <ToolBtn tool={tool} setTool={setTool} t="light" icon={Lightbulb} label="Light: click to place" />
          {plan.underlay && <ToolBtn tool={tool} setTool={setTool} t="calibrate" icon={Ruler} label="Set scale from two points" />}
          <div className="my-2 h-px w-8 bg-border" />
          {(["clearance", "lux", "dims"] as const).map((k) => (
            <button key={k} onClick={() => s.toggleOverlay(k)} aria-pressed={overlays[k]} data-testid={`overlay-${k}`} title={k === "clearance" ? "Clearance warnings (yellow < 60 cm, red < 30 cm)" : k === "lux" ? "Lux heatmap (25 cm grid)" : "Dimensions"}
              className={cn("grid size-10 place-items-center rounded-lg text-[10px] font-semibold uppercase", overlays[k] ? "bg-pink-500/20 text-pink-200" : "text-muted-foreground hover:bg-secondary")}>{k === "clearance" ? "Clr" : k === "lux" ? "Lux" : "Dim"}</button>
          ))}
        </aside>

        <main className="relative min-w-0 flex-1">
          {view === "2d" || view === "ar" ? (
            <PlanCanvas
              plan={plan} selectedId={selectedId} highlightIds={highlightIds} issues={issues} overlays={overlays} tool={tool} cadView={cadView}
              onSelect={s.select} onDragStart={s.beginDrag} onDrag={s.dragUpdate} onDragEnd={s.endDrag}
              onRoomDrawn={(r) => { s.update((p) => { p.rooms.push(r); return p; }, `Drew ${r.name}`); s.select(r.id); }}
              onSplit={(roomId, axis, at) => { const res = splitRoom(plan, roomId, axis, at); if (!res.ok) say(res.reason); else { s.setPlan(res.plan, { label: "Split room with a wall" }); setTool("select"); s.select(res.moved[1]); } }}
              onOpening={(roomId, kind, side, offset) => {
                const r = plan.rooms.find((x) => x.id === roomId)!;
                const shared = neighbours(plan, roomId).some((n) => n.side === side);
                if (kind === "window" && shared) { say("Windows go on outside walls. That wall is shared with another room; use a door instead."); return; }
                const o = addOpening(plan, roomId, kind, side, undefined, offset - (kind === "door" ? 450 : 600));
                if (!o) { say("That wall is too short for an opening."); return; }
                s.update((p) => { p.openings.push(o); return p; }, `${kind === "door" ? "Door" : "Window"} in ${r.name}`);
              }}
              onLight={(roomId, x, y) => s.update((p) => { p.lights.push({ id: uid("l"), roomId, x, y, kind: "downlight", lumens: 800, beam: 60, cct: 3000, mountH: 2700 }); return p; }, "Added light")}
              onEditDimension={(roomId, dim) => { const r = plan.rooms.find((x) => x.id === roomId)!; setDimEdit({ roomId, dim, text: formatFtIn(dim === "w" ? r.w : r.h) }); }}
              onCalibrate={(a, b) => { setCal({ a, b }); setTool("select"); }}
            />
          ) : (
            <Plan3D plan={plan} wallsCut={interior && view==="3d"} below={levels && levels.length > 1 && (plan.level ?? 0) >= 0 ? levels.slice(0, s.levelIndex).filter((l) => (l.level ?? 0) >= 0) : undefined} above={levels && levels.length > 1 && (plan.level ?? 0) >= 0 ? levels.slice(s.levelIndex + 1) : undefined}
              mode={view === "inspect" ? "3d" : view} highlightIds={highlightIds} selectedId={selectedId} onSelect={s.select}
              onFacade={f=>s.replaceLevels((levels??[plan]).map((p,i)=>({...((i===s.levelIndex)?plan:p),facade:f,facadeDesign:undefined})),"Changed elevation")} />
          )}
          {!interior && view!=="walk" && !s.inspect && <FurnitureCard onInspect={(id) => s.setInspect({ id, mode: "solid" })} />}
          {s.inspect && inspectF && <Inspect3D f={inspectF} mode={s.inspect.mode} onMode={(m) => s.setInspect({ id: inspectF.id, mode: m })} onClose={() => s.setInspect(null)} />}

          <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center gap-2 px-4">
            {tool === "calibrate" && !cal && <Banner>Click the first end of a line whose real length you know, then the second end.</Banner>}
            {tool === "room" && <Banner>Drag to draw a room. Corners snap to 50 mm. Press Esc when done.</Banner>}
            {tool === "wall" && <Banner>Drag inside a room to split it with a wall. A door is added through the new wall.</Banner>}
            {(tool === "door" || tool === "window") && <Banner>Click on a wall to add a {tool}.{tool === "window" ? " Outside walls only." : ""}</Banner>}
            {tool === "light" && <Banner>Click to place a downlight. Turn on “Lux” to see the light level.</Banner>}
            {tool === "select" && selectedId && plan.rooms.some((r) => r.id === selectedId) && view === "2d" && <Banner>Drag an edge of the room to move that wall; the neighbour resizes with it. Click a dimension to type an exact size.</Banner>}
            {toast && <div className="pointer-events-auto rounded-xl border border-pink-500/40 bg-card/95 px-4 py-2 text-sm shadow-xl" data-testid="toast">{toast}</div>}
            {cal && (
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/95 p-3 shadow-xl">
                <span className="text-sm">Real length between the two points:</span>
                <Input data-testid="cal-input" autoFocus value={calText} onChange={(e) => setCalText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyCalibration()} placeholder={`e.g. 50'-0" or 15.24 m`} className="h-8 w-44 font-mono" />
                <Button size="sm" onClick={applyCalibration}>Set scale</Button>
                <Button size="sm" variant="ghost" onClick={() => setCal(null)}>Cancel</Button>
                {calErr && <span className="w-full text-xs text-destructive">{calErr}</span>}
              </div>
            )}
            {dimEdit && (
              <div className="pointer-events-auto w-80 space-y-2 rounded-xl border border-pink-500/40 bg-card/95 p-3 shadow-xl" data-testid="dim-edit">
                <p className="text-sm">{plan.rooms.find((r) => r.id === dimEdit.roomId)?.name} {dimEdit.dim === "w" ? "width (E–W)" : "length (N–S)"}</p>
                <div className="flex gap-2">
                  <Input autoFocus value={dimEdit.text} onChange={(e) => setDimEdit({ ...dimEdit, text: e.target.value, err: undefined, sides: undefined })} onKeyDown={(e) => e.key === "Enter" && commitDim()} className="h-8 font-mono" data-testid="dim-input" />
                  <Button size="sm" onClick={() => commitDim()}>Set</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDimEdit(null)}>Cancel</Button>
                </div>
                {dimEdit.err && <p className="text-xs text-red-300">{dimEdit.err}</p>}
                {dimEdit.sides && <div className="text-xs text-amber-200">Which wall moves?<div className="mt-1 flex gap-1">{dimEdit.sides.map((x) => <button key={x} onClick={() => commitDim(x)} className="rounded-full border border-amber-400/40 px-2 py-0.5">{({ n: "North", s: "South", e: "East", w: "West" } as const)[x]} wall</button>)}</div></div>}
              </div>
            )}
            {plan.cad && plan.rooms.length === 0 && (
              <div className="pointer-events-auto"><Button size="sm" data-testid="cad-to-rooms" onClick={async () => {
                const { roomsFromCad } = await import("@/lib/dxf");
                const res = roomsFromCad(plan.cad!, { onlyBounds: cadView ?? undefined });
                if (!res.rooms.length) { say(res.warnings.join(" ") || "No closed rooms found in the wall layer."); return; }
                s.update((p) => {
                  p.rooms = res.rooms;
                  const xs = res.rooms.flatMap((r) => [r.x, r.x + r.w]), ys = res.rooms.flatMap((r) => [r.y, r.y + r.h]);
                  p.footprint = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
                  for (const d of res.doors) { const o = addOpening(p, d.roomId, "door", d.side, d.width, d.offset); if (o) p.openings.push(o); }
                  p.notes = [`Found ${res.rooms.length} rooms and ${res.doors.length} doorways in the wall layer.`, ...res.warnings];
                  return p;
                }, "Walls → rooms");
                say(`Found ${res.rooms.length} rooms. Check names and sizes, then switch to 3D.`);
              }}><Layers /> Turn walls into rooms</Button></div>
            )}
            {plan.underlay && tool === "select" && !cal && plan.rooms.length === 0 && <div className="pointer-events-auto"><Button size="sm" onClick={() => setTool("calibrate")}><Ruler /> Set the scale first</Button></div>}
          </div>

          {views.length > 1 && (
            <div className="absolute left-3 top-3 flex flex-col gap-1 rounded-xl border border-border bg-card/90 p-2 backdrop-blur" data-testid="cad-views">
              <span className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"><Layers className="mr-1 inline size-3" />Drawings in file</span>
              {views.map((v, i) => <button key={i} onClick={() => setViewIdx(i)} className={cn("rounded-md px-2 py-1 text-left text-xs", i === viewIdx ? "bg-primary/20 text-foreground" : "text-muted-foreground hover:bg-secondary")}>{v.name}</button>)}
            </div>
          )}
          {levels && levels.length > 1 && (
            <div className="absolute left-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-nowrap gap-1 overflow-x-auto rounded-xl border border-border bg-card/90 p-1 backdrop-blur [scrollbar-width:none]" data-testid="levels">
              {levels.map((l, i) => <button key={i} onClick={() => s.switchLevel(i)} className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs", i === s.levelIndex ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{(l.level ?? i) < 0 ? "Basement" : (l.level ?? i) === 0 ? "Ground" : `Floor ${l.level ?? i}`}</button>)}
              <span className="shrink-0 self-center whitespace-nowrap px-1.5 text-[10px] text-muted-foreground" data-testid="levels-label">{levels.some(p=>p.level===-1)?"B + ":""}{floorLabel(levels.filter(p=>p.level!==-1).length)}</span>
            </div>
          )}
          {s.genReport?.ok && s.genReport.vastu.length > 0 && view === "2d" && (
            <div className="absolute right-3 top-3 max-w-56 rounded-xl border border-border bg-card/90 p-2 text-[11px] backdrop-blur" data-testid="vastu">
              <p className="mb-1 font-semibold">Vastu</p>{s.genReport.vastu.map((v) => <p key={v.label} className={v.ok ? "text-emerald-300" : "text-amber-300"}>{v.ok ? "✓" : "✗"} {v.label}</p>)}
            </div>
          )}

          {view!=="walk" && view!=="elevation" && !interior && <div className="pointer-events-none absolute bottom-5 right-5 flex flex-col items-end"><VoiceBar /></div>}
        </main>

        <aside className={cn("shrink-0 overflow-y-auto border-l border-border bg-background md:block md:w-80",interior?"max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:h-[48dvh] max-md:rounded-t-2xl max-md:border-t":"hidden")}>
          {interior?<InteriorPanel close={()=>setInterior(false)}/>: <PropertiesPanel onInspect={(id) => s.setInspect({ id, mode: "solid" })} />}
        </aside>
      </div>

      <OptionsPage />
      <ImportDialog open={dlg === "import"} onClose={() => setDlg(null)}
        onPlan={(p) => { s.setPlan(p, { newDesign: true }); s.setCloudId(null); setViewIdx(0); setTool("select"); saveCloud(false, true); }}
        onImageLoaded={(p) => { s.setPlan(p, { newDesign: true }); s.setCloudId(null); setTool("calibrate"); saveCloud(false, true); }}
        onMultiFloor={() => { setNewWith("plans"); setDlg("new"); }} />
      <NewProjectDialog open={dlg === "new"} onClose={() => { setDlg(null); setNewWith(undefined); }} startWith={newWith}
        onFloorPlans={(l, results, scaled) => {
          s.setLevels(l, null, null, true); setViewIdx(0); saveCloud(false, true);
          const ready = results[0]?.ready;
          s.setView(ready ? "3d" : "2d"); setTool(ready ? "select" : l[0].underlay && !scaled ? "calibrate" : l[0].underlay ? "room" : "select");
          const todo = results.filter((r) => !r.ready).length;
          say(`${floorLabel(l.length)} built from your plans${todo ? `. ${todo === l.length ? "Trace the rooms on each floor" : `${todo} floor${todo > 1 ? "s" : ""} still need${todo > 1 ? "" : "s"} rooms traced`}; switch floors at the top left.` : ": every floor is in 3D."}`);
        }}
        onLevels={(l, r, req) => { setInterior(false); s.setLevels(l, r, req, true); s.setView("3d"); saveCloud(false, true); say(`Generated ${l.length > 1 ? `${l.length} floors` : "the plan"}. Check the dimensions and walkthrough before approval.`); }}
        onPlan={(p) => { s.setPlan(p, { label: "New room", newDesign: true }); s.setCloudId(null); s.setView("3d"); saveCloud(false, true); }}
        onImport={() => setDlg("import")} />
      <ShareDialog open={dlg === "share"} onClose={() => setDlg(null)} plan={plan} marginRate={s.marginRate} projectId={s.cloudId} />
      <ExportMenu open={dlg === "export"} onClose={() => setDlg(null)} tier={tier} onGate={gateTo} referralCode={referral} />
      <RevisionsDialog open={dlg === "revisions"} onClose={() => setDlg(null)} tier={tier} onGate={gateTo} />
      <UpgradeDialog open={upgradeOpen} onClose={() => setUpgradeOpen(false)} feature={gate} onUpgraded={setTier} />
    </div>
  );
}

function Banner({ children }: { children: React.ReactNode }) {
  return <div className="rounded-full border border-border bg-card/95 px-4 py-1.5 text-xs shadow-lg">{children}</div>;
}

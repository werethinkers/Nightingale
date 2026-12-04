"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Box, Cloud, FolderOpen, Layers, MousePointer2, Redo2, Ruler, Share2, SquareDashed, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/logo";
import { PlanCanvas, type Tool } from "@/components/studio/plan-canvas";
import { PropertiesPanel } from "@/components/studio/properties-panel";
import { VoiceBar } from "@/components/studio/voice-bar";
import { ImportDialog } from "@/components/studio/import-dialog";
import { ShareDialog } from "@/components/studio/share-dialog";
import { loadLocal, saveLocal, useStudio } from "@/lib/store";
import { checkPlan, type Plan } from "@/lib/plan";
import { splitViews } from "@/lib/cad";
import { parseLength, formatFtIn } from "@/lib/units";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";

function ToolBtn({ t, icon: Icon, label, tool, setTool }: { t: Tool; icon: React.ElementType; label: string; tool: Tool; setTool: (t: Tool) => void }) {
  return (
    <button onClick={() => setTool(t)} title={label} aria-label={label} aria-pressed={tool === t} data-testid={`tool-${t}`}
      className={cn("grid size-10 place-items-center rounded-lg transition-colors", tool === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
      <Icon className="size-4.5" />
    </button>
  );
}

const Plan3D = dynamic(() => import("@/components/studio/plan-3d"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-muted-foreground">Loading 3D…</div> });

export default function StudioPage() {
  const s = useStudio();
  const router = useRouter();
  const { plan, view, selectedId, highlightIds } = s;
  const [tool, setTool] = React.useState<Tool>("select");
  const [importOpen, setImportOpen] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [cal, setCal] = React.useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const [calText, setCalText] = React.useState("");
  const [calErr, setCalErr] = React.useState<string | null>(null);
  const [viewIdx, setViewIdx] = React.useState(0);
  const [saveMsg, setSaveMsg] = React.useState<string>("");
  const [user, setUser] = React.useState<{ email?: string } | null>(null);
  const loaded = React.useRef(false);

  // restore: ?project=<id> from cloud, else last local plan
  React.useEffect(() => {
    if (loaded.current) return; loaded.current = true;
    const id = new URLSearchParams(window.location.search).get("project");
    supabase().auth.getUser().then(({ data }) => setUser(data.user ? { email: data.user.email ?? undefined } : null)).catch(() => {});
    if (id) {
      supabase().from("ng_projects").select("id,plan").eq("id", id).single().then(({ data }) => {
        if (data) { s.setPlan(data.plan as Plan, { resetHistory: true }); s.setCloudId(data.id); }
      });
    } else {
      const local = loadLocal();
      if (local) s.setPlan(local, { resetHistory: true });
    }
  }, [s]);

  // local autosave (debounced)
  React.useEffect(() => {
    const t = setTimeout(() => { saveLocal(plan); setSaveMsg((m) => (m.startsWith("Saved to cloud") ? m : "Saved on this device")); }, 600);
    return () => clearTimeout(t);
  }, [plan]);

  // keyboard: undo/redo
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      if (e.key === "Escape") { setTool("select"); s.select(null); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [s]);

  const views = React.useMemo(() => (plan.cad ? splitViews(plan.cad) : []), [plan.cad]);
  const cadView = views.length ? views[Math.min(viewIdx, views.length - 1)] : null;
  const issueIds = React.useMemo(() => checkPlan(plan).flatMap((i) => i.ids), [plan]);

  const saveCloud = async () => {
    const { data } = await supabase().auth.getUser();
    if (!data.user) { router.push("/login?next=/studio"); return; }
    setSaveMsg("Saving…");
    const row = { name: plan.name, plan, updated_at: new Date().toISOString() };
    const res = s.cloudId
      ? await supabase().from("ng_projects").update(row).eq("id", s.cloudId).select("id").single()
      : await supabase().from("ng_projects").insert(row).select("id").single();
    if (res.error) { setSaveMsg("Cloud save failed: " + res.error.message); return; }
    s.setCloudId(res.data.id);
    setSaveMsg("Saved to cloud ✓");
  };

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
    });
    setCal(null); setCalText(""); setCalErr(null); setTool("room");
  };


  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {/* top bar */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3">
        <Link href="/" className="flex items-center gap-2 pr-2"><Logo className="size-7" /><span className="hidden font-semibold sm:inline">Nightingale</span></Link>
        <Input value={plan.name} onChange={(e) => s.update((p) => ({ ...p, name: e.target.value }))} className="h-8 max-w-64 border-transparent bg-transparent font-medium hover:border-border" aria-label="Project name" />
        <div className="mx-auto flex items-center rounded-lg border border-border p-0.5" role="tablist">
          {(["2d", "3d"] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} data-testid={`view-${v}`} onClick={() => s.setView(v)}
              className={cn("rounded-md px-3 py-1 text-xs font-semibold uppercase transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{v}</button>
          ))}
        </div>
        <span className="hidden text-xs text-muted-foreground lg:inline" data-testid="save-status">{saveMsg}</span>
        <Button variant="ghost" size="icon" onClick={s.undo} disabled={!s.past.length} aria-label="Undo"><Undo2 /></Button>
        <Button variant="ghost" size="icon" onClick={s.redo} disabled={!s.future.length} aria-label="Redo"><Redo2 /></Button>
        <Button variant="outline" size="sm" data-testid="open-import" onClick={() => setImportOpen(true)}><FolderOpen /> Import</Button>
        <Button variant="outline" size="sm" onClick={saveCloud} title={user ? `Signed in as ${user.email}` : "Sign in to save to cloud"}><Cloud /> {user ? "Save" : "Sign in to save"}</Button>
        <Button size="sm" data-testid="open-share" onClick={() => setShareOpen(true)}><Share2 /> Share</Button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* tools */}
        <aside className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border py-3">
          <ToolBtn tool={tool} setTool={setTool} t="select" icon={MousePointer2} label="Select / move (Esc)" />
          <ToolBtn tool={tool} setTool={setTool} t="room" icon={SquareDashed} label="Draw room" />
          {plan.underlay && <ToolBtn tool={tool} setTool={setTool} t="calibrate" icon={Ruler} label="Set scale from two points" />}
          <div className="my-2 h-px w-8 bg-border" />
          <button onClick={() => s.setView(view === "2d" ? "3d" : "2d")} title="Toggle 3D" aria-label="Toggle 3D" className="grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"><Box className="size-4.5" /></button>
        </aside>

        {/* canvas */}
        <main className="relative min-w-0 flex-1">
          {view === "2d" ? (
            <PlanCanvas
              plan={plan} selectedId={selectedId} highlightIds={highlightIds} issueIds={issueIds} tool={tool} cadView={cadView}
              onSelect={s.select} onDragStart={s.beginDrag} onDrag={s.dragUpdate} onDragEnd={s.endDrag}
              onRoomDrawn={(r) => { s.update((p) => { p.rooms.push(r); return p; }); s.select(r.id); }}
              onCalibrate={(a, b) => { setCal({ a, b }); setTool("select"); }}
            />
          ) : (
            <Plan3D plan={plan} highlightIds={highlightIds} cadView={cadView} />
          )}

          {/* banners */}
          <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center gap-2 px-4">
            {tool === "calibrate" && !cal && <Banner>Click the first end of a line whose real length you know, then the second end.</Banner>}
            {tool === "room" && <Banner>Drag to draw a room. Corners snap to 50 mm. Press Esc when done.</Banner>}
            {cal && (
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/95 p-3 shadow-xl">
                <span className="text-sm">Real length between the two points:</span>
                <Input data-testid="cal-input" autoFocus value={calText} onChange={(e) => setCalText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyCalibration()} placeholder={`e.g. 50'-0" or 15.24 m`} className="h-8 w-44 font-mono" />
                <Button size="sm" onClick={applyCalibration}>Set scale</Button>
                <Button size="sm" variant="ghost" onClick={() => setCal(null)}>Cancel</Button>
                {calErr && <span className="w-full text-xs text-destructive">{calErr}</span>}
              </div>
            )}
            {plan.underlay && tool === "select" && !cal && plan.rooms.length === 0 && (
              <div className="pointer-events-auto"><Button size="sm" onClick={() => setTool("calibrate")}><Ruler /> Set the scale first</Button></div>
            )}
          </div>

          {views.length > 1 && (
            <div className="absolute left-3 top-3 flex flex-col gap-1 rounded-xl border border-border bg-card/90 p-2 backdrop-blur" data-testid="cad-views">
              <span className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"><Layers className="mr-1 inline size-3" />Drawings in file</span>
              {views.map((v, i) => (
                <button key={i} onClick={() => setViewIdx(i)} className={cn("rounded-md px-2 py-1 text-left text-xs", i === viewIdx ? "bg-primary/20 text-foreground" : "text-muted-foreground hover:bg-secondary")}>{v.name}</button>
              ))}
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
            <VoiceBar />
          </div>
        </main>

        {/* properties */}
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-border md:block">
          <PropertiesPanel />
        </aside>
      </div>

      <ImportDialog
        open={importOpen} onClose={() => setImportOpen(false)}
        onPlan={(p) => { s.setPlan(p); s.setCloudId(null); setViewIdx(0); setTool("select"); }}
        onImageLoaded={(p) => { s.setPlan(p); s.setCloudId(null); setTool("calibrate"); }}
      />
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} plan={plan} />
    </div>
  );
}

function Banner({ children }: { children: React.ReactNode }) {
  return <div className="rounded-full border border-border bg-card/95 px-4 py-1.5 text-xs shadow-lg">{children}</div>;
}

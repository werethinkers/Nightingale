"use client";
/* eslint-disable react-hooks/static-components -- Item is a render helper closing over the menu state; it holds no state of its own */
// Outputs: plan PDF and DXF, BOQ (xlsx + PDF), shop drawings (PDF + DXF, blueprint/white, A1–A3),
// UHD renders from 4 angles, fly-through video, the "Designed with Nightingale" image, and the whole
// project as a zip arranged floor → room.
import * as React from "react";
import { Download, FileArchive, FileSpreadsheet, FileText, Film, Image as ImageIcon, Lock, PenTool, Share } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useStudio } from "@/lib/store";
import { FURNITURE_CATALOG } from "@/lib/furniture";
import { can, type Feature, type Tier } from "@/lib/tiers";
import type { SheetSize } from "@/lib/dxf";
import { cn } from "@/lib/utils";

export function ExportMenu({ open, onClose, tier, onGate, referralCode }: { open: boolean; onClose: () => void; tier: Tier; onGate: (f: Feature) => void; referralCode?: string }) {
  const { plan, selectedId, marginRate, setView } = useStudio();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [renders, setRenders] = React.useState<string[]>([]);
  const [video, setVideo] = React.useState<string | null>(null);
  const [ext,setExt]=React.useState("webm");
  React.useEffect(()=>()=>{if(video)URL.revokeObjectURL(video);},[video]);
  const [sheet, setSheet] = React.useState<SheetSize>("A2");
  const [style, setStyle] = React.useState<"blueprint" | "white">("blueprint");
  const [zipStep, setZipStep] = React.useState<string | null>(null);
  const furn = plan.furniture.filter((f) => !["car", "plant", "rug", "toilet-wc", "basin", "shower"].includes(f.kind));
  const [fid, setFid] = React.useState<string>("");
  React.useEffect(() => { if (open) setFid(plan.furniture.some((f) => f.id === selectedId) ? selectedId! : furn[0]?.id ?? ""); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = plan.furniture.find((x) => x.id === fid);

  const run = async (key: string, feature: Feature | null, fn: () => Promise<unknown> | unknown) => {
    if (feature && !can(tier, feature)) { onGate(feature); return; }
    setBusy(key); setMsg(null);
    try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : "Export failed."); } finally { setBusy(null); }
  };
  const ex = () => import("@/lib/exports");
  const need3d = async () => { if (!["iso", "3d", "walk", "elevation"].includes(useStudio.getState().view)) { setView("3d"); await new Promise((r) => setTimeout(r, 1800)); } };
  const projectZip = async () => {
    const st = useStudio.getState();
    const levels = st.levels ? st.levels.map((p, i) => (i === st.levelIndex ? st.plan : p)) : [st.plan];
    // a picture of the front for the Whole building folder
    const before = st.view;
    setZipStep("Drawing the front elevation…");
    if (before !== "elevation") { setView("elevation"); await new Promise((r) => setTimeout(r, 1800)); }
    const elevation = await (await import("@/components/studio/plan-3d")).requestFrontElevation(2048).catch(() => null);
    if (before !== "elevation") setView(before);
    const { projectZip: make } = await import("@/lib/project-zip");
    const parts = { dxf: can(tier, "dxf"), boq: can(tier, "boq"), shop: can(tier, "shop-drawing") };
    const z = await make(levels, parts, { requirements: st.requirements, renders, elevation, marginRate }, (d, t) => setZipStep(`Making file ${d} of ${t}…`));
    (await ex()).download(z.blob, z.name, "application/zip");
    setZipStep(null);
    setMsg(null);
  };

  const Item = ({ k, icon: Icon, title, sub, feature, onClick }: { k: string; icon: React.ElementType; title: string; sub: string; feature: Feature | null; onClick: () => void }) => {
    const locked = feature && !can(tier, feature);
    return (
      <button onClick={onClick} disabled={!!busy} data-testid={`export-${k}`} className="flex w-full items-start gap-3 rounded-lg border border-border p-3 text-left hover:border-pink-500/50 disabled:opacity-60">
        <Icon className="mt-0.5 size-4 shrink-0 text-pink-300" />
        <span className="flex-1"><span className="flex items-center gap-1.5 text-sm font-medium">{title}{locked && <Lock className="size-3 text-muted-foreground" />}</span><span className="block text-xs text-muted-foreground">{busy === k ? "Working…" : sub}</span></span>
      </button>
    );
  };
  return (
    <Dialog open={open} onClose={onClose} title="Export and share" description="Every file comes from the same plan, so drawings, quantities and cost always agree." className="max-w-3xl">
      <button onClick={() => run("zip", null, async () => { try { await projectZip(); } finally { setZipStep(null); } })} disabled={!!busy} data-testid="export-zip"
        className="mb-2 flex w-full items-start gap-3 rounded-lg border border-pink-500/40 bg-pink-500/5 p-3 text-left hover:border-pink-500 disabled:opacity-60">
        <FileArchive className="mt-0.5 size-5 shrink-0 text-pink-300" />
        <span className="flex-1">
          <span className="block text-sm font-medium">Full project export · ZIP</span>
          <span className="block text-xs text-muted-foreground">{busy === "zip" ? zipStep ?? "Working…" : "A folder for each floor, then one for each room with its details, furniture list and shop drawings. Plans, DXF, BOQ, front elevation and requirements included."}</span>
          {!can(tier, "dxf") || !can(tier, "boq") || !can(tier, "shop-drawing") ? <span className="mt-1 block text-[11px] text-muted-foreground">Your plan leaves out {[!can(tier, "dxf") && "DXF", !can(tier, "boq") && "BOQ", !can(tier, "shop-drawing") && "shop drawings"].filter(Boolean).join(", ")}; the Read me file says so.</span> : null}
        </span>
      </button>
      <div className="grid gap-2 sm:grid-cols-2">
        <Item k="pdf" icon={FileText} title="Plan PDF" sub="Scaled plan, room schedule, estimate, title block" feature={null} onClick={() => run("pdf", null, async () => (await ex()).exportPlanPdf(plan, { marginRate }))} />
        <Item k="dxf" icon={PenTool} title="DXF for AutoCAD" sub="Layers WALLS, DOORS, WINDOWS, FURNITURE, DIMENSIONS, ANNOTATIONS · mm" feature="dxf" onClick={() => run("dxf", "dxf", async () => (await ex()).exportDxf(plan))} />
        <Item k="boq-xlsx" icon={FileSpreadsheet} title="BOQ · Excel" sub="Summary, BOQ with formulas, furniture BOM, rooms" feature="boq" onClick={() => run("boq-xlsx", "boq", async () => (await ex()).exportBoqXlsx(plan, marginRate))} />
        <Item k="boq-pdf" icon={FileText} title="BOQ · PDF" sub="Line items, rates, GST and total" feature="boq" onClick={() => run("boq-pdf", "boq", async () => (await ex()).exportBoqPdf(plan, marginRate))} />
        <Item k="render-2k" icon={ImageIcon} title="Renders · 2048 px" sub="4 angles with shadows" feature={null} onClick={() => run("render-2k", null, async () => { await need3d(); const { requestRenders } = await import("@/components/studio/plan-3d"); setRenders(await requestRenders(2048)); })} />
        <Item k="render-4k" icon={ImageIcon} title="Renders · 4096 px (UHD)" sub="4 angles for print and clients" feature="render-4k" onClick={() => run("render-4k", "render-4k", async () => { await need3d(); const { requestRenders } = await import("@/components/studio/plan-3d"); setRenders(await requestRenders(4096)); })} />
        <Item k="video" icon={Film} title="Fly-through video" sub="Record a clear route on this floor" feature="flythrough" onClick={() => run("video", "flythrough", async () => { setView("walk"); const { requestFlythrough } = await import("@/components/studio/plan-3d"); const b = await requestFlythrough(); if (!b) throw new Error("No recording. Check the route and browser recording support."); setExt(b.type.includes("mp4")?"mp4":"webm"); setVideo(URL.createObjectURL(b)); })} />
        <Item k="referral" icon={Share} title="“Designed with Nightingale” image" sub="1200 × 630 PNG for Instagram, LinkedIn, WhatsApp" feature={null} onClick={() => run("referral", null, async () => { const e = await ex(); e.download(await e.referralPng(plan, referralCode ?? "guest", renders[0]), "designed-with-nightingale.png"); if (referralCode) (await import("@/lib/supabase")).supabase().rpc("ng_log_referral", { p_code: referralCode, p_kind: "share" }).then(() => {}, () => {}); })} />
      </div>

      <div className="mt-4 rounded-xl border border-border p-3" data-testid="shop-drawing">
        <p className="mb-2 text-sm font-medium">Shop drawing for the workshop</p>
        {furn.length ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={fid} onChange={(e) => setFid(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2" aria-label="Piece">
              {furn.map((x) => <option key={x.id} value={x.id}>{FURNITURE_CATALOG[x.kind].code ?? ""} {FURNITURE_CATALOG[x.kind].name}</option>)}
            </select>
            {(["A1", "A2", "A3"] as const).map((s) => <button key={s} onClick={() => setSheet(s)} className={cn("rounded-md border px-2 py-1", sheet === s ? "border-pink-500 bg-pink-500/10" : "border-border")}>{s}</button>)}
            {(["blueprint", "white"] as const).map((s) => <button key={s} onClick={() => setStyle(s)} className={cn("rounded-md border px-2 py-1 capitalize", style === s ? "border-pink-500 bg-pink-500/10" : "border-border")}>{s}</button>)}
            <Button size="sm" variant="outline" disabled={!f || !!busy} data-testid="shop-pdf" onClick={() => f && run("shop-pdf", "shop-drawing", async () => (await ex()).exportShopPdf(plan, f, { sheet, style }))}><Download /> PDF</Button>
            <Button size="sm" variant="outline" disabled={!f || !!busy} data-testid="shop-dxf" onClick={() => f && run("shop-dxf", "shop-drawing", async () => (await ex()).exportShopDxf(plan, f, sheet))}><Download /> DXF</Button>
          </div>
        ) : <p className="text-xs text-muted-foreground">Add a sofa, bed, chair, table or storage unit first.</p>}
        <p className="mt-2 text-[11px] text-muted-foreground">Front, side, plan and section views, balloons matching the BOM numbers, finish schedule and title block.</p>
      </div>

      {msg && <p className="mt-3 rounded-md bg-red-500/10 p-2 text-sm text-red-300">{msg}</p>}
      {!!renders.length && (
        <div className="mt-4 grid grid-cols-2 gap-2" data-testid="renders">
          {renders.map((r, i) => <a key={i} href={r} download={`render-${i + 1}.png`} className="overflow-hidden rounded-lg border border-border"><img src={r} alt={`Render angle ${i + 1}`} className="w-full" /></a>)}
        </div>
      )}
      {video && <div className="mt-4"><video src={video} controls className="w-full rounded-lg" /><a href={video} download={"fly-through."+ext} className="mt-1 inline-block text-xs text-pink-300 underline">Download video</a></div>}
    </Dialog>
  );
}

"use client";
import * as React from "react";
import { ArrowLeft, ArrowRight, Box, FileText, Image as Picture, PencilRuler, ZoomIn, ZoomOut } from "lucide-react";
import { dxf, readBack } from "@/lib/maker/cad";
import { dae } from "@/lib/maker/model3d";
import { fileName } from "@/lib/maker/files";
import { fmt, type Design } from "@/lib/maker/model";
import { darkSvg, pdf, png, svg } from "@/lib/maker/render";
import { sheets, type Meta } from "@/lib/maker/sheets";
import { download } from "@/lib/exports";
import { Mark } from "./bits";
import { askDwg, useDwg } from "./account";
import { useDwgAsk } from "./dwg-ask";
import { photographs } from "./geometry";
import type { Check } from "@/lib/maker/checks";

export function CadStep({ id, free, design: d, meta, onBack, onNext }: { id: string; /** Nothing is charged to this person. */ free: boolean; design: Design; meta: Meta; onBack: () => void; onNext: () => void }) {
  const [page, setPage] = React.useState(0), [zoom, setZoom] = React.useState(1), [busy, setBusy] = React.useState(false), hasDwg = useDwg(), consent = useDwgAsk(free), [dwg, setDwg] = React.useState(false), [error, setError] = React.useState<string | null>(null);
  const all = React.useMemo(() => { const s = sheets(d, { ...meta, ...photographs(d) }), file = dxf(s), back = readBack(file); return { s, file, back, svg: s.map(svg) }; }, [d, meta]);
  const whole = [d.W, d.D, d.H].every((v) => all.back.values.some((q) => Math.abs(q - v) < 0.05)), read: Check[] = [
    { id: "read", label: "CAD dimensions match the lines", state: all.back.wrong ? "fail" : "ok", detail: all.back.wrong ? `${all.back.wrong} of ${all.back.count} do not match` : `${all.back.count} read back from the finished file, all exact` },
    { id: "whole", label: "Overall sizes are in the CAD file", state: whole ? "ok" : "fail", detail: `${fmt(d.W)} × ${fmt(d.D)} × ${fmt(d.H)} mm` }];
  const checks = [...read, ...meta.checks], fail = checks.filter((c) => c.state === "fail").length, note = checks.filter((c) => c.state === "advice").length, name = fileName(d);
  const savePdf = async () => { setBusy(true); setError(null); try { download(await pdf(all.s, d.name), `${name}.pdf`, "application/pdf"); } catch { setError("The PDF could not be made. Try again."); } finally { setBusy(false); } };
  const saveDwg = async () => { setError(null); try { if ((await consent.ask("No, don’t make it")) !== "yes") return; setDwg(true); download(await askDwg({ design: id, name: d.name, dxf: all.file }), `${name}.dwg`); } catch (e) { setError((e as Error).message); } finally { setDwg(false); } };
  const savePng = async () => { setBusy(true); setError(null); try { download(await png(darkSvg(all.s[0]), all.s[0]), `${name}-cad-sheet.png`, "image/png"); } catch { setError("The picture could not be made. Try again."); } finally { setBusy(false); } };
  return (
    <main className="mk-main" style={{ maxWidth: 1480, paddingTop: 28 }}>{consent.dialog}
      <div className="mk-two">
        <section>
          <div className="mk-row" style={{ justifyContent: "space-between", marginBottom: 14 }}><div className="mk-seg" style={{ maxWidth: "100%", overflowX: "auto" }}>{all.s.map((s, i) => <button key={i} aria-pressed={page === i} onClick={() => setPage(i)} style={{ whiteSpace: "nowrap" }}>{s.title}</button>)}</div><div className="mk-row"><button className="mk-btn line quiet" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(zoom / 1.5)}><ZoomOut /></button><button className="mk-btn line quiet" aria-label="Zoom in" disabled={zoom > 3} onClick={() => setZoom(zoom * 1.5)}><ZoomIn /></button></div></div>
          <div className="mk-view" tabIndex={0} aria-label="Drawing"><div className="mk-paper" style={{ width: `${zoom * 100}%`, border: 0 }} dangerouslySetInnerHTML={{ __html: all.svg[page] }} /></div>
        </section>
        <aside className="mk-stack" style={{ gap: 16 }}>
          <div className="mk-panel"><h2>{fail ? "This drawing needs a fix" : "Checked and ready"}</h2><p className="muted small" style={{ marginTop: 4 }}>{checks.length - fail - note} checks passed{note ? `, ${note} to note` : ""}{fail ? `, ${fail} to fix` : ""}</p>
            <div className="mk-stack" style={{ marginTop: 16 }}>{hasDwg && <button className="mk-btn terra" disabled={dwg || !!fail} onClick={saveDwg} data-testid="dwg"><PencilRuler />{dwg ? "AutoCAD is saving it, up to a minute" : "AutoCAD drawing (DWG)"}</button>}<button className={`mk-btn ${hasDwg ? "line" : "terra"}`} disabled={!!fail} onClick={() => download(all.file, `${name}.dxf`, "application/dxf")} data-testid="dxf"><PencilRuler />CAD drawing (DXF)</button><button className="mk-btn line" disabled={busy || !!fail} onClick={savePdf} data-testid="pdf"><FileText />{busy ? "Making PDF" : "Drawings and making guide (PDF)"}</button><button className="mk-btn line" disabled={busy || !!fail} onClick={savePng} data-testid="png"><Picture />CAD sheet, dark (PNG)</button><button className="mk-btn line" disabled={!!fail} onClick={() => download(dae(d), `${name}.dae`, "model/vnd.collada+xml")} data-testid="dae"><Box />3D model (DAE)</button></div>
            <p className="muted small" style={{ marginTop: 12 }}>{hasDwg ? `The DWG is saved by AutoCAD itself${free ? "" : ", and charged to your wallet. We show the price and ask you first"}. The DXF is for Vectorworks and other CAD programs${free ? "" : ", and is always free"}.` : "The DXF is for AutoCAD and Vectorworks."} The DAE is for SketchUp Pro’s Import command.</p>{error && <p className="mk-alert" role="alert">{error}</p>}</div>
          <div className="mk-foot" style={{ padding: 0, border: 0, background: "none", position: "static" }}><button className="mk-btn line quiet" onClick={onBack} aria-label="Back to design"><ArrowLeft /></button><button className="mk-btn dark grow" onClick={onNext} data-testid="to-boq">Quantities and cost<ArrowRight /></button></div>
          <div className="mk-panel"><h3>What was checked</h3><ul className="mk-checks">{checks.map((c) => <li key={c.id} className={c.state}><Mark state={c.state} /><div><b>{c.label}</b><span className="muted">{c.detail}</span></div></li>)}</ul></div>
        </aside>
      </div>
    </main>
  );
}

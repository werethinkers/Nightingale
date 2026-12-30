"use client";
import * as React from "react";
import { askDwg, useDwg } from "./account";
import { useDwgAsk } from "./dwg-ask";
import { photographs } from "./geometry";
import { ArrowLeft, FileSpreadsheet, PackageCheck } from "lucide-react";
import { boq } from "@/lib/maker/boq";
import { bundle, fileName, xlsx } from "@/lib/maker/files";
import { MATS, SHEET, type Design } from "@/lib/maker/model";
import { fmt2, type Meta } from "@/lib/maker/sheets";
import { RATE_CARDS } from "@/lib/library";
import { download } from "@/lib/exports";
import { rupees } from "./bits";

export type Order = { pieces: number; city: string; margin: number; rates: Record<string, number> };
export function BoqStep({ id, free, design: d, meta, photo, order, setOrder, onBack }: { id: string; free: boolean; design: Design; meta: Meta; photo?: string; order: Order; setOrder: (o: Order) => void; onBack: () => void }) {
  const [text, setText] = React.useState(String(order.pieces)), [busy, setBusy] = React.useState<string | null>(null), [error, setError] = React.useState<string | null>(null), hasDwg = useDwg(), consent = useDwgAsk(free), [pick, setPick] = React.useState<boolean | null>(null), withDwg = hasDwg && (pick ?? free), [seen, setSeen] = React.useState(order.pieces);
  if (seen !== order.pieces) { setSeen(order.pieces); setText(String(order.pieces)); } // also changes by voice
  const b = React.useMemo(() => boq(d, order.pieces, order), [d, order]), one = React.useMemo(() => boq(d, 1, order), [d, order]), each = b.total / b.pieces, saved = one.total - each, groups = [...new Set(b.rows.map((r) => r.group))];
  const run = async (id: string, f: () => Promise<Blob>, name: string) => { setBusy(id); setError(null); try { download(await f(), name); } catch { setError("The file could not be made. Try again."); } finally { setBusy(null); } };
  const everything = async () => {
    let dwg = false; if (withDwg) { setError(null); try { const a = await consent.ask("No, download without the DWG"); if (!a) return; dwg = a === "yes"; if (!dwg) setPick(false); } catch (e) { setError((e as Error).message); return; } }
    await run("zip", () => bundle(d, b, { ...meta, ...photographs(d) }, photo, dwg ? (f) => askDwg({ design: id, name: d.name, dxf: f }).catch((e: Error) => { setError(`The download has the DXF but not the DWG. ${e.message}`); return null; }) : undefined), `${fileName(d)}.zip`);
  };
  return (
    <main className="mk-main" style={{ maxWidth: 1360, paddingTop: 28 }}>{consent.dialog}
      <div className="mk-two">
        <section className="mk-panel" style={{ overflowX: "auto" }}>
          <h2>Bill of quantities</h2><p className="muted small">{d.name}, {b.pieces} {b.pieces === 1 ? "piece" : "pieces"}. Rates are estimates, so change any that you know.</p>
          <table className="mk-table" style={{ marginTop: 8 }}><thead><tr><th>Item</th><th className="r hide">For 1</th><th className="r">Buy</th><th className="r">Rate, ₹</th><th className="r">Amount</th></tr></thead>
            <tbody>{groups.map((g) => <React.Fragment key={g}><tr className="g"><td colSpan={4}>{g}</td><td className="hide" /></tr>{b.rows.filter((r) => r.group === g).map((r) => <tr key={r.id}><td>{r.item}{r.spec && <span>{r.spec}</span>}</td><td className="r hide">{fmt2(r.perPiece)}</td><td className="r">{fmt2(r.buy)} {r.unit}</td><td className="r"><input key={`${r.id}-${r.rate}`} defaultValue={r.rate} inputMode="decimal" aria-label={`Rate for ${r.item}`} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value.trim() && Number.isFinite(v) && v >= 0) { if (v !== r.rate) setOrder({ ...order, rates: { ...order.rates, [r.id]: v } }); } else e.target.value = String(r.rate); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></td><td className="r">{rupees(r.amount)}</td></tr>)}</React.Fragment>)}</tbody>
            <tfoot><tr><td colSpan={3} style={{ paddingTop: 18 }}>Materials and labour</td><td className="hide" /><td className="r" style={{ paddingTop: 18 }}>{rupees(b.cost)}</td></tr><tr><td colSpan={3}>Contingency {b.contingency}%</td><td className="hide" /><td className="r">{rupees(b.contingencyAmount)}</td></tr><tr><td colSpan={3}>Workshop margin {b.margin}%</td><td className="hide" /><td className="r">{rupees(b.marginAmount)}</td></tr><tr><td colSpan={3}>GST 18%</td><td className="hide" /><td className="r">{rupees(b.gst)}</td></tr><tr className="t"><td colSpan={2}>Total</td><td className="hide" /><td className="r" colSpan={2} data-testid="total">{rupees(b.total)}</td></tr></tfoot></table>
          {b.layouts.length > 0 && <div style={{ marginTop: 36 }}><h2>How to cut the boards</h2><p className="muted small">Part numbers match the design sheet. A 4 mm saw cut is allowed between parts.</p>{b.layouts.map((l) => <div key={l.mat} style={{ marginTop: 20 }}><h3>{MATS[l.mat].name}, {l.sheets.length} {l.sheets.length === 1 ? "sheet" : "sheets"}, {Math.round(l.used * 100)}% used</h3><div className="mk-cuts">{l.sheets.slice(0, 6).map((s, i) => <svg key={i} viewBox={`0 0 ${SHEET[0]} ${SHEET[1]}`} role="img" aria-label={`${MATS[l.mat].name} sheet ${i + 1}`}><rect width={SHEET[0]} height={SHEET[1]} fill="#E6DAC4" />{s.map((q, j) => <g key={j}><rect x={q.x} y={q.y} width={q.w} height={q.h} fill="#FFFDF8" stroke="#6B6054" strokeWidth="6" />{q.h > 90 && q.w > 90 && <text x={q.x + q.w / 2} y={q.y + q.h / 2 + 32} textAnchor="middle" fontSize="92" fill="#241E18">{q.no}</text>}</g>)}</svg>)}</div>{l.sheets.length > 6 && <p className="muted small" style={{ marginTop: 8 }}>Showing the first 6 of {l.sheets.length} sheets.</p>}</div>)}</div>}
        </section>
        <aside className="mk-stack" style={{ gap: 16 }}>
          <div className="mk-panel mk-stack" style={{ gap: 14 }}>
            <label className="mk-field">How many pieces?<input value={text} inputMode="numeric" data-testid="pieces" onChange={(e) => { const s = e.target.value.replace(/\D/g, "").slice(0, 3); setText(s); const n = Number(s); if (n >= 1 && n <= 500) { setSeen(n); setOrder({ ...order, pieces: n }); } }} onBlur={() => setText(String(order.pieces))} />{Number(text) > 500 && <span style={{ color: "var(--red)" }}>Up to 500 pieces at a time.</span>}</label>
            <label className="mk-field">City for rates<select value={order.city} onChange={(e) => setOrder({ ...order, city: e.target.value, rates: {} })}>{RATE_CARDS.map((c) => <option key={c.city}>{c.city}</option>)}</select></label>
            <label className="mk-field">Workshop margin, %<input type="number" min={0} max={100} value={order.margin} onChange={(e) => setOrder({ ...order, margin: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} /></label>
          </div>
          <div className="mk-panel"><p className="muted small">Price for each piece, with GST</p><p className="display" style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.2 }} data-testid="each">{rupees(each)}</p>{b.pieces > 1 && saved > 1 && <p className="small" style={{ color: "var(--olive)" }}>{rupees(saved)} less than making one, from shared boards and setting out.</p>}
            {hasDwg && <label className="small" style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 18 }}><input type="checkbox" checked={withDwg} onChange={(e) => setPick(e.target.checked)} data-testid="with-dwg" style={{ marginTop: 3 }} /><span>Include the AutoCAD drawing (DWG){!free && <span className="muted">. This costs money, so we show the price and ask you first</span>}</span></label>}
            <div className="mk-stack" style={{ marginTop: 18 }}><button className="mk-btn terra" disabled={!!busy} onClick={everything} data-testid="zip"><PackageCheck />{busy === "zip" ? "Packing files" : "Download everything"}</button><button className="mk-btn line" disabled={!!busy} onClick={() => run("x", () => xlsx(d, b), `${fileName(d)}-boq.xlsx`)} data-testid="xlsx"><FileSpreadsheet />{busy === "x" ? "Making sheet" : "Workbook in Excel"}</button><button className="mk-btn quiet" onClick={onBack}><ArrowLeft />CAD drawing</button></div>{error && <p className="mk-alert" role="alert">{error}</p>}</div>
        </aside>
      </div>
    </main>
  );
}

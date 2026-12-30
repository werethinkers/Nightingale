// Everything the user can take away, made in the browser from the same design.
import { zipBytes, type ZipFile } from "../zip";
import { dae } from "./model3d";
import { dxf } from "./cad";
import { darkSvg, pdf, png, svg } from "./render";
import { sheets, type Meta } from "./sheets";
import { cutSize, fmt, qtyOf, MATS, type Design } from "./model";
import { cutList, foamList, inches, layerGuide, masterSizes, phases, qualityChecks, tolerances, trims } from "./guide";
import type { Boq } from "./boq";

export const fileName = (d: Design) => `arqzen-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Math.round(d.W)}x${Math.round(d.D)}x${Math.round(d.H)}`;

export async function xlsx(d: Design, b: Boq): Promise<Blob> {
  const { default: X } = await import("exceljs"), wb = new X.Workbook(); wb.creator = "Arqzen"; const N = b.pieces, many = `${N} ${N === 1 ? "piece" : "pieces"}`;
  const money = "[$₹-4009] #,##,##0", solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } }), wrapText = { wrapText: true, vertical: "top" as const };
  /** A titled sheet with a frozen, printable heading row. */
  const tab = (name: string, title: string, note: string, cols: [string, number][]) => {
    const w = wb.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }); w.columns = cols.map((c) => ({ width: c[1] }));
    w.addRow([title]).font = { bold: true, size: 14 }; w.addRow([note]).font = { color: { argb: "FF6F675C" } }; w.addRow([]); const h = w.addRow(cols.map((c) => c[0])); h.font = { bold: true }; h.alignment = wrapText; h.eachCell((c) => { c.fill = solid("FFECE7DD"); }); w.views = [{ state: "frozen", ySplit: 4 }]; w.pageSetup.printTitlesRow = "4:4"; return w;
  };
  const size = `${fmt(d.W)} × ${fmt(d.D)} × ${fmt(d.H)} mm (${inches(d.W)} × ${inches(d.D)} × ${inches(d.H)} in)`;
  const w = tab("BOQ and cost", `${d.name}, ${size}`, `${many}, ${b.city} rates. Estimate: get supplier quotes before ordering.`, [["Item code", 11], ["Material", 36], ["Technical specification", 46], ["Unit", 9], ["Needed for 1", 13], [`Buy for ${N}`, 13], ["Rate (₹)", 13], ["Amount (₹)", 16]]);
  const sums: number[] = [], line = (label: string, formula: string, result: number, bold = false) => { const r = w.addRow(["", label, "", "", "", "", "", { formula, result }]); r.font = { bold }; return w.rowCount; };
  for (const g of [...new Set(b.rows.map((r) => r.group))]) {
    const rs = b.rows.filter((r) => r.group === g), head = w.addRow(["", g]); head.font = { bold: true }; for (let c = 1; c <= 8; c++) head.getCell(c).fill = solid("FFF6F1E8"); const from = w.rowCount + 1;
    for (const r of rs) { const n = w.rowCount + 1; w.addRow([r.code, r.item, r.spec, r.unit, r.perPiece, r.buy, r.rate, { formula: `ROUND(F${n}*G${n},0)`, result: r.amount }]).alignment = wrapText; }
    sums.push(line(`Subtotal, ${g.toLowerCase()}`, `SUM(H${from}:H${w.rowCount})`, rs.reduce((s, r) => s + r.amount, 0), true));
  }
  w.addRow([]); const c = line("Materials and labour", sums.map((n) => `H${n}`).join("+"), b.cost, true), k = line(`Contingency ${b.contingency}%`, `ROUND(H${c}*${b.contingency}/100,0)`, b.contingencyAmount), m = line(`Workshop margin ${b.margin}%`, `ROUND(H${c}*${b.margin}/100,0)`, b.marginAmount), g = line("GST 18%", `ROUND((H${c}+H${k}+H${m})*0.18,0)`, b.gst), t = line(`Grand total for ${many}`, `H${c}+H${k}+H${m}+H${g}`, b.total, true); line("Price for each piece", `H${t}/${N}`, b.total / N, true);
  for (const i of [5, 6]) w.getColumn(i).numFmt = "0.##"; for (const i of [7, 8]) w.getColumn(i).numFmt = money;

  const p = tab("Carpenter cut list", "Carpenter cut list", "Finished sizes in mm. Curved parts show the blank. Part IDs match the exploded view.", [["Part ID", 9], ["Component", 38], ["Material", 28], ["Length", 11], ["Width", 11], ["Thickness", 11], ["Qty for 1", 10], [`Qty for ${N}`, 11], ["Joinery and shaping", 70]]);
  for (const q of cutList(d)) { const n = p.rowCount + 1; p.addRow([q.id, q.name, q.material, q.l, q.w, q.t, q.qty, { formula: `G${n}*${N}`, result: q.qty * N }, q.how]).alignment = wrapText; }
  const foam = foamList(d), trim = trims(d);
  if (foam.length) {
    const f = tab("Foam and upholstery", "Foam and upholstery cut sheet", "Finished sizes in mm. Cut foam 5 mm over so covers stay full. Covers fixed to the frame show the overall size they wrap.", [["Part ID", 9], ["Component", 32], ["Foam or fill", 34], ["Length", 11], ["Width", 11], ["Thickness", 11], ["Qty for 1", 10], [`Qty for ${N}`, 11], ["Wrap", 44], ["Cover", 24], ["Closing", 40], ["Feel", 22]]);
    for (const q of foam) { const n = f.rowCount + 1; f.addRow([q.id, q.name, q.fill, q.l, q.w, q.t, q.qty, { formula: `G${n}*${N}`, result: q.qty * N }, q.wrap, q.cover === "Main fabric" ? b.rows.find((r) => r.id === "fabric")?.item ?? q.cover : q.cover, q.closure, q.feel]).alignment = wrapText; }
    if (trim.length) { f.addRow([]); const h = f.addRow(["", "Trim and webbing", "How", "Metres for 1", `Metres for ${N}`]); h.font = { bold: true }; for (const q of trim) { const n = f.rowCount + 1; f.addRow(["", q.name, q.note, q.metres, { formula: `D${n}*${N}`, result: q.metres * N }]).alignment = wrapText; } }
  }
  const s = tab("Sizes and making guide", "Master sizes", tolerances(d), [["Size", 40], ["mm", 12], ["inches", 12], ["", 80]]);
  for (const q of masterSizes(d)) { const n = s.rowCount + 1; s.addRow([q.name, Math.round(q.mm * 10) / 10, { formula: `ROUND(B${n}/25.4,1)`, result: Math.round((q.mm / 25.4) * 10) / 10 }]); }
  const steps = (title: string, list: string[]) => { s.addRow([]); s.addRow([title]).font = { bold: true }; list.forEach((q, i) => { const r = s.addRow([`${i + 1}. ${q}`]); s.mergeCells(r.number, 1, r.number, 4); r.alignment = wrapText; r.height = q.length > 135 ? 30 : 15; }); };
  phases(d).forEach((q, i) => steps(`${i + 1}. ${q.title}`, q.steps)); steps("Checks before dispatch", qualityChecks(d));
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function bundle(d: Design, b: Boq, meta: Meta, photo?: string, toDwg?: (dxf: string) => Promise<Blob | null>): Promise<Blob> {
  const root = fileName(d), bytes = async (q: Blob) => new Uint8Array(await q.arrayBuffer()), f: ZipFile[] = [];
  if (photo) f.push({ path: `${root}/1-photo.jpg`, data: Uint8Array.from(atob(photo.split(",")[1]), (c) => c.charCodeAt(0)) });
  const drawn = sheets(d, meta), cad = dxf(drawn), native = toDwg ? await toDwg(cad) : null, page = (t: string) => drawn.find((q) => q.title === t)!, exploded = meta.shot?.src;
  f.push({ path: `${root}/2-3d-views.png`, data: await bytes(await png(svg(page("3D views")), page("3D views"))) });
  if (exploded) f.push({ path: `${root}/3-exploded-view.png`, data: Uint8Array.from(atob(exploded.split(",")[1]), (c) => c.charCodeAt(0)) });
  f.push({ path: `${root}/4-drawings-and-making-guide.pdf`, data: await bytes(await pdf(sheets(d, meta, b), d.name)) }, { path: `${root}/5-cad-design-sheet.png`, data: await bytes(await png(darkSvg(drawn[0]), drawn[0])) }, { path: `${root}/cad/cad-drawing.dxf`, data: cad }, { path: `${root}/cad/layer-guide.txt`, data: layerGuide(d) }, { path: `${root}/6-3d-model.dae`, data: dae(d) }, { path: `${root}/7-boq-and-cut-lists.xlsx`, data: await bytes(await xlsx(d, b)) },
    { path: `${root}/8-design-data.json`, data: JSON.stringify({ made_with: "Arqzen", date: meta.date, product: d.name, template: d.template, settings: d.params, size_mm: { width: d.W, depth: d.D, height: d.H }, checks: meta.checks, parts: d.parts.map((p) => ({ no: p.no, name: p.name, material: MATS[p.mat].name, qty: qtyOf(p), finished_size_mm: cutSize(p) })) }, null, 2) });
  if (native) f.push({ path: `${root}/cad/cad-drawing.dwg`, data: await bytes(native) });
  return new Blob([zipBytes(f) as BlobPart], { type: "application/zip" });
}

"use client";
// Browser exports. All of them read the same Plan object, so they always match the screen.
import { type Plan, type Furniture, openingGeom, roomAreaSqm, roomAreaSqft, wallMat, floorMat } from "./plan";
import { wallSegments } from "./walls";
import { costPlan, formatINR } from "./cost";
import { FURNITURE_CATALOG, buildComponents, bom } from "./furniture";
import { MATERIAL_BY_ID } from "./library";
import { planToDxf, shopDrawingDxf, projectViews, SHEETS, type SheetSize } from "./dxf";
import { formatFtIn } from "./units";

export function download(data: Blob | string, name: string, type = "application/octet-stream") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const safe = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "nightingale";
/** jsPDF's built-in fonts are Latin-1: swap the few symbols we use. */
const pdfText = (s: string) => s.replace(/₹/g, "Rs ").replace(/×/g, "x").replace(/²/g, "2").replace(/[–—]/g, "-").replace(/·/g, "|").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xFF]/g, "");

export function exportDxf(plan: Plan) { download(planToDxf(plan), `${safe(plan.name)}-rev${plan.revision}.dxf`, "application/dxf"); }
export function exportShopDxf(plan: Plan, f: Furniture, sheet: SheetSize) {
  download(shopDrawingDxf(f, { sheet, project: plan.name, revision: plan.revision }), `${safe(FURNITURE_CATALOG[f.kind].code ?? f.kind)}-shop-${sheet}.dxf`, "application/dxf");
}

// ------------------------------------------------------------------ plan PDF
export async function planPdf(plan: Plan, opts: { sheet?: SheetSize; marginRate?: number; stamp?: { name: string; at: string; sha: string } } = {}) {
  const { jsPDF } = await import("jspdf");
  const [PW, PH] = SHEETS[opts.sheet ?? "A3"];
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [PW, PH] });
  const fp = plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height };
  const areaW = PW * 0.66, areaH = PH - 40;
  const scales = [20, 25, 50, 75, 100, 125, 150, 200, 250];
  const S = scales.find((s) => fp.w / s < areaW && fp.h / s < areaH) ?? 300;
  const ox = 15 - fp.x / S, oy = 22 - fp.y / S;
  const X = (x: number) => ox + x / S, Y = (y: number) => oy + y / S;
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.text(pdfText(plan.name), 15, 13);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(pdfText(`Floor plan | Scale 1:${S} on ${opts.sheet ?? "A3"} | Rev ${plan.revision} | all dimensions in mm`), 15, 18);
  // room fills
  for (const r of plan.rooms) {
    const c = floorMat(plan, r).hex; doc.setFillColor(c); doc.setGState(new (doc as unknown as { GState: new (o: object) => object }).GState({ opacity: 0.35 }) as never);
    doc.rect(X(r.x), Y(r.y), r.w / S, r.h / S, "F");
  }
  doc.setGState(new (doc as unknown as { GState: new (o: object) => object }).GState({ opacity: 1 }) as never);
  // walls as filled bands, openings cut
  doc.setFillColor(30, 30, 34);
  for (const s of wallSegments(plan)) {
    const L = s.horiz ? s.x2 - s.x1 : s.y2 - s.y1; let t = 0;
    const parts: [number, number][] = [];
    for (const o of [...s.openings].sort((a, b) => a.a - b.a)) { if (o.a > t) parts.push([t, o.a]); t = Math.max(t, o.b); }
    if (t < L) parts.push([t, L]);
    for (const [a, b] of parts) s.horiz ? doc.rect(X(s.x1 + a), Y(s.y1 - s.thick / 2), (b - a) / S, s.thick / S, "F") : doc.rect(X(s.x1 - s.thick / 2), Y(s.y1 + a), s.thick / S, (b - a) / S, "F");
  }
  doc.setLineWidth(0.15);
  for (const o of plan.openings) {
    const g = openingGeom(plan, o); if (!g) continue;
    if (o.kind === "window") { doc.setDrawColor(40, 120, 170); for (const k of [-40, 0, 40]) g.horiz ? doc.line(X(g.x1), Y(g.y1 + k), X(g.x2), Y(g.y2 + k)) : doc.line(X(g.x1 + k), Y(g.y1), X(g.x2 + k), Y(g.y2)); }
    else if (o.kind === "door") {
      doc.setDrawColor(150, 100, 40);
      const into = { n: 1, s: -1, w: 1, e: -1 }[o.side] * ((o.swing ?? "in") === "in" ? 1 : -1);
      const leaf = g.horiz ? { x: g.x1, y: g.y1 + into * o.width } : { x: g.x1 + into * o.width, y: g.y1 };
      doc.line(X(g.x1), Y(g.y1), X(leaf.x), Y(leaf.y));
      const steps = 12, a0 = Math.atan2(leaf.y - g.y1, leaf.x - g.x1), far = g.horiz ? { x: g.x1 + o.width, y: g.y1 } : { x: g.x1, y: g.y1 + o.width };
      let a1 = Math.atan2(far.y - g.y1, far.x - g.x1); if (a1 - a0 > Math.PI) a1 -= 2 * Math.PI; if (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
      for (let i = 0; i < steps; i++) { const t0 = a0 + ((a1 - a0) * i) / steps, t1 = a0 + ((a1 - a0) * (i + 1)) / steps; doc.line(X(g.x1 + Math.cos(t0) * o.width), Y(g.y1 + Math.sin(t0) * o.width), X(g.x1 + Math.cos(t1) * o.width), Y(g.y1 + Math.sin(t1) * o.width)); }
    }
  }
  doc.setDrawColor(90, 90, 100);
  for (const f of plan.furniture) { doc.rect(X(f.x), Y(f.y), f.w / S, f.h / S, "S"); }
  doc.setTextColor(20, 20, 25);
  for (const r of plan.rooms) {
    const fs = Math.max(5, Math.min(9, (r.w / S) * 0.9));
    doc.setFontSize(fs); doc.setFont("helvetica", "bold"); doc.text(pdfText(r.name.toUpperCase()), X(r.x + r.w / 2), Y(r.y + r.h / 2) - 1, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(fs * 0.8); doc.text(pdfText(`${formatFtIn(r.w)} x ${formatFtIn(r.h)}`), X(r.x + r.w / 2), Y(r.y + r.h / 2) + fs * 0.45, { align: "center" });
  }
  // overall dims
  doc.setDrawColor(40, 140, 90); doc.setTextColor(40, 140, 90); doc.setFontSize(7);
  doc.line(X(fp.x), Y(fp.y) - 5, X(fp.x + fp.w), Y(fp.y) - 5); doc.text(`${Math.round(fp.w)} (${formatFtIn(fp.w)})`, X(fp.x + fp.w / 2), Y(fp.y) - 6, { align: "center" });
  doc.line(X(fp.x) - 5, Y(fp.y), X(fp.x) - 5, Y(fp.y + fp.h)); doc.text(`${Math.round(fp.h)}`, X(fp.x) - 6, Y(fp.y + fp.h / 2), { angle: 90 });
  // schedule panel
  const sx = PW * 0.7, c = costPlan(plan, { marginRate: opts.marginRate });
  doc.setTextColor(20, 20, 25); doc.setFontSize(9); doc.setFont("helvetica", "bold"); doc.text("ROOM SCHEDULE", sx, 26);
  doc.setFont("helvetica", "normal"); doc.setFontSize(6.5);
  let y = 31;
  for (const r of plan.rooms) { if (y > PH - 60) break; doc.text(pdfText(`${r.name}`), sx, y); doc.text(pdfText(`${formatFtIn(r.w)} x ${formatFtIn(r.h)}`), sx + 38, y); doc.text(`${roomAreaSqft(r).toFixed(0)} sqft`, PW - 15, y, { align: "right" }); y += 3.6; }
  y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("ESTIMATE", sx, y); y += 5; doc.setFont("helvetica", "normal"); doc.setFontSize(7);
  for (const [k, v] of [["Materials", c.material], ["Labour", c.labour], ["GST 18%", c.gst], ["Total", c.total]] as const) { doc.text(k, sx, y); doc.text(pdfText(formatINR(v)), PW - 15, y, { align: "right" }); y += 4; }
  doc.setFontSize(6); doc.setTextColor(110); doc.text(pdfText(`${c.city} rate card, ${c.updated}. Indicative; confirm with site measure.`), sx, y + 1);
  // title block
  doc.setDrawColor(20); doc.setTextColor(20); doc.rect(sx - 2, PH - 32, PW - sx - 13, 24);
  doc.setFontSize(8); doc.setFont("helvetica", "bold"); doc.text(pdfText(plan.name), sx, PH - 26);
  doc.setFont("helvetica", "normal"); doc.setFontSize(6.5);
  doc.text(pdfText(`Rev ${plan.revision} | ${plan.city} | ${plan.status ?? "in-progress"}`), sx, PH - 21);
  if (opts.stamp) { doc.setTextColor(30, 130, 70); doc.text(pdfText(`APPROVED by ${opts.stamp.name} | ${opts.stamp.at} IST`), sx, PH - 16); doc.setFontSize(5); doc.text(`SHA-256 ${opts.stamp.sha}`, sx, PH - 12.5); doc.setTextColor(20); }
  else doc.text("Designed with Nightingale - nightingale.ezyourlife.com", sx, PH - 13);
  // north arrow
  doc.setFillColor(20, 20, 20); doc.triangle(PW - 22, 10, PW - 25, 18, PW - 19, 18, "F"); doc.setFontSize(7); doc.text("N", PW - 22, 8, { align: "center" });
  return doc;
}
export async function exportPlanPdf(plan: Plan, opts: Parameters<typeof planPdf>[1] = {}) {
  const doc = await planPdf(plan, opts); download(doc.output("blob"), `${safe(plan.name)}-rev${plan.revision}.pdf`, "application/pdf");
}

// ------------------------------------------------------------------ shop drawing PDF
export async function shopDrawingPdf(plan: Plan, f: Furniture, opts: { sheet: SheetSize; style: "blueprint" | "white" }) {
  const { jsPDF } = await import("jspdf");
  const [PW, PH] = SHEETS[opts.sheet];
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [PW, PH] });
  const blue = opts.style === "blueprint";
  const ink: [number, number, number] = blue ? [235, 242, 255] : [20, 20, 28];
  const faint: [number, number, number] = blue ? [150, 180, 230] : [120, 120, 130];
  if (blue) { doc.setFillColor(18, 52, 110); doc.rect(0, 0, PW, PH, "F"); }
  const c = FURNITURE_CATALOG[f.kind];
  const turned = f.rot === 90 || f.rot === 270;
  const W = turned ? f.h : f.w, D = turned ? f.w : f.h;
  const params: Record<string, number | string> = { ...(f.params ?? {}), width: W, depth: D };
  const comps = buildComponents(f.kind, params, W, D);
  const H = Number(params.height ?? c.height);
  const v = projectViews(comps);
  const k = PW / 841; // scale text with the sheet
  const drawW = PW * 0.6, drawH = PH * 0.82;
  const S = Math.ceil(Math.max((W + D + 500) / (drawW * 0.85), (H + D + 500) / (drawH * 0.85)) / 5) * 5;
  doc.setDrawColor(...ink); doc.setLineWidth(0.5 * k); doc.rect(8, 8, PW - 16, PH - 16);
  const fx = 20 * k + 15, fy = 20 * k + 20 + H / S; // baseline of the front view (paper y down)
  const sx = fx + W / S + 30 * k, ty = fy + 25 * k;
  const view = (rs: { no: number; x: number; y: number; w: number; h: number; group: string }[], ox: number, oy: number, cx: number, top: boolean, hl?: (no: number) => boolean) => {
    for (const r of rs) {
      const dashed = r.group === "hardware" || r.group === "upholstery";
      doc.setLineDashPattern(dashed ? [1.2 * k, 0.8 * k] : [], 0);
      doc.setDrawColor(...(hl?.(r.no) ? ([255, 80, 160] as [number, number, number]) : dashed ? faint : ink));
      doc.setLineWidth((dashed ? 0.15 : 0.3) * k);
      const x = ox + (r.x + cx) / S;
      const y = top ? oy + r.y / S + D / 2 / S : oy - (r.y + r.h) / S;
      doc.rect(x, y, r.w / S, r.h / S);
    }
    doc.setLineDashPattern([], 0);
  };
  view(v.front, fx, fy, W / 2, false); view(v.side, sx, fy, D / 2, false); view(v.top, fx, ty, W / 2, true);
  // section: front view clipped at mid-depth (components crossing z=0) drawn hatched
  const secX = sx + D / S + 30 * k;
  const sec = comps.flatMap((cc) => cc.at.filter((a) => a[2] - cc.size[2] / 2 <= 0 && a[2] + cc.size[2] / 2 >= 0).map((a) => ({ no: cc.no, x: a[0] - cc.size[0] / 2, y: a[1] - cc.size[1] / 2, w: cc.size[0], h: cc.size[1], group: cc.group })));
  if (secX + W / S < drawW + 30) view(sec, secX, fy, W / 2, false);
  doc.setTextColor(...ink); doc.setFontSize(9 * k); doc.setFont("helvetica", "bold");
  doc.text("FRONT ELEVATION", fx, fy + 8 * k); doc.text("SIDE ELEVATION", sx, fy + 8 * k); doc.text("PLAN", fx, ty + D / S + 8 * k);
  if (secX + W / S < drawW + 30) doc.text("SECTION A-A (mid depth)", secX, fy + 8 * k);
  // dimensions
  doc.setFont("helvetica", "normal"); doc.setFontSize(7 * k); doc.setDrawColor(...ink); doc.setLineWidth(0.15 * k);
  doc.line(fx, fy + 3 * k, fx + W / S, fy + 3 * k); doc.text(`${W}`, fx + W / S / 2, fy + 2.4 * k, { align: "center" });
  doc.line(fx - 4 * k, fy, fx - 4 * k, fy - H / S); doc.text(`${H}`, fx - 5 * k, fy - H / S / 2, { angle: 90 });
  doc.line(sx, fy + 3 * k, sx + D / S, fy + 3 * k); doc.text(`${D}`, sx + D / S / 2, fy + 2.4 * k, { align: "center" });
  // balloons
  const seen = new Set<number>();
  for (const r of v.front) {
    if (seen.has(r.no)) continue; seen.add(r.no);
    const bx = fx + (r.x + W / 2 + r.w / 2) / S, by = fy - (r.y + r.h / 2) / S;
    const lx = fx + W / S + 6 * k + (seen.size % 2) * 6 * k, ly = fy - H / S + seen.size * 4.2 * k;
    doc.setDrawColor(...faint); doc.line(bx, by, lx - 2 * k, ly);
    doc.setDrawColor(...ink); doc.circle(lx, ly, 2 * k); doc.setFontSize(6 * k); doc.text(String(r.no), lx, ly + 0.8 * k, { align: "center" });
  }
  // BOM + finish schedule
  const bx = PW * 0.64, rows = bom(f.kind, params, W, D);
  let y = 18;
  doc.setFont("helvetica", "bold"); doc.setFontSize(9 * k); doc.text("BILL OF MATERIALS", bx, y); y += 5 * k;
  doc.setFontSize(5.8 * k);
  doc.text("No", bx, y); doc.text("Component", bx + 7 * k, y); doc.text("Material / finish", bx + 70 * k, y); doc.text("Qty", PW - 34 * k, y); doc.text("Size W x D x H", PW - 12, y, { align: "right" }); y += 3.6 * k;
  doc.setFont("helvetica", "normal");
  for (const r of rows) {
    if (y > PH - 60 * k) break;
    const mat = MATERIAL_BY_ID.get(r.material)?.name ?? r.material;
    doc.text(String(r.no), bx, y); doc.text(pdfText(r.component).slice(0, 40), bx + 7 * k, y);
    doc.text(pdfText(`${mat}${r.finish !== "—" ? " / " + r.finish : ""}`).slice(0, 44), bx + 70 * k, y);
    doc.text(`${r.qty} ${r.unit}`, PW - 34 * k, y); doc.text(pdfText(r.size), PW - 12, y, { align: "right" });
    y += 3.4 * k;
    if (r.notes) { doc.setTextColor(...faint); doc.text(pdfText(r.notes).slice(0, 110), bx + 7 * k, y); doc.setTextColor(...ink); y += 3.2 * k; }
  }
  // title block
  const tbH = 34 * k, tbY = PH - 8 - tbH;
  doc.setDrawColor(...ink); doc.setLineWidth(0.4 * k); doc.rect(bx - 2, tbY, PW - 8 - bx + 2, tbH);
  doc.setFont("helvetica", "bold"); doc.setFontSize(11 * k); doc.text(pdfText(`${c.code ?? ""} ${c.name}`.trim()), bx, tbY + 8 * k);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7 * k);
  doc.text(pdfText(`${plan.name} | Rev ${f.revision ?? plan.revision}`), bx, tbY + 14 * k);
  doc.text(pdfText(`Scale 1:${S} on ${opts.sheet} | mm | ${W} W x ${D} D x ${H} H | ${comps.length} components`), bx, tbY + 19 * k);
  doc.text("Drawn with Nightingale. Verify all dimensions on site before cutting.", bx, tbY + 27 * k);
  return doc;
}
export async function exportShopPdf(plan: Plan, f: Furniture, opts: { sheet: SheetSize; style: "blueprint" | "white" }) {
  const doc = await shopDrawingPdf(plan, f, opts);
  download(doc.output("blob"), `${safe(FURNITURE_CATALOG[f.kind].code ?? f.kind)}-shop-${opts.sheet}-${opts.style}.pdf`, "application/pdf");
}

// ------------------------------------------------------------------ BOQ
export function boqRows(plan: Plan, marginRate = 0.25) {
  const c = costPlan(plan, { marginRate });
  return { c, rows: c.lines.map((l, i) => ({ sno: i + 1, room: l.room, scope: l.scope, item: l.item, qty: +l.qty.toFixed(2), unit: l.unit, rate: l.qty ? Math.round((l.material + l.labour) / l.qty) : 0, material: l.material, labour: l.labour, gst: l.gst, total: l.total, note: l.rateNote })) };
}
export async function exportBoqXlsx(plan: Plan, marginRate = 0.25) {
  download(await boqXlsxBlob(plan, marginRate), `${safe(plan.name)}-BOQ-rev${plan.revision}.xlsx`);
}
export async function boqXlsxBlob(plan: Plan, marginRate = 0.25): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook(); wb.creator = "Nightingale";
  const { c, rows } = boqRows(plan, marginRate);
  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ width: 32 }, { width: 22 }];
  sum.addRows([["Project", plan.name], ["Revision", plan.revision], ["City rate card", `${c.city} (${c.updated})`], [], ["Materials", c.material], ["Labour", c.labour], ["GST 18%", c.gst], ["Total incl. GST", c.total], [`Margin ${Math.round(marginRate * 100)}%`, c.margin], ["Client price", c.clientTotal], [],
    ["Paint (L)", c.quantities.paintLitres], ["Floor incl. wastage (m²)", c.quantities.floorSqm], ["Skirting (m)", c.quantities.skirtingM], ["Net wall area (m²)", c.quantities.wallSqm]]);
  sum.getColumn(2).numFmt = '"₹"#,##,##0';
  sum.getRow(1).font = { bold: true, size: 14 };
  const ws = wb.addWorksheet("BOQ");
  ws.columns = [
    { header: "S.No", key: "sno", width: 6 }, { header: "Room", key: "room", width: 18 }, { header: "Scope", key: "scope", width: 11 }, { header: "Item", key: "item", width: 52 },
    { header: "Qty", key: "qty", width: 9 }, { header: "Unit", key: "unit", width: 7 }, { header: "Rate", key: "rate", width: 11 }, { header: "Material", key: "material", width: 12 },
    { header: "Labour", key: "labour", width: 12 }, { header: "GST 18%", key: "gst", width: 11 }, { header: "Total", key: "total", width: 13 }, { header: "Basis", key: "note", width: 34 },
  ];
  ws.addRows(rows);
  const last = rows.length + 1;
  ws.addRow({ item: "TOTAL", material: { formula: `SUM(H2:H${last})` }, labour: { formula: `SUM(I2:I${last})` }, gst: { formula: `SUM(J2:J${last})` }, total: { formula: `SUM(K2:K${last})` } }).font = { bold: true };
  ws.getRow(1).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const k of ["rate", "material", "labour", "gst", "total"]) ws.getColumn(k).numFmt = '"₹"#,##,##0';
  const bs = wb.addWorksheet("Furniture BOM");
  bs.columns = [{ header: "Piece", key: "piece", width: 26 }, { header: "No", key: "no", width: 5 }, { header: "Component", key: "component", width: 40 }, { header: "Material", key: "material", width: 28 }, { header: "Finish", key: "finish", width: 16 }, { header: "Qty", key: "qty", width: 7 }, { header: "Unit", key: "unit", width: 6 }, { header: "Size W×D×H", key: "size", width: 20 }, { header: "Notes", key: "notes", width: 50 }];
  for (const f of plan.furniture) {
    const cat = FURNITURE_CATALOG[f.kind]; if (["car", "plant", "rug", "toilet-wc", "basin", "shower"].includes(f.kind)) continue;
    for (const r of bom(f.kind, f.params ?? {}, f.w, f.h)) bs.addRow({ piece: `${cat.code ?? ""} ${cat.name}`.trim(), ...r, material: MATERIAL_BY_ID.get(r.material)?.name ?? r.material });
  }
  bs.getRow(1).font = { bold: true };
  const rs = wb.addWorksheet("Rooms");
  rs.columns = [{ header: "Room", key: "n", width: 20 }, { header: "Width mm", key: "w", width: 10 }, { header: "Length mm", key: "h", width: 10 }, { header: "Area m²", key: "a", width: 9 }, { header: "Area sqft", key: "s", width: 10 }, { header: "Walls", key: "wall", width: 24 }, { header: "Floor", key: "floor", width: 24 }];
  for (const r of plan.rooms) rs.addRow({ n: r.name, w: Math.round(r.w), h: Math.round(r.h), a: +roomAreaSqm(r).toFixed(2), s: +roomAreaSqft(r).toFixed(1), wall: wallMat(plan, r).name, floor: floorMat(plan, r).name });
  rs.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
export async function exportBoqPdf(plan: Plan, marginRate = 0.25) {
  download(await boqPdfBlob(plan, marginRate), `${safe(plan.name)}-BOQ-rev${plan.revision}.pdf`, "application/pdf");
}
export async function boqPdfBlob(plan: Plan, marginRate = 0.25): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { c, rows } = boqRows(plan, marginRate);
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(pdfText(`${plan.name} - Bill of Quantities`), 12, 15);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(pdfText(`Rev ${plan.revision} | ${c.city} rates ${c.updated} | all amounts in Rs incl. 18% GST`), 12, 20);
  let y = 28;
  const head = () => { doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.text("#", 12, y); doc.text("Room / item", 18, y); doc.text("Qty", 130, y, { align: "right" }); doc.text("Unit", 133, y); doc.text("Rate", 160, y, { align: "right" }); doc.text("Total", 198, y, { align: "right" }); y += 2; doc.line(12, y, 198, y); y += 4; doc.setFont("helvetica", "normal"); };
  head();
  for (const r of rows) {
    if (y > 280) { doc.addPage(); y = 15; head(); }
    doc.text(String(r.sno), 12, y); doc.text(pdfText(`${r.room} | ${r.item}`).slice(0, 78), 18, y);
    doc.text(String(r.qty), 130, y, { align: "right" }); doc.text(pdfText(r.unit), 133, y); doc.text(pdfText(formatINR(r.rate)), 160, y, { align: "right" }); doc.text(pdfText(formatINR(r.total)), 198, y, { align: "right" });
    y += 4.4;
  }
  y += 3; doc.line(120, y - 3, 198, y - 3); doc.setFont("helvetica", "bold");
  for (const [k, v] of [["Materials", c.material], ["Labour", c.labour], ["GST 18%", c.gst], ["Total", c.total]] as const) { if (y > 285) { doc.addPage(); y = 15; } doc.text(k, 130, y); doc.text(pdfText(formatINR(v)), 198, y, { align: "right" }); y += 5; }
  return doc.output("blob");
}

// ------------------------------------------------------------------ referral image
/** "Designed with Nightingale" PNG: the plan drawn small, the project name and a referral link. */
export async function referralPng(plan: Plan, code: string, render?: string): Promise<Blob> {
  const W = 1200, H = 630;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, W, H); grd.addColorStop(0, "#0d0d12"); grd.addColorStop(1, "#24112a");
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  if (render) {
    const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = render; });
    const s = Math.max(660 / im.width, H / im.height); g.drawImage(im, W - 660 + (660 - im.width * s) / 2, (H - im.height * s) / 2, im.width * s, im.height * s);
  } else {
    const fp = plan.footprint ?? { x: 0, y: 0, w: plan.width, h: plan.height };
    const s = Math.min(560 / fp.w, 520 / fp.h), ox = W - 600 + (560 - fp.w * s) / 2 - fp.x * s, oy = 55 + (520 - fp.h * s) / 2 - fp.y * s;
    for (const r of plan.rooms) { g.fillStyle = floorMat(plan, r).hex; g.globalAlpha = 0.8; g.fillRect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s); }
    g.globalAlpha = 1; g.strokeStyle = "#f2f2f5"; g.lineWidth = 3;
    for (const sg of wallSegments(plan)) { g.lineWidth = Math.max(2, sg.thick * s); g.beginPath(); g.moveTo(ox + sg.x1 * s, oy + sg.y1 * s); g.lineTo(ox + sg.x2 * s, oy + sg.y2 * s); g.stroke(); }
  }
  g.fillStyle = "#ff4fa3"; g.beginPath(); g.arc(80, 90, 18, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff"; g.font = "600 28px system-ui, sans-serif"; g.fillText("Nightingale", 110, 100);
  g.font = "700 54px system-ui, sans-serif"; wrap(g, plan.name, 60, 230, 500, 62);
  g.fillStyle = "#c9c9d6"; g.font = "400 24px system-ui, sans-serif";
  g.fillText(`${plan.rooms.length} rooms · ${Math.round(plan.rooms.reduce((a, r) => a + roomAreaSqft(r), 0))} sqft`, 60, 420);
  g.fillStyle = "#ff8cc6"; g.font = "600 26px system-ui, sans-serif"; g.fillText("Designed with Nightingale", 60, 520);
  g.fillStyle = "#c9c9d6"; g.font = "400 20px system-ui, sans-serif"; g.fillText(`nightingale.ezyourlife.com/?ref=${code}`, 60, 556);
  return await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), "image/png"));
}
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(" "); let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = t; }
  g.fillText(line, x, y);
}

/** SHA-256 of the plan as approved: the approval stamp's fingerprint. */
export async function planHash(plan: Plan) {
  const { underlay: _u, cad: _c, ...rest } = plan; void _u; void _c;
  const bytes = new TextEncoder().encode(JSON.stringify(rest));
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const istNow = () => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date());

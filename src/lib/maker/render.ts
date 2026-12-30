// The same sheet marks, printed to the screen (SVG) and to PDF.
import { fmt } from "./model";
import { hatch, type P2 } from "./lines";
import type { Layer, Mark, Sheet } from "./sheets";

const PEN: Record<Layer, { w: number; c: string; dash?: number[] }> = {
  OUTLINE: { w: 0.25, c: "#1F1C18" }, CUSHION: { w: 0.25, c: "#1F1C18" }, PIPING: { w: 0.25, c: "#1F1C18" }, PLINTH: { w: 0.25, c: "#1F1C18" }, CUT: { w: 0.45, c: "#1F1C18" }, HATCH: { w: 0.09, c: "#8A8175" }, DIMENSIONS: { w: 0.13, c: "#A3391E" }, TEXT: { w: 0.1, c: "#1F1C18" },
  CENTER: { w: 0.18, c: "#35567D", dash: [4, 1, 1, 1] }, FRAME: { w: 0.18, c: "#6F675C" }, BALLOONS: { w: 0.18, c: "#1F1C18" }, SWATCH: { w: 0.1, c: "#6F675C" },
};
type Pen = { image: (at: P2, w: number, h: number, src: string) => void; line: (a: P2, b: P2, l: Layer) => void; path: (pts: P2[], closed: boolean, l: Layer, fill?: string) => void; circle: (c: P2, r: number, l: Layer, fill?: string) => void; text: (at: P2, h: number, s: string, align: "l" | "c" | "r", bold: boolean, color: string, vertical: boolean) => void };
function play(marks: Mark[], p: Pen) {
  for (const m of marks) {
    if (m.k === "image") { if (m.src) p.image(m.at, m.w, m.h, m.src); else play(m.line, p); continue; }
    if (m.k === "poly") m.pts.length === 2 ? p.line(m.pts[0], m.pts[1], m.layer) : p.path(m.pts, !!m.closed, m.layer, m.fill);
    else if (m.k === "circle") p.circle(m.c, m.r, m.layer, m.fill);
    else if (m.k === "text") p.text(m.at, m.h, m.s, m.align ?? "l", !!m.bold, m.color ?? PEN.TEXT.c, false);
    else if (m.k === "hatch") for (const [a, b] of hatch(m.rings, (m.angle * Math.PI) / 180, m.gap)) p.line(a, b, "HATCH");
    else {
      const v = m.dir === "v", L = m.line, p1: P2 = v ? [L, m.a[1]] : [m.a[0], L], p2: P2 = v ? [L, m.b[1]] : [m.b[0], L];
      for (const q of [m.a, m.b]) { const s = L >= (v ? q[0] : q[1]) ? 1 : -1; v ? p.line([q[0] + s * 0.8, q[1]], [L + s * 1.2, q[1]], "DIMENSIONS") : p.line([q[0], q[1] + s * 0.8], [q[0], L + s * 1.2], "DIMENSIONS"); }
      p.line(p1, p2, "DIMENSIONS"); for (const q of [p1, p2]) p.line([q[0] - 0.7, q[1] - 0.7], [q[0] + 0.7, q[1] + 0.7], "DIMENSIONS");
      p.text(m.text, 2.5, fmt(m.value), "c", false, "#1F1C18", v);
    }
  }
}
const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r = (v: number) => Math.round(v * 100) / 100;

export function svg(sh: Sheet): string {
  const by = new Map<Layer, string[]>(), out: string[] = [], Y = (v: number) => r(sh.h - v), add = (l: Layer, d: string) => (by.get(l) ?? by.set(l, []).get(l)!).push(d);
  const fills: string[] = [];
  const pics: string[] = [];
  play(sh.marks, {
    image: (at, w, h, src) => pics.push(`<image href="${x(src)}" x="${r(at[0])}" y="${Y(at[1] + h)}" width="${r(w)}" height="${r(h)}"/>`),
    line: (a, b, l) => add(l, `M${r(a[0])} ${Y(a[1])}L${r(b[0])} ${Y(b[1])}`),
    path: (pts, closed, l, fill) => { const d = `M${pts.map((p) => `${r(p[0])} ${Y(p[1])}`).join("L")}${closed ? "Z" : ""}`; if (fill) fills.push(`<path d="${d}" fill="${fill}"/>`); if (!(fill && l === "SWATCH" && pts.length > 4)) add(l, d); },
    circle: (c, q, l, fill) => out.push(`<circle cx="${r(c[0])}" cy="${Y(c[1])}" r="${r(q)}" fill="${fill ?? (l === "BALLOONS" ? "#fff" : "none")}" stroke="${PEN[l].c}" stroke-width="${PEN[l].w}"/>`),
    text: (at, h, s, align, bold, color, v) => out.push(`<text x="${r(at[0])}" y="${Y(at[1])}" font-size="${h * 1.38}" fill="${color}"${bold ? ' font-weight="700"' : ""}${align === "l" ? "" : ` text-anchor="${align === "c" ? "middle" : "end"}"`}${v ? ` transform="rotate(-90 ${r(at[0])} ${Y(at[1])})"` : ""}>${x(s)}</text>`),
  });
  const paths = [...by].map(([l, d]) => `<path d="${d.join("")}" fill="none" stroke="${PEN[l].c}" stroke-width="${PEN[l].w}" stroke-linejoin="round"${PEN[l].dash ? ` stroke-dasharray="${PEN[l].dash!.join(" ")}"` : ""}/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sh.w} ${sh.h}" font-family="Helvetica, Arial, sans-serif" role="img" aria-label="${x(sh.title)}"><rect width="${sh.w}" height="${sh.h}" fill="#fff"/>${pics.join("")}${fills.join("")}${paths.join("")}${out.join("")}</svg>`;
}

const NIGHT: Record<string, string> = { "#1F1C18": "#EAF2FA", "#8A8175": "#5C7FA3", "#A3391E": "#F2C464", "#35567D": "#7CC7EC", "#6F675C": "#9FBAD3" }, GROUND = "#0C2340";
/** The CAD design sheet on a dark blue ground, drawn in lines only, as a large picture. Browser only. */
export function darkSvg(sh: Sheet): string {
  const lines: Sheet = { ...sh, marks: sh.marks.flatMap((m): Mark[] => (m.k === "image" ? m.line : [m])) };
  // swatches keep their true colours; table shading and paper turn dark
  return svg(lines).replace(/(fill|stroke)="(#[0-9A-Fa-f]{3,6})"/g, (all, k: string, c: string) => { const u = c.toUpperCase(); return NIGHT[u] ? `${k}="${NIGHT[u]}"` : k === "fill" && u === "#FFF" ? `fill="${GROUND}"` : k === "fill" && u === "#ECE7DD" ? 'fill="#17385E"' : all; });
}
export async function png(markup: string, sh: Sheet, wide = 4200): Promise<Blob> {
  const high = Math.round((wide * sh.h) / sh.w), url = URL.createObjectURL(new Blob([markup.replace("<svg ", `<svg width="${wide}" height="${high}" `)], { type: "image/svg+xml" }));
  try { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement("canvas"); c.width = wide; c.height = high; c.getContext("2d")!.drawImage(im, 0, 0, wide, high); return await new Promise((yes, no) => c.toBlob((b) => (b ? yes(b) : no(new Error("no picture"))), "image/png")); }
  finally { URL.revokeObjectURL(url); }
}

export async function pdf(sheets: Sheet[], title: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf"), d = new jsPDF({ unit: "mm", format: [sheets[0].w, sheets[0].h], orientation: "landscape", compress: true });
  d.setProperties({ title, creator: "Arqzen" });
  let pic = 0; sheets.forEach((sh, i) => {
    if (i) d.addPage([sh.w, sh.h], "landscape"); const Y = (v: number) => sh.h - v; let last = "";
    const pen = (l: Layer) => { if (l === last) return; last = l; d.setDrawColor(PEN[l].c); d.setLineWidth(PEN[l].w); d.setLineDashPattern(PEN[l].dash ?? [], 0); };
    play(sh.marks, {
      image: (at, w, h, src) => d.addImage(src, "PNG", at[0], Y(at[1] + h), w, h, `pic${++pic}`, "MEDIUM"),
      line: (a, b, l) => { pen(l); d.line(a[0], Y(a[1]), b[0], Y(b[1])); },
      path: (pts, closed, l, fill) => { pen(l); if (fill) d.setFillColor(fill); d.lines(pts.slice(1).map((p, k) => [p[0] - pts[k][0], -(p[1] - pts[k][1])]), pts[0][0], Y(pts[0][1]), [1, 1], fill ? (l === "SWATCH" && pts.length > 4 ? "F" : "FD") : "S", closed); },
      circle: (c, q, l, fill) => { pen(l); d.setFillColor(fill ?? "#ffffff"); d.circle(c[0], Y(c[1]), q, fill || l === "BALLOONS" ? "FD" : "S"); },
      text: (at, h, s, align, bold, color, v) => { d.setFont("helvetica", bold ? "bold" : "normal"); d.setFontSize(h * 1.38 * 2.83465); d.setTextColor(color); if (s === "☐") { d.setDrawColor("#1F1C18"); d.setLineWidth(0.2); last = ""; d.setLineDashPattern([], 0); d.rect(at[0], Y(at[1]) - h, h, h); return; } const t = s.replace(/…/g, "..").replace(/₹/g, "Rs "); if (v) { const w = d.getTextWidth(t); d.text(t, at[0], Y(at[1]) + w / 2, { angle: 90 }); } else d.text(t, at[0], Y(at[1]), { align: align === "l" ? "left" : align === "c" ? "center" : "right" }); },
    });
  });
  return d.output("blob");
}

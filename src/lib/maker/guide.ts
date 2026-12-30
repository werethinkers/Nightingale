// The shop-floor guide: master sizes, cut lists, making steps and dispatch checks. Every number comes from the same
// parts as the drawings, so the words can never disagree with the CAD file.
import { MATS, cutSize, fmt, qtyOf, type Design, type Part } from "./model";
import { specOf } from "./free";
import { templateFor } from "./templates";
import type { HOWS } from "./spec";

const r1 = (v: number) => Math.round(v * 10) / 10;
export const inches = (mm: number) => (mm / 25.4).toFixed(1);
/** 900 mm (35.4 in) */
export const both = (mm: number) => `${fmt(r1(mm))} mm (${inches(mm)} in)`;

const kind = (p: Part) => MATS[p.mat].kind, padded = (p: Part) => ["cover", "cushion"].includes(p.mat) || p.mat === "cladding";
const made = (d: Design) => d.parts.filter((p) => !p.loose), soft = (d: Design) => made(d).some((p) => ["cover", "cushion"].includes(p.mat));
export const tolerances = (d: Design) => (soft(d) ? "Tolerance: ±5 mm on upholstered sizes, ±2 mm on the frame." : "Tolerance: ±2 mm on finished sizes, ±1 mm on panels.");

/** Overall sizes first, then every size that can be set. */
export function masterSizes(d: Design): { name: string; mm: number }[] {
  const t = templateFor(d.template, d.params), own = (t?.params ?? []).flatMap((q) => (q.kind === "num" && q.unit === "mm" && !["width", "depth", "height"].includes(q.key) && (!q.when || q.when(d.params)) ? [{ name: q.label, mm: Number(d.params[q.key] ?? q.def) }] : []));
  const seat = d.facts.seatHeight && !own.some((q) => /seat height/i.test(q.name)) ? [{ name: "Seat height", mm: d.facts.seatHeight }] : [], clear = d.facts.seatDepth ? [{ name: "Clear seat depth", mm: d.facts.seatDepth }] : [];
  return [{ name: "Overall width", mm: d.W }, { name: "Overall depth", mm: d.D }, { name: "Overall height", mm: d.H }, ...seat, ...own, ...clear].filter((q) => q.mm > 0);
}

const JOIN: Record<(typeof HOWS)[number], string> = {
  screw: "Pre-drill and screw", bolt: "Bolt into a threaded insert", dowel: "Two 10 mm dowels and glue", mortise: "Mortise and tenon, glued", glue: "Glue and press", weld: "Weld all round, grind flush",
  plate: "Fix with a steel plate and four countersunk screws", staple: "Pull tight and staple at 25 mm", hinge: "Hang on hinges", runner: "Fit on runners", peg: "Push-fit peg with thread lock", loose: "Rests in place",
};
/** How each part is shaped and fixed. A piece read from a photo carries its own joints. */
function work(d: Design, p: Part): string {
  const s = d.template === "custom" ? specOf(d.params) : null, own = s?.joints.filter((j) => j.a === p.id || j.b === p.id).slice(0, 2).map((j) => { const o = s.parts.find((q) => q.id === (j.a === p.id ? j.b : j.a)); return `${JOIN[j.how]}${o ? `, joins the ${o.name.toLowerCase()}` : ""}${j.note ? ` (${j.note})` : ""}.`; }).join(" ") ?? "";
  const n = `${p.id} ${p.name}`.toLowerCase(), k = kind(p), shape = p.shape === "round" && !["sheet", "metal"].includes(k) ? "Turn to the profile in the drawing." : p.mesh && k === "timber" && !/plinth/.test(n) ? "Cut square, then trim the ends to fit." : p.mesh && k !== "metal" ? "Mark from a full-size pattern taken from the CAD file, cut 2 mm over and trim." : "";
  if (own) return [shape, own].filter(Boolean).join(" ");
  if (/skin/.test(n) && k === "sheet") return "Bend dry around the uprights, glue, then staple every 50 mm.";
  if (/plinth/.test(n)) return p.mesh ? "Glue up blocks, shape to a full-size pattern from the CAD file, sand to 180, screw up into the frame." : "Mitre and glue the corners, sand to 180, screw up into the frame.";
  if (/support foot/.test(n)) return "Sand to 180, then glue and screw up into the frame.";
  if (/leg|foot/.test(n)) return `${shape} Shape, sand to 180 and fix with the leg plate.`.trim();
  if (/drawer/.test(n)) return /front/.test(n) && !/back/.test(n) ? "Edge band all round, screw on from inside the box." : "Glue and screw the box square, base glued on.";
  if (/back/.test(n) && p.mat === "ply6") return "Glue and pin every 150 mm. This keeps the carcass square.";
  if (/slat/.test(n)) return "Pin and glue at equal spacing.";
  if (/door/.test(n)) return "Edge band all round, bore 35 mm hinge cups.";
  if (k === "sheet") return shape || "Dowel 8 mm and confirmat screws, 50 mm from each end. Band the shown edges.";
  if (/upright|rail|former|batten|apron|post/.test(n)) return `${shape} Glue and two 5 × 70 mm screws at each end.`.trim();
  if (k === "timber") return shape || "Plane square, sand to 180, then glue and dowel.";
  if (k === "metal") return "Cut, drill, deburr and finish before fitting.";
  if (k === "stone") return "Cut and polish at the stone yard, bed on clear silicone.";
  return shape || "Cut to size and dry fit first.";
}
export type CutRow = { id: string; name: string; material: string; l: number; w: number; t: number; qty: number; how: string };
const code = (p: Part) => `P${String(p.no).padStart(2, "0")}`;
export const cutList = (d: Design): CutRow[] => made(d).filter((p) => !padded(p) && p.mat !== "bought" && !p.wires).map((p) => { const [l, w, t] = cutSize(p).map(r1); return { id: code(p), name: p.name, material: MATS[p.mat].name, l, w, t, qty: qtyOf(p), how: work(d, p) }; });

export type FoamRow = { id: string; name: string; fill: string; l: number; w: number; t: number; qty: number; wrap: string; cover: string; closure: string; feel: string };
export function foamList(d: Design): FoamRow[] {
  return made(d).filter(padded).map((p) => {
    const [l, w, t] = cutSize(p).map(r1), seat = p.mat === "cushion" && /seat/i.test(p.name), loose = /scatter|loose|pillow|throw/i.test(`${p.id} ${p.name}`), skin = p.mat === "cladding", cush = p.mat === "cushion";
    return {
      id: code(p), name: p.name, l, w, t, qty: qtyOf(p), cover: p.look?.name ?? "Main fabric",
      fill: skin ? "None" : loose ? "Feather and fibre" : seat ? "Foam 40 kg/m³" : cush ? "Foam 28 kg/m³" : "Foam sheet 28 kg/m³, 20 to 30 mm",
      wrap: skin ? "None" : loose ? "Cotton inner case" : seat ? "Polyester wadding (Dacron) 200 g/m², two layers on top" : "Polyester wadding (Dacron) 200 g/m², one layer",
      closure: skin ? "Glued, butt seam at the back" : cush ? `Hidden zip ${fmt(Math.max(200, Math.round((l - 100) / 10) * 10))} mm, back edge` : "Stapled under the frame, black dust cover",
      feel: skin ? "Firm" : loose ? "Very soft" : seat ? "Medium firm, soft top" : cush ? "Soft" : "Firm edge, softened",
    };
  });
}
/** Running metres of piping and webbing, with the fabric the piping needs. */
export function trims(d: Design): { name: string; metres: number; note: string }[] {
  const q = (id: string) => d.hardware.find((h) => h.id === id)?.qty ?? 0, p = q("piping"), w = q("webbing");
  return [...(p ? [{ name: "Piping cord, fabric covered", metres: p, note: `Cut strips 40 mm wide on the bias. Allow ${fmt(Math.ceil((p * 0.04 * 1.25 / 1.37) * 10) / 10)} m of 1370 mm fabric.` }] : []), ...(w ? [{ name: "Elastic webbing 70 mm", metres: w, note: "Stretch by about 10% and staple with a doubled end." }] : [])];
}

export type Phase = { title: string; steps: string[] };
export function phases(d: Design): Phase[] {
  const ps = made(d), has = (f: (p: Part) => boolean) => ps.some(f), n = (f: (p: Part) => boolean) => ps.filter(f).reduce((s, p) => s + qtyOf(p), 0), names = (f: (p: Part) => boolean) => [...new Set(ps.filter(f).map((p) => p.name.replace(/ \d+$/, "").toLowerCase()))].slice(0, 5).join(", ");
  const legs = (p: Part) => /\b(legs?|foot|feet|plinth|glide)\b/i.test(`${p.id} ${p.name}`), sheet = (p: Part) => kind(p) === "sheet", wood = (p: Part) => kind(p) === "timber" && !legs(p), web = d.hardware.find((h) => h.id === "webbing"), sub = (p: Part) => ["stone", "metal", "area", "core"].includes(kind(p)) && p.mat !== "cladding" && !legs(p), hrs = (h: number) => (h ? ` About ${fmt(r1(h))} hours for one piece.` : ""), zip = n((p) => p.mat === "cushion"), curved = has((p) => !!p.mesh && !padded(p) && p.mat !== "bought"), out: Phase[] = [];
  const add = (title: string, steps: (string | false | undefined | 0)[]) => { const s = steps.filter((q): q is string => !!q); if (s.length) out.push({ title, steps: s }); };
  add("Set out", ["Read the whole drawing and mark each part with its number from the cut list.", curved && "Print the CAD top view at full size, glue it to 6 mm MDF and cut it out as the pattern for curved parts.", "Check that timber is dry: 8 to 12% moisture.", ...d.notes]);
  add("Frame carpentry", (has(sheet) || has(wood)) && [has(sheet) && `Cut ${n(sheet)} board parts from the cutting plan: ${names(sheet)}.`, has(wood) && `Plane and cut ${n(wood)} timber parts: ${names(wood)}.`, "Dry fit first, then glue and fix. Measure both diagonals: they must match within 2 mm.", soft(d) && "Round every edge that touches fabric to 5 mm and sand it.", `Leave clamped until the glue sets.${hrs(d.hours.carpentry)}`] || []);
  add("Stone, metal and special parts", [has(sub) && `Make or order: ${names(sub)}.`, has((p) => kind(p) === "metal") && "Weld in a jig, grind flush, then clean before the finish goes on.", has((p) => kind(p) === "stone") && "Send the stone yard a full-size pattern and approve the slab before it is cut."].filter((_, i) => i > 0 || has(sub)));
  add("Base, legs and polish", [has(legs) && `Make ${names(legs)}, ${n(legs)} in all, and dry fit them to the frame.`, d.hours.polish && `Sand 120, 180, then 240. Seal, rub down and apply three coats.${hrs(d.hours.polish)}`, d.hours.polish && "Let the finish harden for 24 hours before fitting.", has(legs) && "Stand the piece on a flat floor. It must not rock."]);
  add("Suspension", web ? [`Stretch ${fmt(web.qty)} m of 70 mm webbing front to back at about 125 mm centres.`, "Double each end and fix with five staples.", "Press by hand: every strip should give the same amount."] : []);
  add("Foam", soft(d) ? ["Cut foam 5 mm over the finished size so covers stay full.", has((p) => /seat/i.test(p.name) && p.mat === "cushion") && "Seat: 40 kg/m³ foam with rounded front edges, wrapped in two layers of wadding on top.", has((p) => p.mat === "cover") && "Glue 20 to 30 mm foam sheet over the frame, with no gaps at the joints.", "Let the adhesive dry before covering."] : []);
  add("Upholstery and sewing", soft(d) || has((p) => p.mat === "cladding") ? [soft(d) && "Lay out patterns with the fabric direction running the same way on every piece. Add 12 mm for seams.", d.hardware.some((h) => h.id === "piping") && "Cut piping strips on the bias, sew over the cord, then sew it into the seams in one run.", zip && `Sew ${zip} cushion covers with hidden zips on the back or lower edge.`, has((p) => p.mat === "cover") && "Fit covers from the centre outwards, staple every 25 mm and trim.", has((p) => p.mat === "cladding") && "Wrap the skin from the front, glue it down and butt the seam at the back.", d.hours.upholstery && `Match any pattern across the cushions before stapling.${hrs(d.hours.upholstery)}`] : []);
  add("Final assembly", ["Fit parts in number order, following the exploded view.", d.hardware.length > 0 && `Count the hardware first: ${d.hardware.slice(0, 5).map((h) => `${fmt(h.qty)} ${h.unit === "pcs" ? "×" : h.unit} ${h.name.toLowerCase()}`).join(", ")}${d.hardware.length > 5 ? " and the rest of the list" : ""}.`, "Clean, then go through the checks below."]);
  return out;
}
export function qualityChecks(d: Design): string[] {
  const t = soft(d) ? 5 : 2, ps = made(d), web = d.hardware.some((h) => h.id === "webbing");
  return [
    `Overall size ${fmt(r1(d.W))} × ${fmt(r1(d.D))} × ${fmt(r1(d.H))} mm, each within ${t} mm.`, d.facts.seatHeight ? `Seat height ${fmt(Math.round(d.facts.seatHeight))} mm, within ${t} mm.` : "", "Stands level on a flat floor and does not rock.", "All screws and bolts tight, with none showing that the drawing hides.",
    web ? "Sit test on every seat: no creak, knock or uneven sag." : "Push from the side and the front: no movement at the joints.", d.hours.polish ? "Finish even in side light, with no runs, dust or bare spots." : "", soft(d) ? "Seams straight, fabric direction the same everywhere, no puckers." : "", d.hardware.some((h) => h.id === "piping") ? "Piping runs in one smooth line and meets at the corners." : "", ps.some((p) => p.mat === "cushion") ? "Zips run freely and are out of sight." : "",
    ps.some((p) => /drawer|door/i.test(p.name)) ? "Doors and drawers open freely with even 3 mm gaps." : "", ps.some((p) => kind(p) === "stone" || p.mat === "glass") ? "Stone and glass edges smooth, with no chips." : "", "Colour and material match the approved samples.", "Photographed, wrapped at the corners and labelled with the drawing number.",
  ].filter(Boolean);
}

/** Explains the CAD layers to whoever opens the file. */
export const layerGuide = (d: Design) => `ARQZEN CAD LAYER GUIDE
${d.name}, ${fmt(d.W)} x ${fmt(d.D)} x ${fmt(d.H)} mm

Units: millimetres. The main views are drawn at true size, 1 unit = 1 mm.
Dimensions are live dimension objects. ${tolerances(d).replace(/±/g, "+/-")}

A-OUTLINE       Visible edges of the frame and body
A-CUSHION       Cushions
A-PIPING        Piping and cords
A-PLINTH        Plinth, legs and feet
A-SECTION       Parts cut through in Section A-A and in the details
A-SECTION-HATCH Material hatching
A-DIMS          Dimensions
A-TEXT          Notes, tables and titles
A-CENTER        Centre lines and the section mark
A-CALLOUTS      Part numbers and leader lines
A-SWATCH        Material samples and logo
A-TITLEBLOCK    Sheet borders, tables and title block

Order of sheets, left to right: design sheet, views and section, 3D views,
exploded view and parts, details and materials.
The enlarged details and the design sheet views are drawn at other scales, and
their dimensions already show the real size. To measure or cut a pattern, use
the "Views and section" sheet.
`;

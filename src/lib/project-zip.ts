// The whole project as one zip, sorted the way a site team looks for things:
// floor → rooms → that room's details, furniture list and shop drawings.
import { type Plan, type Room, type Furniture, roomAreaSqm, roomAreaSqft, wallMat, floorMat, isOutdoor, isUnbuilt} from "./plan";
import { costPlan, formatINR } from "./cost";
import { FURNITURE_CATALOG } from "./furniture";
import { CEILINGS } from "./library";
import { formatFtIn } from "./units";
import { levelName } from "./generator";
import { zipBytes, type ZipFile } from "./zip";

export type ZipParts = { dxf: boolean; boq: boolean; shop: boolean };
export type ZipEntry = { path: string; make: () => Promise<Uint8Array | string> | Uint8Array | string };
export type ZipExtras = { requirements?: { text: string; fileName: string } | null; renders?: string[]; elevation?: string | null; marginRate?: number };

const NOT_SHOP = ["car", "plant", "rug", "toilet-wc", "basin", "shower"];
/** Safe in a file name on Windows, macOS and Linux. */
export const clean = (s: string) => s.replace(/[\\/:*?"<>|#%]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";
const pad = (n: number) => String(n).padStart(2, "0");
const uniq = (names: string[]) => { const seen = new Map<string, number>(); return names.map((n) => { const k = n.toLowerCase(), c = (seen.get(k) ?? 0) + 1; seen.set(k, c); return c > 1 ? `${n} ${c}` : n; }); };
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map((v) => { const t = String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(",")).join("\r\n") + "\r\n";
const centreIn = (x: number, y: number, r: Room) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const furnitureIn = (plan: Plan, r: Room) => plan.furniture.filter((f) => centreIn(f.x + f.w / 2, f.y + f.h / 2, r));
const pieceName = (f: Furniture) => { const c = FURNITURE_CATALOG[f.kind]; return `${c.code ? `${c.code} ` : ""}${c.name}`; };
const dataUrlBytes = (u: string) => { const b = atob(u.split(",")[1] ?? ""); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const blobBytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const SIDE = { n: "north", s: "south", e: "east", w: "west" } as const;

/** What one room's folder says about it, as plain text. */
export function roomDetails(plan: Plan, r: Room, level: string, marginRate = 0.25): string {
  const ops = plan.openings.filter((o) => o.roomId === r.id);
  const furn = furnitureIn(plan, r);
  const lights = plan.lights.filter((l) => l.roomId === r.id || (!l.roomId && centreIn(l.x, l.y, r)));
  const ceiling = r.ceiling ? CEILINGS.find((c) => c.id === r.ceiling)?.name : undefined;
  const cost = costPlan(plan, { marginRate }).lines.filter((l) => l.roomId === r.id || (!l.roomId && l.room === r.name));
  const lines = [
    `${r.name}`, `${level} · ${plan.name}`, "",
    `Size: ${formatFtIn(r.w)} × ${formatFtIn(r.h)} (${Math.round(r.w)} × ${Math.round(r.h)} mm)`,
    `Area: ${roomAreaSqft(r).toFixed(1)} sq ft (${roomAreaSqm(r).toFixed(2)} m²)`,
    `Type: ${r.kind}${isOutdoor(r) ? " (open to the sky or semi-open)" : ""}`, "",
    "Finishes",
    `- Floor: ${floorMat(plan, r).name}`,
    `- Walls: ${wallMat(plan, r).name}`,
    ...(ceiling ? [`- Ceiling: ${ceiling}`] : []), "",
    `Doors and windows (${ops.length})`,
    ...(ops.length ? ops.map((o) => `- ${o.kind === "opening" ? "Opening" : o.kind === "door" ? "Door" : "Window"} on the ${SIDE[o.side]} wall: ${o.width} mm wide × ${o.height} mm high${o.sill ? `, sill ${o.sill} mm` : ""}`) : ["- None drawn yet"]), "",
    `Furniture (${furn.length})`,
    ...(furn.length ? furn.map((f) => `- ${pieceName(f)}: ${Math.round(f.w)} × ${Math.round(f.h)} mm`) : ["- None placed yet"]), "",
    `Lights: ${lights.length}`,
    ...(cost.length ? ["", `Estimated cost of this room: ${formatINR(cost.reduce((t, l) => t + l.total, 0))} incl. GST (${cost.length} items, see the floor's BOQ)`] : []),
  ];
  return lines.join("\r\n") + "\r\n";
}

/**
 * Every file in the zip, in order, built only when the zip is made.
 * <Project>/01 Ground floor/Ground floor plan.pdf … /Rooms/01 Living room/Room details.txt …
 */
export function projectEntries(levelsIn: Plan[], parts: ZipParts, extras: ZipExtras = {}): ZipEntry[] {
  const levels = levelsIn.length ? levelsIn : [];
  const root = clean((levels[0]?.name ?? "Nightingale project").replace(/ · (Basement|(Ground|First|Second|Third|Fourth) floor)\b.*$/, "").replace(/ · /g, ", "));
  const m = extras.marginRate ?? 0.25;
  const out: ZipEntry[] = [];
  const ex = () => import("./exports");
  const dxf = () => import("./dxf");
  const left: string[] = [];
  if (!parts.dxf) left.push("DXF drawings for AutoCAD");
  if (!parts.boq) left.push("BOQ in Excel and PDF");
  if (!parts.shop) left.push("furniture shop drawings");

  const floors = uniq(levels.map((p, i) => levelName(p.level ?? i)));
  levels.forEach((plan, i) => {
    const lv = floors[i], dir = `${root}/${pad(i + 1)} ${clean(lv)}`;
    out.push({ path: `${dir}/${lv} plan.pdf`, make: async () => blobBytes((await (await ex()).planPdf(plan, { marginRate: m })).output("blob")) });
    if (parts.dxf) out.push({ path: `${dir}/${lv} plan.dxf`, make: async () => (await dxf()).planToDxf(plan) });
    if (parts.boq) {
      out.push({ path: `${dir}/${lv} BOQ.xlsx`, make: async () => blobBytes(await (await ex()).boqXlsxBlob(plan, m)) });
      out.push({ path: `${dir}/${lv} BOQ.pdf`, make: async () => blobBytes(await (await ex()).boqPdfBlob(plan, m)) });
    }
    out.push({ path: `${dir}/${lv} room schedule.csv`, make: () => csv([["Room", "Width", "Length", "Width mm", "Length mm", "Area sq ft", "Area m²", "Floor", "Walls"],
      ...plan.rooms.map((r) => [r.name, formatFtIn(r.w), formatFtIn(r.h), Math.round(r.w), Math.round(r.h), +roomAreaSqft(r).toFixed(1), +roomAreaSqm(r).toFixed(2),
        ...(isUnbuilt(r) ? [r.voidSpace ? "Open to sky, no slab" : "Open ground, not built", "—"] : [floorMat(plan, r).name, wallMat(plan, r).name])])]) });
    // open ground inside the setbacks is not a room: it gets no folder, no finishes and no furniture list
    const built = plan.rooms.filter((r) => !isUnbuilt(r));
    const rooms = uniq(built.map((r) => clean(r.name)));
    built.forEach((r, ri) => {
      const rd = `${dir}/Rooms/${pad(ri + 1)} ${rooms[ri]}`;
      out.push({ path: `${rd}/Room details.txt`, make: () => roomDetails(plan, r, lv, m) });
      const furn = furnitureIn(plan, r);
      if (furn.length) out.push({ path: `${rd}/Furniture list.csv`, make: () => csv([["Piece", "Width mm", "Depth mm", "Rotation"], ...furn.map((f) => [pieceName(f), Math.round(f.w), Math.round(f.h), f.rot])]) });
      if (parts.shop) {
        const pieces = furn.filter((f) => !NOT_SHOP.includes(f.kind));
        const names = uniq(pieces.map((f) => clean(pieceName(f))));
        pieces.forEach((f, fi) => {
          out.push({ path: `${rd}/Shop drawings/${names[fi]}.pdf`, make: async () => blobBytes((await (await ex()).shopDrawingPdf(plan, f, { sheet: "A3", style: "white" })).output("blob")) });
          if (parts.dxf) out.push({ path: `${rd}/Shop drawings/${names[fi]}.dxf`, make: async () => (await dxf()).shopDrawingDxf(f, { sheet: "A3", project: plan.name, revision: plan.revision }) });
        });
      }
    });
  });

  const all = levels.map((p) => costPlan(p, { marginRate: m }));
  out.push({ path: `${root}/Whole building/Area and cost by floor.csv`, make: () => csv([["Floor", "Rooms", "Area sq ft", "Estimate incl. GST"],
    ...levels.map((p, i) => [floors[i], p.rooms.filter((r) => !isUnbuilt(r)).length, Math.round(p.rooms.filter((r) => !isUnbuilt(r)).reduce((t, r) => t + roomAreaSqft(r), 0)), Math.round(all[i].total)]),
    ["Total", levels.reduce((t, p) => t + p.rooms.filter((r) => !isUnbuilt(r)).length, 0), Math.round(levels.reduce((t, p) => t + p.rooms.filter((r) => !isUnbuilt(r)).reduce((a, r) => a + roomAreaSqft(r), 0), 0)), Math.round(all.reduce((t, c) => t + c.total, 0))]]) });
  if (extras.elevation) { const e = extras.elevation; out.push({ path: `${root}/Whole building/Front elevation.png`, make: () => dataUrlBytes(e) }); }
  (extras.renders ?? []).forEach((u, i) => out.push({ path: `${root}/Renders/Render ${i + 1}.png`, make: () => dataUrlBytes(u) }));
  if (extras.requirements) { const q = extras.requirements; out.push({ path: `${root}/Requirements/${clean(q.fileName.replace(/\.txt$/i, ""))}.txt`, make: () => q.text }); }

  const readme = [
    `${root}`, "", "How this folder is arranged", "",
    ...levels.map((p, i) => `${pad(i + 1)} ${floors[i]}: plan${parts.dxf ? ", DXF" : ""}${parts.boq ? ", BOQ" : ""}, room schedule, and a Rooms folder with one folder for each of its ${p.rooms.filter((r) => !isUnbuilt(r)).length} rooms`),
    "Whole building: area and cost of every floor" + (extras.elevation ? ", and the front elevation" : ""),
    ...(extras.renders?.length ? ["Renders: the 3D pictures"] : []),
    ...(extras.requirements ? ["Requirements: the client's brief"] : []),
    "", "Each room folder has Room details.txt (size, area, finishes, doors and windows, furniture, lights, cost)" + (parts.shop ? ", a furniture list and shop drawings for each piece." : " and a furniture list."),
    ...(left.length ? ["", `Not included on this plan: ${left.join(", ")}.`] : []),
    "", "Made with Nightingale. Verify all dimensions on site.",
  ];
  out.unshift({ path: `${root}/00 Read me.txt`, make: () => readme.join("\r\n") + "\r\n" });
  return out;
}

/** Build the zip. onStep reports progress as files are made. */
export async function projectZip(levels: Plan[], parts: ZipParts, extras: ZipExtras = {}, onStep?: (done: number, total: number) => void): Promise<{ blob: Blob; name: string; count: number }> {
  const entries = projectEntries(levels, parts, extras);
  const files: ZipFile[] = [];
  for (const [i, e] of entries.entries()) { files.push({ path: e.path, data: await e.make() }); onStep?.(i + 1, entries.length); }
  const bytes = zipBytes(files);
  const root = entries[0]?.path.split("/")[0] ?? "Nightingale project";
  return { blob: new Blob([bytes as BlobPart], { type: "application/zip" }), name: `${root}.zip`, count: files.length };
}

// The design brief as one formatted HTML file: a title block with the key numbers, any conflicts first, then each
// section as an accordion (closed, one open at a time, all open when printed), and a drawing of every floor.
// It holds only what the client asked for: requirementsDoc already leaves out the rows that say no or not given.
import { floorLabel, levelName } from "./generator";
import { openingGeom, type Plan, type RoomKind } from "./plan";
import { CREATING, requirementsDoc, type DocRows, type Generated, type Requirements } from "./requirements";
import { formatFtIn, MM_PER_FT } from "./units";
import { sheetDataTag } from "./requirements-file";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (v: number) => Math.round(v).toLocaleString("en-IN");
const sqft = (w: number, h: number) => (w / MM_PER_FT) * (h / MM_PER_FT);

const FILL: Partial<Record<RoomKind, string>> = {
  bedroom: "#e0e7ff", living: "#fde68a", dining: "#fed7aa", kitchen: "#fecaca", toilet: "#bae6fd", puja: "#fbcfe8", study: "#ddd6fe",
  utility: "#e5e7eb", store: "#e5e7eb", stair: "#d1d5db", passage: "#f3f4f6", porch: "#cbd5e1", sitout: "#d9f99d", garden: "#bbf7d0", balcony: "#d1fae5",
};

/**
 * One floor drawn to scale: each room as a box with its name and size; open areas in green, parking in grey.
 * Doors show as gaps in the walls, the main entrance as an arrow marked "Entrance", and the road on the side
 * the plot faces. On the basement the stair and lift are marked as the way up to the house.
 */
function floorSvg(p: Plan) {
  const fp = p.footprint ?? { x: 0, y: 0, w: p.width, h: p.height };
  const W = 640, k = W / fp.w, H = Math.round(fp.h * k), PAD = 40;
  const X = (v: number) => ((v - fp.x) * k).toFixed(1), Y = (v: number) => ((v - fp.y) * k).toFixed(1);
  const basement = (p.level ?? 0) < 0;
  const rooms = p.rooms.map((r) => {
    const x = (r.x - fp.x) * k, y = (r.y - fp.y) * k, w = r.w * k, h = r.h * k;
    const big = w > 70 && h > 34;
    const fs = Math.max(8, Math.min(12, w / 9));
    const up = basement && (r.kind === "stair" || r.name === "Lift") ? ` <tspan fill="#0369a1">(up to the house)</tspan>` : "";
    const label = big ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 - 2).toFixed(1)}" font-size="${fs.toFixed(1)}" text-anchor="middle" font-weight="600">${esc(r.name)}${up}</text><text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + fs).toFixed(1)}" font-size="${(fs - 1.5).toFixed(1)}" text-anchor="middle" fill="#475569">${esc(`${formatFtIn(r.w)} × ${formatFtIn(r.h)}`)}</text>` : "";
    return `<g><title>${esc(`${r.name}, ${formatFtIn(r.w)} × ${formatFtIn(r.h)}`)}</title><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${FILL[r.kind] ?? "#f1f5f9"}" stroke="#334155" stroke-width="1.2"/>${label}</g>`;
  }).join("");
  // doors as white gaps in the wall, windows as a thin blue line
  const openings = p.openings.map((o) => {
    const g = openingGeom(p, o); if (!g) return "";
    const line = (c: string, sw: number) => `<line x1="${X(g.x1)}" y1="${Y(g.y1)}" x2="${X(g.x2)}" y2="${Y(g.y2)}" stroke="${c}" stroke-width="${sw}"/>`;
    return o.kind === "window" ? line("#38bdf8", 2) : line("#ffffff", 3.2);
  }).join("");
  // the main entrance: an arrow from outside pointing in through the door
  const e = p.openings.find((o) => o.entrance);
  const eg = e ? openingGeom(p, e) : null;
  let entrance = "";
  if (e && eg) {
    const out = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[e.side];
    const mx = (eg.x1 + eg.x2) / 2, my = (eg.y1 + eg.y2) / 2;
    const ax = +X(mx), ay = +Y(my), L = 30;
    const sx = ax + out[0] * L, sy = ay + out[1] * L;
    const tip = `${ax.toFixed(1)},${ay.toFixed(1)}`;
    const nx = -out[0], ny = -out[1], px = -ny, py = nx;
    const head = `${(ax - nx * 7 + px * 5).toFixed(1)},${(ay - ny * 7 + py * 5).toFixed(1)} ${tip} ${(ax - nx * 7 - px * 5).toFixed(1)},${(ay - ny * 7 - py * 5).toFixed(1)}`;
    const lx = sx + out[0] * 4, ly = sy + out[1] * (out[1] ? 10 : 0) + (out[1] === 0 ? 4 : 0);
    const anchor = out[0] > 0 ? "start" : out[0] < 0 ? "end" : "middle";
    entrance = `<g data-entrance="true"><title>Main entrance</title><line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${tip.split(",")[0]}" y2="${tip.split(",")[1]}" stroke="#dc2626" stroke-width="2.4"/><polyline points="${head}" fill="none" stroke="#dc2626" stroke-width="2.4"/><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-size="11" font-weight="700" fill="#dc2626" text-anchor="${anchor}">Entrance</text></g>`;
  }
  // the road along the side the plot faces
  const f = p.facing ?? "s";
  const road = f === "n" || f === "s"
    ? `<g data-road="${f}"><rect x="0" y="${f === "n" ? -PAD + 2 : H + PAD - 16}" width="${W}" height="14" fill="#e2e8f0"/><text x="${W / 2}" y="${f === "n" ? -PAD + 12.5 : H + PAD - 5.5}" font-size="10" text-anchor="middle" fill="#475569" letter-spacing="2">ROAD</text></g>`
    : `<g data-road="${f}"><rect x="${f === "w" ? -PAD + 2 : W + PAD - 16}" y="0" width="14" height="${H}" fill="#e2e8f0"/><text x="${f === "w" ? -PAD + 12.5 : W + PAD - 5.5}" y="${H / 2}" font-size="10" text-anchor="middle" fill="#475569" letter-spacing="2" transform="rotate(-90 ${f === "w" ? -PAD + 12.5 : W + PAD - 5.5} ${H / 2})">ROAD</text></g>`;
  return `<svg viewBox="${-PAD} ${-PAD} ${W + PAD * 2} ${H + PAD * 2}" role="img" aria-label="${esc(p.name)}" font-family="Inter, system-ui, sans-serif" fill="#0f172a">${road}${rooms}${openings}${entrance}</svg>`;
}

const rowsHtml = (rows: DocRows) => rows.length ? `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";

export function requirementsHtml(r: Requirements, opts: { generated?: Generated | null; date?: Date } = {}) {
  const g = opts.generated && opts.generated.plans.length && opts.generated.report.ok ? opts.generated : null;
  const doc = requirementsDoc(r, g);
  const date = (opts.date ?? new Date()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const title = r.name.trim() || "Home requirements";
  const floors = g ? g.plans.filter((p) => (p.level ?? 0) >= 0) : [];
  const built = floors.reduce((t, p) => t + p.rooms.filter((x) => x.kind !== "garden").reduce((u, x) => u + sqft(x.w, x.h), 0), 0);
  const cards: [string, string][] = [
    ["Plot", `${formatFtIn(r.plotW)} × ${formatFtIn(r.plotD)}`],
    ["Floors", `${floorLabel(r.floors)}${g?.plans.some((p) => p.level === -1) ? " + basement" : ""}`],
    ["Bedrooms", `${r.bedrooms} beds, ${r.bathrooms} baths`],
    ...(g?.report.parking?.cars ? [["Cars", `About ${g.report.parking.cars}`] as [string, string]] : []),
    ...(built ? [["Built-up", `${fmt(built)} sq ft`] as [string, string]] : []),
    ["Budget", doc.find((s) => s.id === "project")?.rows.find(([k]) => k === "Budget")?.[1] ?? ""],
  ];
  const conflicts = doc.find((s) => s.id === "conflicts");
  // the conflicts come right after the summary, so they are read first
  const shown = doc.filter((s) => s.id !== "assumptions" && s.id !== "conflicts");
  if (conflicts) shown.splice(1, 0, conflicts);
  const body = shown.map((s, i) => `
    <details name="brief" id="${esc(s.id)}"${s.id === "conflicts" ? ' class="warn"' : ""}>
      <summary><span class="n">${String(i + 1).padStart(2, "0")}</span><span class="t">${esc(s.title)}</span><span class="c">${s.rows.length + (s.groups ?? []).reduce((t, gr) => t + gr.rows.length, 0) || ""}</span></summary>
      <div class="body">
        ${rowsHtml(s.rows)}
        ${(s.groups ?? []).map((gr) => `<h4>${esc(gr.title)}</h4>${rowsHtml(gr.rows)}`).join("")}
        ${s.notes?.length ? `<ul>${s.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      </div>
    </details>`).join("");
  const plans = g ? `
    <details name="brief" id="drawings">
      <summary><span class="n">${String(shown.length + 1).padStart(2, "0")}</span><span class="t">Floor plans of the generated design</span><span class="c">${g.plans.length}</span></summary>
      <div class="body">${g.plans.map((p) => `<figure><figcaption>${esc(levelName(p.level ?? 0))}</figcaption>${floorSvg(p)}${(p.level ?? 0) < 0 && p.notes?.length ? `<p class="fig-note">${p.notes.map(esc).join(" ")}</p>` : ""}</figure>`).join("")}
        <p class="muted">Drawn to scale from the generated plan. Sizes are inside the walls, in feet and inches.</p></div>
    </details>` : "";
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Design brief</title>
<style>
  :root { --ink:#0f172a; --muted:#64748b; --line:#e2e8f0; --accent:#db2777; --soft:#fdf2f8; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f8fafc; color: var(--ink); font: 15px/1.55 Inter, system-ui, -apple-system, Segoe UI, sans-serif; }
  main { max-width: 860px; margin: 0 auto; padding: 40px 20px 60px; }
  header { text-align: center; padding-bottom: 24px; border-bottom: 1px solid var(--line); }
  .kicker { font-size: 11px; letter-spacing: .25em; text-transform: uppercase; color: var(--accent); font-weight: 700; }
  h1 { font: 600 34px/1.2 Georgia, "Times New Roman", serif; margin: 8px 0 6px; letter-spacing: -.01em; }
  .sub { color: var(--muted); font-size: 13px; }
  .cards { display: flex; gap: 10px; overflow-x: auto; padding: 18px 0 4px; scrollbar-width: none; }
  .card { flex: 0 0 auto; min-width: 128px; background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px; }
  .card b { display: block; font-size: 16px; } .card span { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
  .alert a { color: inherit; font-weight: 600; }
  .alert { margin: 18px 0 4px; padding: 12px 16px; border-radius: 12px; background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; font-size: 14px; }
  details { background: #fff; border: 1px solid var(--line); border-radius: 14px; margin-top: 10px; overflow: hidden; }
  details.warn { border-color: #fdba74; }
  summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 14px 18px; font-weight: 600; }
  summary::-webkit-details-marker { display: none; }
  summary::after { content: "+"; margin-left: auto; color: var(--muted); font-weight: 400; font-size: 20px; line-height: 1; }
  details[open] summary::after { content: "–"; }
  details[open] summary { border-bottom: 1px solid var(--line); background: var(--soft); }
  .n { color: var(--accent); font-variant-numeric: tabular-nums; font-size: 13px; }
  .c { font-size: 11px; color: var(--muted); font-weight: 500; background: #f1f5f9; border-radius: 99px; padding: 1px 8px; }
  .c:empty { display: none; }
  .body { padding: 6px 18px 16px; }
  dl { display: grid; grid-template-columns: minmax(0, 13rem) minmax(0, 1fr); margin: 8px 0 0; }
  dt, dd { padding: 7px 0; border-bottom: 1px solid #f1f5f9; margin: 0; }
  dt { color: var(--muted); padding-right: 16px; } dd { font-weight: 500; }
  h4 { margin: 18px 0 2px; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); }
  ul { margin: 12px 0 0; padding-left: 20px; } li { margin: 4px 0; }
  figure { margin: 14px 0 22px; } figcaption { font-weight: 600; margin-bottom: 6px; } .fig-note { font-size: 12px; color: #475569; margin: 6px 0 0; }
  svg { width: 100%; height: auto; background: #fff; }
  .muted { color: var(--muted); font-size: 12px; }
  footer { margin-top: 28px; color: var(--muted); font-size: 12px; text-align: center; }
  @media (max-width: 560px) { dl { grid-template-columns: 1fr; } dt { border: 0; padding-bottom: 0; } }
  @media print { body { background: #fff; } main { padding: 0; } details { break-inside: avoid; border-color: #cbd5e1; } summary::after { content: ""; } .cards { flex-wrap: wrap; } }
</style></head>
<body><main>
  <header>
    <div class="kicker">Nightingale · Design brief</div>
    <h1>${esc(title)}</h1>
    <div class="sub">${esc(`${CREATING[r.creating].label} · ${floorLabel(r.floors)} · ${r.city} · Prepared ${date}`)}</div>
    <div class="cards">${cards.filter(([, v]) => v).map(([k, v]) => `<div class="card"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>
  </header>
  ${conflicts ? `<div class="alert"><b>${conflicts.groups?.length === 1 ? "1 conflict" : `${conflicts.groups?.length ?? 0} conflicts`} to settle</b> before the design goes ahead. <a href="#conflicts" onclick="document.getElementById('conflicts').open = true">See ${conflicts.groups?.length === 1 ? "it" : "them"} here</a>.</div>` : ""}
  ${body}
  ${plans}
  <footer>Made with Nightingale. Rooms follow NBC 2016 minimum sizes. Check local bye-laws for setbacks, coverage and height before approval.<br>Accordion layout after patterns on 21st.dev.</footer>
</main>
<script>
  // printing shows every section; on screen one section opens at a time
  addEventListener("beforeprint", () => document.querySelectorAll("details").forEach((d) => { d.dataset.was = d.open ? "1" : ""; d.removeAttribute("name"); d.open = true; }));
  addEventListener("afterprint", () => document.querySelectorAll("details").forEach((d) => { d.open = !!d.dataset.was; d.setAttribute("name", "brief"); }));
  document.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => { if (d.open) document.querySelectorAll("details").forEach((o) => { if (o !== d && o.getAttribute("name")) o.open = false; }); }));
</script>
${sheetDataTag(r)}
</body></html>`;
}

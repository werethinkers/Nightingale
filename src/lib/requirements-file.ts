// A downloaded requirements sheet (the HTML brief) or project data file (JSON) carries the family's answers, so
// it can be uploaded later to start a new design from where they left off.
import { DEFAULT_REQUIREMENTS, syncFloorPlan, type Requirements } from "./requirements";

export const SHEET_DATA_ID = "ng-requirements";
export const SHEET_FORMAT = "nightingale-requirements";
const VERSION = 1;

/** The answers as they travel inside a file. */
export const sheetPayload = (r: Requirements) => ({ format: SHEET_FORMAT, version: VERSION, requirements: r });

/** A script tag the browser never runs, holding the answers; "<" is escaped so no text in them can end the tag. */
export function sheetDataTag(r: Requirements) {
  return `<script type="application/json" id="${SHEET_DATA_ID}">${JSON.stringify(sheetPayload(r)).replace(/</g, "\\u003c")}</script>`;
}

export type ReadResult = { ok: true; requirements: Requirements } | { ok: false; error: string };

const OLD = "This file was made before uploads were possible, so it doesn't carry your answers. Download the sheet again from a design and upload that one.";
const NOT_OURS = "This doesn't look like a requirements sheet or project data file from Nightingale.";

/** Read a downloaded sheet (HTML) or project data (JSON) back into requirements. */
export function readRequirementsFile(text: string): ReadResult {
  const t = text.trim();
  let raw: unknown;
  if (t.startsWith("{")) {
    try { raw = JSON.parse(t); } catch { return { ok: false, error: NOT_OURS }; }
  } else {
    const m = t.match(new RegExp(`<script[^>]*id=["']${SHEET_DATA_ID}["'][^>]*>([\\s\\S]*?)</script>`, "i"));
    if (!m) return { ok: false, error: /Nightingale/.test(t) ? OLD : NOT_OURS };
    try { raw = JSON.parse(m[1]); } catch { return { ok: false, error: NOT_OURS }; }
  }
  const o = raw as { format?: string; requirements?: unknown; source?: { format?: string; requirements?: unknown } } | null;
  const req = o?.format === SHEET_FORMAT ? o.requirements : o?.source?.format === SHEET_FORMAT ? o.source.requirements : null;
  if (!req) return { ok: false, error: o && typeof o === "object" && "project" in o ? OLD : NOT_OURS };
  return fromObject(req);
}

/** Answers from a file, checked and filled out with today's defaults for anything added since it was made. */
export function fromObject(v: unknown): ReadResult {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, error: NOT_OURS };
  const x = v as Record<string, unknown>;
  const num = (k: string) => typeof x[k] === "number" && Number.isFinite(x[k] as number) && (x[k] as number) > 0;
  if (!num("plotW") || !num("plotD") || !num("floors")) return { ok: false, error: NOT_OURS };
  const d = DEFAULT_REQUIREMENTS as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = { ...d };
  for (const k of Object.keys(d)) {
    if (!(k in x)) continue;
    const def = d[k], val = x[k];
    // only keep a value of the kind the app expects, so an odd file can't break the form
    if (def === null || val === null) { out[k] = val; continue; }
    if (Array.isArray(def)) { if (Array.isArray(val)) out[k] = val; continue; }
    if (typeof def === "object") { if (val && typeof val === "object" && !Array.isArray(val)) out[k] = { ...(def as object), ...(val as object) }; continue; }
    if (typeof val === typeof def) out[k] = val;
  }
  if(typeof x.smallerOk==="boolean")out.smallerOk=x.smallerOk;
  if(typeof x.basement==="boolean") out.basement=x.basement;
  if(x.staffAt==="parking"||x.staffAt==="home")out.staffAt=x.staffAt;
  return { ok: true, requirements: syncFloorPlan(out as unknown as Requirements) };
}

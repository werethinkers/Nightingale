"use client";
import { create } from "zustand";
import { migrate, sampleImagePlan, checkPlan, type Plan } from "./plan";
import type { Edit, ParseResult, ViewMode } from "./voice";
import { costPlan, formatINR } from "./cost";
import { generateHome, type GenReport } from "./generator";

export type AiNote = { ok: boolean; text: string; issues?: string[] };

export type InspectMode = "solid" | "xray" | "exploded" | "section";
export type Change = {
  label: string; at: number;
  costBefore: number; costAfter: number;
  issuesBefore: number; issuesAfter: number;
  /** Everything downstream that was regenerated from the same plan object. */
  downstream: string[];
};

export type OptionsNav = { roomId?: string; category?: string; tab?: "browse" | "estimate" };

type History = Pick<State, "plan" | "levels" | "levelIndex" | "genReport" | "requirements">;

type State = {
  plan: Plan;
  past: History[];
  future: History[];
  selectedId: string | null;
  view: ViewMode;
  inspect: { id: string; mode: InspectMode } | null;
  lastRoomIds: string[];
  lastFurnitureIds: string[];
  highlightIds: string[];
  cloudId: string | null;
  documentVersion: number;
  levels: Plan[] | null;
  levelIndex: number;
  genReport: GenReport | null;
  /** The client's requirements brief from New design, as a plain-text file to download. */
  requirements: { text: string; fileName: string; type?: string } | null;
  lastChange: Change | null;
  /** What Gemini did when New design last built the house (or why it didn't run). */
  aiNote: AiNote | null;
  setAiNote: (n: AiNote | null) => void;
  marginRate: number;
  overlays: { clearance: boolean; lux: boolean; dims: boolean };
  /** Options page (room → category → product → estimate); null = closed */
  options: OptionsNav | null;
  setOptions: (o: OptionsNav | null) => void;
  /** newDesign (or resetHistory, a fresh load) drops the floors of an earlier generated building. */
  setPlan: (p: Plan, opts?: { resetHistory?: boolean; label?: string; newDesign?: boolean }) => void;
  update: (fn: (p: Plan) => Plan, label?: string) => void;
  select: (id: string | null) => void;
  setView: (v: ViewMode) => void;
  setInspect: (i: { id: string; mode: InspectMode } | null) => void;
  undo: () => void;
  redo: () => void;
  runVoice: (r: Extract<ParseResult, { ok: true }>) => string;
  setCloudId: (id: string | null) => void;
  setLevels: (levels: Plan[], report: GenReport | null, requirements?: { text: string; fileName: string; type?: string } | null, newDesign?: boolean) => void;
  switchLevel: (i: number) => void;
  /** Replace every floor at once (e.g. a design pass), keeping the floor you are on and one undo step. */
  replaceLevels: (levels: Plan[], label: string) => void;
  setMargin: (m: number) => void;
  toggleOverlay: (k: keyof State["overlays"]) => void;
  dragStart: Plan | null;
  beginDrag: () => void;
  dragUpdate: (fn: (p: Plan) => Plan) => void;
  endDrag: (label?: string) => void;
};

const snapshot = (s: History, plan = s.plan): History => ({ plan, levels: s.levels, levelIndex: s.levelIndex, genReport: s.genReport, requirements: s.requirements });
const clone = (p: Plan): Plan => structuredClone(p);
const LS_KEY = "nightingale:plan:v2";
const total = (p: Plan) => costPlan(p).total;
const issueCount = (p: Plan) => checkPlan(p).filter((i) => i.level === "error").length;

/** What else changed when the plan changed: the blueprint's "downstream updates" panel. */
function downstreamOf(before: Plan, after: Plan): string[] {
  const out: string[] = [];
  const changedFurn = after.furniture.filter((f) => {
    const b = before.furniture.find((x) => x.id === f.id);
    return !b || JSON.stringify(b) !== JSON.stringify(f);
  });
  if (changedFurn.length) out.push(`3D model, BOM and shop drawing for ${changedFurn.length} piece${changedFurn.length > 1 ? "s" : ""}`);
  const changedRooms = after.rooms.filter((r) => { const b = before.rooms.find((x) => x.id === r.id); return !b || JSON.stringify(b) !== JSON.stringify(r); });
  if (changedRooms.length) out.push(`Plan, 3D walls, DXF and BOQ for ${changedRooms.map((r) => r.name).slice(0, 4).join(", ")}${changedRooms.length > 4 ? "…" : ""}`);
  if (before.openings.length !== after.openings.length) out.push("Door and window schedule, wall openings in 3D");
  if (before.lights.length !== after.lights.length) out.push("Lighting plan and lux heatmap");
  if (JSON.stringify(before.palette) !== JSON.stringify(after.palette)) out.push("Every room that uses the palette");
  out.push("Live cost, client share link");
  return out;
}

function changeOf(before: Plan, after: Plan, label: string): Change {
  return { label, at: Date.now(), costBefore: total(before), costAfter: total(after), issuesBefore: issueCount(before), issuesAfter: issueCount(after), downstream: downstreamOf(before, after) };
}

export const useStudio = create<State>((set, get) => ({
  plan: sampleImagePlan(),
  past: [],
  future: [],
  selectedId: null,
  view: "2d",
  inspect: null,
  options: null,
  setOptions: (o) => set({ options: o }),
  lastRoomIds: [],
  lastFurnitureIds: [],
  highlightIds: [],
  cloudId: null,
  documentVersion: 0,
  levels: null,
  levelIndex: 0,
  genReport: null,
  requirements: null,
  lastChange: null,
  aiNote: null,
  setAiNote: (n) => set({ aiNote: n }),
  marginRate: 0.25,
  overlays: { clearance: true, lux: false, dims: true },
  setCloudId: (id) => set({ cloudId: id }),
  setMargin: (m) => set({ marginRate: m }),
  toggleOverlay: (k) => set((s) => ({ overlays: { ...s.overlays, [k]: !s.overlays[k] } })),
  dragStart: null,
  beginDrag: () => set((s) => ({ dragStart: s.plan })),
  dragUpdate: (fn) => set((s) => ({ plan: fn(clone(s.plan)) })),
  endDrag: (label = "Drag") => set((s) => (s.dragStart && s.dragStart !== s.plan
    ? { past: [...s.past, snapshot(s, s.dragStart)].slice(-100), future: [], dragStart: null, lastChange: changeOf(s.dragStart, s.plan, label) }
    : { dragStart: null })),
  setPlan: (p, opts) => set((s) => ({ ...(opts?.resetHistory || opts?.newDesign ? { levels: null, levelIndex: 0, genReport: null, requirements: null, aiNote: null, cloudId: null, documentVersion: s.documentVersion + 1, inspect: null, options: null, dragStart: null, lastRoomIds: [], lastFurnitureIds: [], highlightIds: [] } : {}), plan: migrate(p), past: (opts?.resetHistory || opts?.newDesign) ? [] : [...s.past, snapshot(s)].slice(-100), future: [], selectedId: null, lastChange: opts?.label ? changeOf(s.plan, p, opts.label) : (opts?.resetHistory || opts?.newDesign) ? null : s.lastChange })),
  update: (fn, label = "Edit") => set((s) => {
    const next = fn(clone(s.plan));
    return { past: [...s.past, snapshot(s)].slice(-100), future: [], plan: next, lastChange: changeOf(s.plan, next, label) };
  }),
  select: (id) => set({ selectedId: id }),
  setView: (v) => set({ view: v }),
  setInspect: (i) => set({ inspect: i, view: i ? "inspect" : get().view === "inspect" ? "3d" : get().view }),
  undo: () => set((s) => (s.past.length ? { ...s.past[s.past.length - 1], selectedId: null, inspect: null, past: s.past.slice(0, -1), future: [snapshot(s), ...s.future], lastChange: changeOf(s.plan, s.past[s.past.length - 1].plan, "Undo") } : s)),
  redo: () => set((s) => (s.future.length ? { ...s.future[0], selectedId: null, inspect: null, future: s.future.slice(1), past: [...s.past, snapshot(s)], lastChange: changeOf(s.plan, s.future[0].plan, "Redo") } : s)),
  setLevels: (levels, report, requirements = null, newDesign = false) => set((s) => levels.length ? ({ levels, levelIndex: 0, genReport: report, requirements, aiNote: null, plan: levels[0], ...(newDesign ? { cloudId: null, documentVersion: s.documentVersion + 1, inspect: null, options: null, dragStart: null } : {}), past: newDesign ? [] : [...s.past, snapshot(s)].slice(-100), future: [], selectedId: null, lastChange: changeOf(s.plan, levels[0], "Generated plan") }) : s),
  replaceLevels: (levels, label) => set((s) => {
    if (!levels.length) return s;
    const i = Math.min(s.levelIndex, levels.length - 1);
    return { levels: s.levels ? levels : null, plan: levels[i], levelIndex: s.levels ? i : 0, past: [...s.past, snapshot(s)].slice(-100), future: [], lastChange: changeOf(s.plan, levels[i], label) };
  }),
  switchLevel: (i) => set((s) => {
    if (!s.levels?.[i]) return s;
    const levels = [...s.levels]; levels[s.levelIndex] = s.plan;
    return { levels, levelIndex: i, plan: levels[i], past: [], future: [], selectedId: null };
  }),

  /** Apply a parsed voice sentence as ONE undo step and return the spoken confirmation. */
  runVoice: (r) => {
    const s = get();
    const spoken: string[] = [];
    const highlight: string[] = [];
    let planChanged = false;
    const before = s.plan;
    for (const e of r.edits as Edit[]) {
      switch (e.kind) {
        case "undo": get().undo(); spoken.push(e.say); break;
        case "redo": get().redo(); spoken.push(e.say); break;
        case "view": if (e.inspect) set({ inspect: { id: e.inspect.id, mode: e.inspect.mode ?? "solid" }, view: "inspect", selectedId: e.inspect.id }); else set({ view: e.mode }); spoken.push(e.say); break;
        case "select": set({ selectedId: e.id }); spoken.push(e.say); break;
        case "options": set({ options: { roomId: e.roomId, category: e.category, tab: e.tab ?? "browse" } }); spoken.push(e.say); break;
        case "cost": {
          const c = costPlan(get().plan, { marginRate: s.marginRate });
          if (e.roomId) {
            const lines = c.lines.filter((l) => l.roomId === e.roomId);
            const t = lines.reduce((a, l) => a + l.total, 0);
            spoken.push(`${lines[0]?.room ?? "That room"} comes to ${formatINR(t)} including GST, over ${lines.length} line items.`);
          } else spoken.push(`The estimate is ${formatINR(c.total)} including 18% GST: materials ${formatINR(c.material)}, labour ${formatINR(c.labour)}, at ${c.city} rates.`);
          break;
        }
        case "costDelta": {
          const lc = get().lastChange;
          if (!lc) { spoken.push("Nothing has changed yet."); break; }
          const d = lc.costAfter - lc.costBefore;
          spoken.push(d === 0 ? `“${lc.label}” didn't change the cost.` : `“${lc.label}” ${d > 0 ? "added" : "saved"} ${formatINR(Math.abs(d))}. The total is now ${formatINR(lc.costAfter)}.`);
          break;
        }
        case "generate": {
          const g = generateHome(e.brief);
          if (!g.plans.length) { spoken.push(g.report.errors.join(" ")); break; }
          get().setLevels(g.plans, g.report, null, true);
          spoken.push(e.say);
          break;
        }
        case "plan": planChanged = true; highlight.push(...e.highlight); spoken.push(e.say); break;
      }
    }
    if (planChanged) {
      const label = r.edits.filter((e) => e.kind === "plan").map((e) => e.chip).join(" · ");
      set((st) => ({ past: [...st.past, snapshot(s, before)].slice(-100), future: [], plan: r.plan, lastChange: changeOf(before, r.plan, label) }));
      const lc = get().lastChange!;
      const d = lc.costAfter - lc.costBefore;
      if (Math.abs(d) >= 1) spoken.push(`Cost ${d > 0 ? "up" : "down"} ${formatINR(Math.abs(d))}.`);
    }
    set({ lastRoomIds: r.rooms, lastFurnitureIds: r.furniture, highlightIds: highlight });
    if (highlight.length) setTimeout(() => { if (get().highlightIds === highlight) set({ highlightIds: [] }); }, 2000);
    return spoken.filter(Boolean).join(" ");
  },
}));

const strip = ({ building: _b, ...p }: Plan): Plan => p; // eslint-disable-line @typescript-eslint/no-unused-vars

/** The whole design as one saved object: the open floor, plus every floor and the brief when it has more than one. */
export function bundle(st: Pick<State, "plan" | "levels" | "levelIndex" | "requirements"> = useStudio.getState()): Plan {
  const plan = strip(st.plan);
  if (!st.levels?.length) return st.requirements ? { ...plan, building: { levels: [plan], levelIndex: 0, requirements: st.requirements } } : plan;
  const levels = st.levels.map((l, i) => strip(i === st.levelIndex ? st.plan : l));
  return { ...plan, building: { levels, levelIndex: st.levelIndex, requirements: st.requirements } };
}

/** Open a saved design: all its floors when it was saved with them, else the one plan. */
export function restore(saved: Plan) {
  const b = saved.building;
  if (b?.levels?.length) {
    const levels = b.levels.map((l) => migrate(strip(l)));
    const i = Number.isInteger(b.levelIndex) ? Math.min(Math.max(0, b.levelIndex), levels.length - 1) : 0;
    useStudio.getState().setPlan(levels[i], { resetHistory: true });
    useStudio.setState({ levels: levels.length > 1 ? levels : null, levelIndex: levels.length > 1 ? i : 0, requirements: b.requirements ?? null });
  } else useStudio.getState().setPlan(strip(saved), { resetHistory: true });
}

// The browser copy lives in IndexedDB, which holds plans with floor-plan pictures; localStorage (about 5 MB)
// is only the fallback, and was silently dropping big designs before.
const DB = "nightingale", STORE = "kv";
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    if (typeof indexedDB === "undefined") { fail(new Error("no IndexedDB")); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb();
  try {
    return await new Promise<T>((ok, fail) => {
      const tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error ?? req.error);
    });
  } finally { db.close(); }
}

/** Save the design on this device. Resolves false when the browser refused it (storage full or blocked). */
export async function saveLocal(p: Plan = bundle()): Promise<boolean> {
  const text = JSON.stringify(p);
  try {
    await idbDo("readwrite", (s) => s.put(text, LS_KEY));
    try { localStorage.removeItem(LS_KEY); } catch { /* the IndexedDB copy is the one we read first */ }
    return true;
  } catch {
    try { localStorage.setItem(LS_KEY, text); return true; } catch { return false; }
  }
}
export async function loadLocal(): Promise<Plan | null> {
  let t: string | null | undefined;
  // A v2 fallback is newer than a failed IndexedDB write: successful IDB saves remove it.
  try { t = localStorage.getItem(LS_KEY); } catch { /* private mode */ }
  if (!t) try { t = await idbDo<string | undefined>("readonly", (s) => s.get(LS_KEY) as IDBRequest<string | undefined>); } catch { /* fall back below */ }
  try { t ??= localStorage.getItem("nightingale:plan:v1"); } catch { /* private mode */ }
  try { return t ? migrate(JSON.parse(t)) : null; } catch { return null; }
}

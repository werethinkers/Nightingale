"use client";
import { create } from "zustand";
import { costBreakdown, placeFurniture, sampleImagePlan, type Plan } from "./plan";
import type { Action } from "./voice";
import { formatINR, formatFtIn } from "./units";
import { WALL_COLORS, FLOORS } from "./materials";

type State = {
  plan: Plan;
  past: Plan[];
  future: Plan[];
  selectedId: string | null;
  view: "2d" | "3d";
  lastRoomIds: string[];
  highlightIds: string[];
  cloudId: string | null;
  setPlan: (p: Plan, opts?: { resetHistory?: boolean }) => void;
  update: (fn: (p: Plan) => Plan) => void;
  select: (id: string | null) => void;
  setView: (v: "2d" | "3d") => void;
  undo: () => void;
  redo: () => void;
  apply: (actions: Action[]) => { spoken: string; problems: string[] };
  setCloudId: (id: string | null) => void;
  dragStart: Plan | null;
  beginDrag: () => void;
  dragUpdate: (fn: (p: Plan) => Plan) => void;
  endDrag: () => void;
};

const clone = (p: Plan): Plan => structuredClone(p);
const LS_KEY = "nightingale:plan:v1";

export const useStudio = create<State>((set, get) => ({
  plan: sampleImagePlan(),
  past: [],
  future: [],
  selectedId: null,
  view: "2d",
  lastRoomIds: [],
  highlightIds: [],
  cloudId: null,
  setCloudId: (id) => set({ cloudId: id }),
  dragStart: null,
  beginDrag: () => set((s) => ({ dragStart: s.plan })),
  dragUpdate: (fn) => set((s) => ({ plan: fn(clone(s.plan)) })),
  endDrag: () => set((s) => (s.dragStart && s.dragStart !== s.plan ? { past: [...s.past, s.dragStart].slice(-100), future: [], dragStart: null } : { dragStart: null })),
  setPlan: (p, opts) => set((s) => ({ plan: p, past: opts?.resetHistory ? [] : [...s.past, s.plan].slice(-100), future: [], selectedId: null })),
  update: (fn) => set((s) => ({ past: [...s.past, s.plan].slice(-100), future: [], plan: fn(clone(s.plan)) })),
  select: (id) => set({ selectedId: id }),
  setView: (v) => set({ view: v }),
  undo: () => set((s) => (s.past.length ? { plan: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.plan, ...s.future] } : s)),
  redo: () => set((s) => (s.future.length ? { plan: s.future[0], future: s.future.slice(1), past: [...s.past, s.plan] } : s)),

  /** Apply parsed voice actions as ONE undo step. */
  apply: (actions) => {
    const s = get();
    const problems: string[] = [];
    const spoken: string[] = [];
    let changed = false;
    const next = clone(s.plan);
    let roomIds: string[] = s.lastRoomIds;
    const highlight: string[] = [];
    const nameOf = (id: string) => next.rooms.find((r) => r.id === id)?.name ?? "room";

    for (const a of actions) {
      switch (a.type) {
        case "undo": get().undo(); spoken.push("Undone."); break;
        case "redo": get().redo(); spoken.push("Redone."); break;
        case "view": set({ view: a.mode }); spoken.push(a.mode === "3d" ? "Showing 3D." : "Showing the 2D plan."); break;
        case "select": set({ selectedId: a.roomId }); roomIds = [a.roomId]; spoken.push(`Selected ${nameOf(a.roomId)}.`); break;
        case "cost": {
          const c = costBreakdown(s.plan);
          spoken.push(`Estimated finishing cost is ${formatINR(c.low)} to ${formatINR(c.high)}.`);
          break;
        }
        case "setWall":
          for (const id of a.roomIds) { const r = next.rooms.find((x) => x.id === id); if (r) { r.wallColor = a.color; highlight.push(id); changed = true; } }
          roomIds = a.roomIds;
          spoken.push(`${a.roomIds.map(nameOf).join(", ")} walls are now ${WALL_COLORS.find((c) => c.id === a.color)?.name}.`);
          break;
        case "setFloor":
          for (const id of a.roomIds) { const r = next.rooms.find((x) => x.id === id); if (r) { r.floor = a.material; highlight.push(id); changed = true; } }
          roomIds = a.roomIds;
          spoken.push(`${a.roomIds.map(nameOf).join(", ")} floor is now ${FLOORS.find((f) => f.id === a.material)?.name}.`);
          break;
        case "resize": {
          const r = next.rooms.find((x) => x.id === a.roomId); if (!r) break;
          if (a.dim === "w") r.w = a.mm; else r.h = a.mm;
          // keep furniture inside the room
          for (const f of next.furniture.filter((f) => f.roomId === r.id)) {
            f.x = Math.min(Math.max(f.x, r.x), r.x + r.w - f.w);
            f.y = Math.min(Math.max(f.y, r.y), r.y + r.h - f.h);
          }
          highlight.push(r.id); changed = true; roomIds = [r.id];
          spoken.push(`${r.name} ${a.dim === "w" ? "width" : "length"} set to ${formatFtIn(a.mm)}.`);
          break;
        }
        case "addFurniture": {
          const r = next.rooms.find((x) => x.id === a.roomId); if (!r) break;
          const f = placeFurniture(a.kind, r);
          if (!f) { problems.push(`That doesn't fit in ${r.name} with walking space around it.`); break; }
          next.furniture.push(f); highlight.push(f.id); changed = true; roomIds = [r.id];
          spoken.push(`Added to ${r.name}.`);
          break;
        }
        case "removeFurniture":
          next.furniture = next.furniture.filter((f) => !a.ids.includes(f.id)); changed = true;
          spoken.push("Removed.");
          break;
        case "rename": {
          const r = next.rooms.find((x) => x.id === a.roomId); if (r) { r.name = a.name; changed = true; spoken.push(`Renamed to ${a.name}.`); }
          break;
        }
      }
    }
    if (changed) set((st) => ({ past: [...st.past, st.plan].slice(-100), future: [], plan: next }));
    set({ lastRoomIds: roomIds, highlightIds: highlight });
    if (highlight.length) setTimeout(() => set({ highlightIds: [] }), 2000);
    return { spoken: [...spoken, ...problems].join(" "), problems };
  },
}));

export function saveLocal(p: Plan) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(p)); } catch { /* quota: underlay images can be large */ }
}
export function loadLocal(): Plan | null {
  try { const t = localStorage.getItem(LS_KEY); return t ? (JSON.parse(t) as Plan) : null; } catch { return null; }
}

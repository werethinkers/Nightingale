// What a room needs before anyone would call it furnished. The design layer is asked for all of this
// and usually gives most of it; whatever is still missing when its answer has been applied is put in
// here, so no room in a finished design is ever empty or half-equipped.
//
// Everything is placed through the engine's own anchors and collision rules, so a piece that cannot
// stand anywhere is simply left out rather than drawn through a door.
import { FURNITURE_CATALOG, defaultParams, type FurnitureKind } from "./furniture";
import { clamp, doorSwingRect, fitsAt, isOutdoor, roomAreaSqm, uid, validAnchors, type Anchor, type Furniture, type Plan, type Room, isUnbuilt} from "./plan";

/** The parts of the client's brief that change what goes into a room. */
export type FurnishOpts = {
  bedSize?: "queen" | "king" | "mixed";
  diningSeats?: number; drawingSeats?: number; loungeSeats?: number;
  kitchenExtras?: string[]; gymUse?: string[];
  study?: boolean; kids?: number; elderly?: number;
  parking?: "none" | "bike" | "car" | "two-cars";
};

type Want = { kind: FurnitureKind; n?: number; w?: number; d?: number; params?: Record<string, number | string> };

const has = (list: string[] | undefined, re: RegExp) => (list ?? []).some((x) => re.test(x));
/** A dining table for this many people, and how deep it has to be. */
export function tableFor(seats: number): [number, number] {
  const s = clamp(Math.round(seats || 6), 2, 14);
  return [s <= 4 ? 1200 : s <= 6 ? 1800 : s <= 8 ? 2100 : s <= 10 ? 2700 : 3000, s <= 6 ? 900 : 1050];
}
/** Sofas and chairs for a room that seats this many. */
function seating(seats: number): Want[] {
  const s = clamp(Math.round(seats || 5), 2, 14);
  const out: Want[] = [{ kind: "sofa", w: s >= 6 ? 2400 : 2200 }];
  if (s >= 5) out.push({ kind: "sofa", w: 1700, params: { seats: 2 } });
  out.push({ kind: "armchair", n: s >= 8 ? 2 : 1 });
  return out;
}

/** Everything this room should hold, in the order it should be placed: big pieces first. */
export function needsFor(room: Room, o: FurnishOpts): Want[] {
  const name = room.name, area = roomAreaSqm(room), side = Math.min(room.w, room.h);
  if (isUnbuilt(room) || room.kind === "stair" || room.kind === "passage" || /^lift$/i.test(name)) return [];

  if (/^dressing/i.test(name)) return [{ kind: "wardrobe", n: 2, w: Math.min(2100, Math.max(room.w, room.h) - 600) }, { kind: "dresser" }, { kind: "mirror" }];
  if (/^home gym|^gym/i.test(name)) {
    const g = o.gymUse;
    const out: Want[] = [];
    if (!g?.length || has(g, /cardio|treadmill|running/i)) out.push({ kind: "treadmill" });
    if (has(g, /cycl|bike/i)) out.push({ kind: "exercise-bike" });
    if (!g?.length || has(g, /weight/i)) out.push({ kind: "weight-rack" });
    if (has(g, /yoga|stretch/i)) out.push({ kind: "yoga-mat" });
    out.push({ kind: "gym-mirror", w: Math.min(3000, Math.max(room.w, room.h) - 400) });
    return out;
  }
  if (/^home theatre/i.test(name)) return [...seating(o.loungeSeats ?? 6), { kind: "tv", w: 1800 }, { kind: "rug" }];
  if (/^staff room/i.test(name)) return [{ kind: "single-bed" }, { kind: "wardrobe", w: 900 }, { kind: "shelving-rack", w: 900 }];
  if (/^library/i.test(name)) return [{ kind: "bookshelf", n: 3 }, { kind: "lounge-chair" }, { kind: "side-table" }, { kind: "rug" }];
  if (/^play ?room/i.test(name)) return [{ kind: "rug" }, { kind: "shelving-rack", w: 1200 }, { kind: "ottoman" }];
  if (/store|linen/i.test(name) && room.kind !== "kitchen") return [{ kind: "shelving-rack", n: area > 4 ? 2 : 1 }];

  switch (room.kind) {
    case "bedroom": {
      const kidsRoom = /kids|child/i.test(name);
      const bunk = kidsRoom && (o.kids ?? 0) >= 2 && area >= 11;
      const king = o.bedSize === "king" || (o.bedSize === "mixed" && /master/i.test(name));
      const bed: Want = bunk ? { kind: "bunk-bed" }
        : kidsRoom ? { kind: "single-bed" }
        : { kind: "bed", w: king ? 1950 : 1700, params: { mattress: king ? "king" : "queen" } };
      const out: Want[] = [bed, { kind: "wardrobe", w: Math.min(2100, Math.max(room.w, room.h) - 1200) }];
      out.push({ kind: "bedside-table", n: kidsRoom ? 1 : 2 });
      if (area >= 13) out.push({ kind: /master/i.test(name) ? "dresser" : "chest-of-drawers" });
      if (kidsRoom || (o.study && /master/i.test(name) === false)) out.push({ kind: "desk", w: 1100 }, { kind: "office-chair" });
      if (area >= 16) out.push({ kind: "armchair" });
      out.push({ kind: "rug" }, { kind: "curtain" });
      return out;
    }
    case "living": {
      const formal = /drawing/i.test(name);
      const seats = formal ? o.drawingSeats : o.loungeSeats;
      const out: Want[] = [...seating(seats ?? 6), { kind: "coffee-table" }, { kind: "side-table", n: 2 }];
      if (!formal) out.push({ kind: "tv-unit", w: Math.min(2100, Math.max(room.w, room.h) - 1200) }, { kind: "tv" });
      else out.push({ kind: "console" });
      out.push({ kind: "rug", w: 2400, d: 1700 }, { kind: "plant" }, { kind: "curtain" });
      return out;
    }
    case "dining": {
      const [w, d] = tableFor(o.diningSeats ?? 6);
      const seats = clamp(Math.round(o.diningSeats ?? 6), 2, 12);
      return [{ kind: "dining-table", w, d }, { kind: "dining-chair", n: seats }, { kind: "sideboard", w: Math.min(1500, Math.max(room.w, room.h) - 900) }, { kind: "curtain" }];
    }
    case "kitchen": {
      const run = Math.min(3000, Math.max(room.w, room.h) - 600);
      const out: Want[] = [{ kind: "kitchen-counter", w: run }, { kind: "hob" }, { kind: "sink" }, { kind: "fridge" }, { kind: "tall-unit" }];
      const k = o.kitchenExtras;
      if (!k?.length || has(k, /chimney|hob/i)) out.push({ kind: "chimney" });
      if (has(k, /oven/i)) out.push({ kind: "oven" });
      if (has(k, /dishwash/i)) out.push({ kind: "dishwasher" });
      if (has(k, /pantry/i)) out.push({ kind: "tall-unit", w: 600 });
      if (has(k, /breakfast|counter seating/i) && area >= 10) out.push({ kind: "breakfast-counter" });
      if (has(k, /microwave/i)) out.push({ kind: "microwave" });
      if (area >= 16 && side >= 3300) out.push({ kind: "kitchen-island" });
      return out;
    }
    case "toilet": {
      const out: Want[] = [{ kind: "toilet-wc" }];
      out.push(side >= 1800 && area >= 4 ? { kind: "vanity", w: Math.min(1200, side - 300) } : { kind: "basin" });
      if (area >= 7 && side >= 1700) out.push({ kind: "bathtub" });
      else if (side >= 1400) out.push({ kind: "shower" });
      out.push({ kind: "mirror" }, { kind: "towel-rail" });
      return out;
    }
    case "wash": return [{ kind: "basin" }, { kind: "mirror" }];
    case "utility": return [{ kind: "washing-machine" }, { kind: "sink" }, { kind: "shelving-rack", w: 900 }];
    case "puja": return [{ kind: "altar", w: Math.min(1200, Math.max(room.w, room.h) - 400) }, { kind: "rug", w: 900, d: 1200 }];
    case "study": case "office": return [{ kind: "desk", w: Math.min(1500, Math.max(room.w, room.h) - 900) }, { kind: "office-chair" }, { kind: "bookshelf", n: area >= 9 ? 2 : 1 }, { kind: "rug" }, { kind: "curtain" }];
    case "store": return [{ kind: "shelving-rack", n: area > 4 ? 2 : 1 }];
    case "porch": return o.parking === "car" || o.parking === "two-cars" ? [{ kind: "car", n: o.parking === "two-cars" ? 2 : 1 }] : [];
    case "sitout": case "balcony": return area >= 4 ? [{ kind: "outdoor-chair", n: 2 }, { kind: "outdoor-table", w: 700, d: 700 }, { kind: "plant" }] : [{ kind: "plant" }];
    case "garden": return area >= 8 ? [{ kind: "plant", n: 2 }, { kind: "outdoor-chair", n: 2 }] : [];
    default: {
      // a room the client named themselves: give it something sensible to sit on
      if (isOutdoor(room)) return [{ kind: "plant" }];
      return area >= 9 ? [{ kind: "lounge-chair" }, { kind: "side-table" }, { kind: "rug" }] : [];
    }
  }
}

/** Put one piece in the room at the first spot that keeps doors and walkways clear. */
function put(plan: Plan, room: Room, want: Want): Furniture | null {
  const c = FURNITURE_CATALOG[want.kind];
  if (!c) return null;
  const w = Math.round(want.w ?? c.w), d = Math.round(want.d ?? c.h);
  const f: Furniture = { id: uid("f"), kind: want.kind, roomId: room.id, x: 0, y: 0, w, h: d, rot: 0, params: { ...defaultParams(want.kind, w, d), ...want.params } };
  const order: Anchor[] = c.placement === "centre" ? ["centre", "n", "s", "w", "e"]
    : c.placement === "corner" ? ["nw", "ne", "sw", "se", "n", "s"]
    : ["n", "w", "e", "s", "nw", "ne", "sw", "se", "centre"];
  const v = validAnchors(plan, f, room, order)[0];
  if (v) return { ...f, x: v.x, y: v.y, w: v.w, h: v.h, rot: v.rot };
  for (let y = room.y; y + d <= room.y + room.h; y += 100)
    for (let x = room.x; x + w <= room.x + room.w; x += 100)
      if (fitsAt(plan, { kind: want.kind, x, y, w, h: d }, room)) return { ...f, x, y };
  return null;
}

/**
 * A curtain across every window of the room, hung a little wider than the opening — but not where a
 * door would sweep through it. A window beside a door gets no curtain, which is what you would do in
 * the house rather than hang one and catch it every time the door opens.
 */
function curtains(plan: Plan, room: Room): Furniture[] {
  const out: Furniture[] = [];
  const swings = plan.openings.map((o) => doorSwingRect(plan, o)).filter((r): r is NonNullable<typeof r> => !!r);
  const swept = (x: number, y: number, w: number, h: number) =>
    swings.some((s) => x < s.x + s.w && x + w > s.x && y < s.y + s.h && y + h > s.y);
  for (const o of plan.openings.filter((x) => x.roomId === room.id && x.kind === "window")) {
    const horiz = o.side === "n" || o.side === "s";
    const span = Math.min(o.width + 400, (horiz ? room.w : room.h) - 100);
    if (span < 500) continue;
    const start = (horiz ? room.x : room.y) + o.offset + o.width / 2 - span / 2;
    const at = clamp(Math.round(start), horiz ? room.x : room.y, (horiz ? room.x + room.w : room.y + room.h) - span);
    const t = 120;
    const x = horiz ? at : o.side === "w" ? room.x : room.x + room.w - t;
    const y = horiz ? (o.side === "n" ? room.y : room.y + room.h - t) : at;
    const cw = horiz ? span : t, ch = horiz ? t : span;
    if (swept(x, y, cw, ch)) continue;
    out.push({ id: uid("f"), kind: "curtain", roomId: room.id, x, y, w: cw, h: ch, rot: 0, params: defaultParams("curtain", cw, ch) });
  }
  return out;
}

/**
 * Top one room up to what it needs, keeping whatever is already there. Returns the pieces added.
 */
export function furnishRoom(plan: Plan, room: Room, o: FurnishOpts = {}): Furniture[] {
  const added: Furniture[] = [];
  const count = (k: FurnitureKind) => plan.furniture.filter((f) => f.roomId === room.id && f.kind === k).length;
  for (const want of needsFor(room, o)) {
    if (want.kind === "curtain") continue; // windows drive those, below
    const target = want.n ?? 1;
    for (let i = count(want.kind); i < target; i++) {
      const f = put(plan, room, want);
      if (!f) break;
      plan.furniture.push(f); added.push(f);
    }
  }
  if (needsFor(room, o).some((w) => w.kind === "curtain") && !count("curtain")) {
    const cs = curtains(plan, room);
    plan.furniture.push(...cs); added.push(...cs);
  }
  return added;
}

/** Top up every room of a floor. The plan is changed in place; the number of pieces added is returned. */
export function furnishPlan(plan: Plan, o: FurnishOpts = {}): number {
  let n = 0;
  for (const room of plan.rooms) n += furnishRoom(plan, room, o).length;
  return n;
}


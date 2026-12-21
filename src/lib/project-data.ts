// The project as structured data, for the design engine and for the architect's tools: the same facts as
// the requirements sheet, with ids, and with the status of each answer (confirmed by the client, a default
// the client left, missing, or left to the architect). Nothing is filled in for the client.
import { BED_TYPES, levelName, type SpaceKey } from "./generator";
import { MANDIR_ABOVE, bedSlots, planOf, readiness, reviewIssues, sleepers } from "./discovery";
import { SPACE_CONN_NAME, lowerLevel, parkingLevel, staffBelow, type Generated, type Requirements } from "./requirements";
import { sheetPayload } from "./requirements-file";

export type Status = "confirmed" | "default" | "missing" | "delegated";
const MM_PER_FT = 304.8;
const ft = (mm: number | null) => (mm == null ? null : Math.round((mm / MM_PER_FT) * 10) / 10);

/** How sure we are of one answer: the client set it, left the default, never gave it, or left it to the architect. */
function status(r: Requirements, key: string, value: unknown): Status {
  if (value == null || (Array.isArray(value) && !value.length && !r.touched.includes(key))) return "missing";
  if (typeof value === "string" && /architect/i.test(value)) return "delegated";
  return r.touched.includes(key) ? "confirmed" : "default";
}
const field = (r: Requirements, key: string, value: unknown) => ({ value: value ?? null, status: status(r, key, value) });

export function projectData(r: Requirements, gen?: Generated | null) {
  const plan = r.floors > 1 && r.floorUse === "flats" ? [] : planOf(r);
  const base = lowerLevel(r)==="basement" ? -1 : 0;
  const floors = [
    ...(base < 0 ? [{ id: "L-1", level: -1, name: levelName(-1), spaces: [...(parkingLevel(r)==="basement"?["parking"]:[]),...(staffBelow(r)?["staff"]:[])] as SpaceKey[], staffToilet:staffBelow(r), bedrooms: [] as { id: string; type: string; attached: boolean; dressing: boolean; balcony: boolean; studyTable: boolean }[] }] : []),
    ...plan.map((f, li) => ({
      id: `L${li}`, level: li, name: levelName(li),
      spaces: f.spaces,
      bedrooms: (f.rooms ?? []).map((b, i) => ({ id: `L${li}-B${i}`, type: BED_TYPES[b.type].label, attached: b.attached, dressing: b.dressing, balcony: !!b.balcony, studyTable: !!b.study })),
      ...(f.own?.length ? { ownSpaces: f.own } : {}),
    })),
  ];
  const slots = bedSlots(r);
  const occupants = r.members.map((m) => {
    const at = r.sleeps[m.id];
    const slot = at && !at.startsWith("share:") ? slots.find((s) => s.key === at) : undefined;
    return {
      id: m.id, kind: m.kind, label: m.label, people: m.people,
      room: slot ? `L${slot.li}-B${slot.i}` : null,
      sharesWith: at?.startsWith("share:") ? at.slice(6) : null,
      status: (m.kind === "help" ? (r.staffToilet === "undecided" ? "missing" : "confirmed") : at ? "confirmed" : "missing") as Status,
    };
  });
  const issues = reviewIssues(r, gen).filter(i=>!i.id.startsWith("re-"));
  const ready = readiness(issues);
  const parking = gen?.report.parking;
  return {
    schema: "nightingale.project/v1",
    exportedAt: new Date().toISOString(),
    name: r.name || null,
    creating: r.creating,
    site: {
      city: field(r, "city", r.city || null),
      plotFt: { width: ft(r.plotW), depth: ft(r.plotD) },
      facing: field(r, "facing", r.facing),
      roadWidthFt: field(r, "roadFt", r.roadFt),
      corner: field(r, "corner", r.corner),
      neighbours: { left: r.left, right: r.right, rear: r.rear, floors: r.nFloors, overlooks: r.overlooks },
      openLandFuture: field(r, "openFuture", r.openFuture === "unknown" ? null : r.openFuture),
      setbacksFt: { front: ft(r.setbackMm.front), side: ft(r.setbackMm.side), rear: ft(r.setbackMm.rear), verified: r.setbackMm.verified },
      /** The footprint stays provisional until the setbacks are known and checked against local rules. */
      footprintProvisional: r.setbackMm.front == null || !r.setbackMm.verified,
    },
    building: {
      floors: field(r, "floors", r.floors),
      floorUse: r.floorUse,
      lift: field(r, "lift", r.lift),
      parking: { cars: r.parking, at: r.parkingAt, ev: r.ev, carsThatFit: parking?.cars ?? null, note: parking?.note ?? null },
      levels: floors,
    },
    household: {
      members: occupants,
      guests: r.guests, pets: r.pets, needs: r.needs,
      access: r.access.set ? r.access : null,
      staffToilet: field(r, "staffToilet", r.staffToilet === "undecided" ? null : r.staffToilet),
      sleepers: sleepers(r).length,
    },
    rooms: {
      bedrooms: r.bedrooms, bathrooms: r.bathrooms,
      bedSize: field(r, "bedSize", r.bedSize),
      diningSeats: field(r, "diningSeats", r.dining ? r.diningSeats : undefined),
      drawingSeats: field(r, "drawingSeats", r.drawingSeats),
      loungeSeats: field(r, "loungeSeats", r.loungeSeats),
      kitchen: field(r, "kitchen", r.kitchen),
      kitchenExtras: r.kitchenExtras,
      hallUse: field(r, "hallUse", r.hallUse),
      gymUse: field(r, "gymUse", r.gymUse),
      spaceFloor: Object.fromEntries(plan.flatMap((f, li) => f.spaces.map((k) => [SPACE_CONN_NAME[k] ?? k, `L${li}`]))),
    },
    relationships: r.connections.map((c) => ({ a: c.a, b: c.b, how: c.how, met: gen?.report.connections?.find((x) => x.a === c.a && x.b === c.b)?.ok ?? null })),
    vertical: r.mandir ? [{
      space: "Mandir",
      rule: r.mandirAbove === "undecided" ? null : MANDIR_ABOVE[r.mandirAbove].label,
      status: (r.mandirAbove === "undecided" ? "missing" : "confirmed") as Status,
    }] : [],
    style: { style: r.style, facade: field(r, "facade", r.facade), facadeLikes: r.facadeLikes, flooring: field(r, "flooring", r.flooring), vastu: r.vastu },
    priorities: r.priorities, preferences: r.prefs,
    budget: { rangeLakhs: r.budget, targetLakhs: field(r, "budgetTarget", r.budgetTarget), include: r.include, timeline: r.timeline },
    review: {
      ready: ready.ready, open: ready.open, later: ready.later, blocking: ready.blocking,
      conflicts: issues.filter((i) => i.kind === "conflict" && (!i.answer || i.answer === "later")).map((i) => ({ id: i.id, title: i.title, question: i.question, blocks: i.blocks, answer: i.answer ?? null })),
      missing: issues.filter((i) => i.kind === "missing" && (!i.answer || i.answer === "later")).map((i) => ({ id: i.id, title: i.title, question: i.question, blocks: i.blocks, answer: i.answer ?? null })),
      verify: issues.filter((i) => i.kind === "verify").map((i) => ({ id: i.id, title: i.title, question: i.question })),
      /** What the client answered in the final check, by check id. */
      log: r.resolved,
    },
    notes: r.notes || null,
    /** The answers as given, so this file can be uploaded to start a new design from them. */
    source: sheetPayload(r),
  };
}

export function projectFileName(r: Requirements) {
  const base = (r.name.trim() || "home").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "home";
  return `${base}-project.json`;
}

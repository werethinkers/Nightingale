// What the client told us, in a compact form Gemini reads at every stage, and the design goals each stage works to.
// The engine still checks every answer; these only make Gemini's choices fit this family and look considered.
import { styleById } from "../styles";
import type { Requirements } from "../requirements";

export type ClientBrief = Record<string, unknown>;

const has = (v: unknown) => v !== null && v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length)
  && !(typeof v === "object" && !Array.isArray(v) && !Object.values(v as object).some(has));
/** Drop empty answers so Gemini sees only what the client actually asked for. */
const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => has(v)));
const on = <T extends Record<string, boolean>>(o: T) => (Object.keys(o) as (keyof T & string)[]).filter((k) => o[k]);

/** The client's requirements for Gemini: family, how they live, look and feel, Vastu, priorities, budget and their own notes. */
export function clientBrief(r: Requirements): ClientBrief {
  const style = styleById(r.style);
  return compact({
    project: r.name.trim() || null,
    family: r.members.map((m) => `${m.label || m.kind}${m.people > 1 ? ` (${m.people})` : ""}${m.groundFloor ? ", wants the ground floor" : ""}`),
    guests: r.guests, pets: r.pets,
    needs: on(r.needs),
    access: r.access.set ? on({ step_free: r.access.stepFree, grab_bars: r.access.grabBars, wide_doors: r.access.wideDoors, shower_seat: r.access.seatShower, night_lights: r.access.nightLights }) : [],
    living: r.livingType, kitchen: r.kitchen, kitchen_extras: r.kitchenExtras, bedroom_extras: r.bedroomExtras, bed_size: r.bedSize,
    seats: compact({ dining: r.diningSeats, drawing: r.drawingSeats, lounge: r.loungeSeats }),
    hall_use: r.hallUse, gym_use: r.gymUse, own_spaces: r.customSpaces,
    mandir: r.mandir ? compact({ kind: r.mandirKind, low_floor: r.mandirPrefs.lowFloor, nothing_above: r.mandirPrefs.nothingAbove, near_garden: r.mandirPrefs.nearGarden, above: r.mandirAbove }) : null,
    interior_style: style ? `${style.name}: ${style.blurb}` : r.style,
    exterior_style: r.facade, exterior_likes: r.facadeLikes, flooring: r.flooring,
    vastu: r.vastu, vastu_notes: r.vastuNotes.trim(),
    wants: r.prefs, priorities: r.priorities,
    budget_lakhs: r.budgetTarget ?? r.budget, includes: r.include,
    neighbours: compact({ left: r.left, right: r.right, rear: r.rear, floors: r.nFloors, overlook_from: r.overlooks, road_ft: r.roadFt, corner: r.corner }),
    decided: r.decisions.map((d) => `${d.title}: ${d.answer}`),
    client_notes: r.notes.trim(),
  });
}

/** How each stage should design, sent with its input. */
export const DESIGN_GOALS = {
  planning: [
    "Design this family's home, not a generic one: every size and link follows the client brief, its priorities and notes.",
    "A clear arrival: road, entrance, a foyer or sit-out, then living; guests reach the drawing room without passing private rooms.",
    "Public rooms near the entrance, private rooms deeper or upstairs; elders and anyone with access needs close to the ground and the lift.",
    "Daylight and cross-ventilation in every habitable room; living and bedrooms on the best light and view, service rooms on the blind sides.",
    "Kitchen, dining and utility work as one; wet areas stack floor over floor; the mandir is calm and never under a toilet.",
    "Generous, well-proportioned rooms (long side no more than 1.6 times the short); no dark corridors or awkward leftover corners.",
    "Follow the client's Vastu level; where it conflicts with light or fit, say so in a conflict rather than break it silently.",
    "The client's floor choices and rules are final (which floor holds what, and what may sit over the mandir): solve every clash by arranging rooms within those floors, never by asking the client or moving a space to another floor.",
    "When mandir_clear_above is true, no bedroom or toilet sits over the mandir on the floor above: put a lounge, study, store, passage or open terrace there.",
  ],
  interior: [
    "Design rooms this family would love to live in, in the chosen interior style, consistent across the whole house.",
    "A calm palette: about 60% base, 30% secondary, 10% accent; one feature wall or focal point per main room, not more.",
    "Furniture in scale with the room, arranged around its focal point and the view, with 900 mm walkways and door swings clear.",
    "Layered light: ambient, task where people work or cook, accent on the feature; warm white in living and bedrooms.",
    "Storage built in where Indian homes need it: bedrooms, kitchen, the entrance for shoes, the mandir for its things.",
    "Materials that suit the budget, the city's climate and low upkeep; seats as many as the client asked for.",
    "Respect the family's needs: elders, children, pets, wheelchair or work from home change the layout and finishes.",
  ],
  elevation: [
    "A beautiful, balanced street front in the chosen exterior style that matches the interiors.",
    "Two or three materials at most, with depth from sunshades, louvers, jaali or a frame where the style calls for them.",
    "Windows line up floor to floor; the entrance is clearly marked and welcoming.",
    "Shade the hot sides for the city's climate; keep the colours light enough to stay cool and easy to maintain.",
  ],
};

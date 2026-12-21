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
    bedrooms_by_floor:r.floorPlan?.map((f,level)=>({level,rooms:f.rooms?.map((bed,index)=>({
      ...bed,occupants:r.members.filter(m=>r.sleeps[m.id]===level+":"+index).map(m=>[m.kind,m.people])
    })),spaces:f.spaces,bathrooms:f.baths})),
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
  layout: [
    "Use confirmed counts, floor assignments, exclusions, site dimensions and accessibility needs first. Defaults are flexible. If constraints conflict, flag the conflict in the concept and explain the compromise.",
    "Size rooms around beds, wardrobes, dining seats, cooking, storage and clear door swings. Prefer compact circulation. Never require passage through another bedroom. Keep a short accessible route from entry to an elder bedroom and toilet when requested.",
    "Test guest arrival and toilet access, groceries to kitchen, dining service, night-time bathroom trips and laundry access. Use the family's routines to choose between open and private zones.",
    "Give habitable rooms an exterior window or usable court. Account for road noise, neighbouring walls, shade, privacy and Vastu preference. Align stairs and lifts across floors and group wet services where possible.",
    "Cover the grid exactly. Fit any court or double height within area and budget constraints. Give a void no furniture. Identify one distinctive spatial feature tied to this brief and its trade-off.",
  ],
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
    "Furnish every room completely, as a family would actually live in it. A room with a bed and nothing else, or a kitchen with only a counter, is a failure. Walk the room in your head: where do you put your clothes, your keys, your phone at night, the washing, the shoes, the spare mattress.",
    "What each room needs at a minimum. Bedroom: bed of the size the client asked for, two bedside tables (one for a single), a wardrobe, a dressing table or chest, curtains, a rug. Kitchen: counter runs, hob, sink, fridge, a tall unit, chimney, plus every appliance the client listed. Dining: a table that seats the number given, that many chairs, a crockery unit. Living and drawing: seating for the number given, a coffee table, side tables, a TV and TV unit where the family watches, a rug, curtains, plants. Bath: WC, basin or a basin counter, shower or bath, a mirror, a towel rail. Dressing room: wardrobe runs down the long walls, a dresser and a full-height mirror. Mandir: the mandir unit and a place to sit. Study: desk, chair, bookshelf. Gym: the equipment the client named and a mirror wall. Utility: washing machine, sink, storage. Entrance: shoe rack, a bench or console. Store: shelving.",
    "Scale the pieces to the room and to the family. Eight people eating together need a table for eight, not a four-seater in a 20 m² dining.",
    "Arrange around a focal point and the view, with 900 mm to walk past anything, door swings clear, and nothing tall across a window.",
    "A calm palette: about 60% base, 30% secondary, 10% accent; one feature wall or focal point per main room, not more. The same palette reads through the whole house.",
    "Layered light: ambient for the room, task over the counter, the desk and the mirror, accent on the feature wall; warm white in living and bedrooms, neutral in kitchen and study.",
    "Materials that suit the budget, the city's climate and low upkeep. Anti-skid in wet areas. Nothing that needs polishing twice a year in a house with small children.",
    "Respect the family's needs: elders, children, pets, a wheelchair or working from home change what goes in the room and what it is made of.",
  ],
  elevation: [
    "Design the front, do not just colour it. Return elements[]: the moves you would name if you were describing this elevation to the client. A front made only of paint colours looks like every other house, because it is the same house.",
    "Break the mass. Two or three interlocking volumes, one pushed forward 0.4 to 0.8 m and one held back, read as a designed building; a single flat plane reads as a wall with holes in it. Give the volumes different materials, not different shades of the same one.",
    "Deep horizontal bands at the floor lines, 0.2 to 0.6 m proud, are what make a contemporary Indian house look layered. They also shade the glass below them, so they earn their place twice.",
    "Screen the sun the city and the orientation actually give you, on the floors that get it, and frame the screen so it reads as built rather than as loose sticks. Do not screen a front that takes no direct sun.",
    "Recessed balconies on the upper floors, 1.2 to 1.8 m deep with a glass or slim metal rail, give the front depth and shadow and give the family somewhere to stand. A 600 mm ledge gives neither.",
    "Two or three materials at most across the whole front, and let one of them run full height so the building has a spine: stone, wood, exposed concrete, or a screen.",
    "Finish the top. A pergola, a planted parapet or a set-back top floor stops the building ending in a blunt line against the sky.",
    "Planters on a slab edge and two or three warm uplights at the entrance do more for how the house reads at dusk than any amount of cladding.",
    "Windows line up floor to floor; the entrance is clearly marked and welcoming.",
    "Keep the colours light enough to stay cool and easy to maintain, and say in language, in one sentence, what the front is doing.",
  ],
};

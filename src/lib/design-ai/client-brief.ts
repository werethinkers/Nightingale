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
  layout: [
    "Lay out this house for this family. Read the client block first: who sleeps where, how many eat together, who climbs stairs, how they cook and pray. Every decision below is made for them, not for a generic family.",
    "Arrival: from the road, into parking or a porch, through an entrance with somewhere to drop shoes and keys, into the living. A guest should reach the drawing room and a toilet without walking past a bedroom door or through the kitchen.",
    "Zone the floor: public rooms (living, drawing, dining) towards the road, private rooms (bedrooms) deep or upstairs, service rooms (kitchen, utility, wash, store) grouped on one side with their own back access where the plot allows.",
    "Walk the plan before you send it. Make these trips in your head and fix the layout where one goes somewhere it should not: a guest from the front door to the drawing room, and from there to a toilet, without passing a bedroom door; the shopping from the car to the kitchen without crossing the drawing room; food from the kitchen to the table in one step; someone from a bedroom to a toilet at night without crossing another bedroom or the living room; the family to the mandir without walking past a bathroom; washing from the utility out to a line without crossing the living room; and where there is live-in help, a way from the entrance to the service rooms that does not go through the family's rooms. A plan that satisfies every room in the brief and fails these is a bad house.",
    "Every bedroom, living, dining, kitchen and study must sit on an outside wall and get a real window. If a room would be landlocked, change the plan, do not accept it.",
    "Stack the wet rooms: toilets over toilets, kitchen over utility, so one shaft serves them all. Keep the stair and lift in the same cells on every floor.",
    "Proportion: a habitable room's long side no more than about 1.6 times its short side. A bedroom you can fit a bed, two side tables and a wardrobe into without blocking the door. A toilet 1.5 m wide before it is 3 m long.",
    "Every room's size is yours to decide. The brief says what the family wants on each floor, never how big it should be — that judgement is the main thing you are here for. Size each room by what goes in it and who uses it: the dining seats the number the client gave, the drawing room seats its number, a dressing room is 1.2 to 1.5 m wide and does not need to match the toilet beside it.",
    "You are not told the legal minimum room sizes, because the engine enforces them after you and will grow anything that falls short. Design to what the room is for, which is always more generous than the minimum, and let the floor look after itself.",
    "Circulation is not a corridor. Give the floor one open bay, 2.4 m wide or more, that the rooms open off and the family actually sits in, with daylight at one end; all the circulation on a floor together stays under about a tenth of it. A long thin strip you only walk through is the single commonest way to make a big house feel small.",
    "Spend the floor unevenly. Every floor is built around one room that takes about a fifth of the plate and is close to square: the drawing room, the family lounge, the theatre. Pay for it by squeezing everything else — bedrooms at 3.0 to 3.3 m clear depth, a dressing and its toilet as one 3.0 x 1.5 m module, the mandir, store and utility ganged into a strip 1.2 m deep against a wall. A floor divided fairly between its rooms is a floor on which every room is mediocre. Read main_room_min_sqm and max_rooms_per_floor and stay inside them.",
    "Leave space out. An open-to-sky court, or a void over the living that makes it double height, costs nothing to build, lights and airs every room around it, and does more for how big the house feels than any extra square foot. Use the void kind where the spaciousness block asks for one, in the same cells on every floor.",
    "Nothing is left over. If cells remain after the brief's rooms, give them to the rooms that will use them, widen the balcony, or open them to the sky as a court. Never return a room called open space, spare, extra, store or similar to absorb a leftover: a 30 sqm store nobody asked for is the plan admitting it ran out of ideas.",
    "Indian house sense: a utility or wash with a dry balcony off the kitchen, a store the family can walk into, a puja that is not beside or above a toilet, a dustbin and shoe point at the entrance, grills and sills where children sleep.",
    "Elders and anyone with access needs go on the entrance floor, close to a toilet, away from the stair's traffic. Children's rooms within sight of the family lounge.",
    "Privacy from the neighbours: where a side is built up or overlooks the plot, put service rooms, stairs and high windows there, and open the bedrooms and living to the free sides.",
    "Honour the client's Vastu level when one is given. Where Vastu and daylight genuinely conflict, follow Vastu for the mandir, kitchen and master bedroom, and say so in a conflict rather than quietly breaking either.",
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

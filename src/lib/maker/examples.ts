// Pieces no template could make, written in the same words the AI uses. They are starting ideas in the app, and the
// first one is shown to the AI as the pattern to follow.
import type { Finish, Joint, Piece } from "./spec";
const P = (id: string, name: string, shape: Piece["shape"], material: Piece["material"], finish: string, o: Partial<Piece>): Piece => ({ id, name, shape, material, finish, w: 0, h: 0, d: 0, r: 0, wall: 0, points: [], holes: [], smooth: false, at: [[0, 0, 0, 0]], mirror: "none", around: 1, lean: 0, roll: 0, hidden: false, ...o });
const F = (id: string, name: string, look: Finish["look"], colour: string, colour2 = colour, shine: Finish["shine"] = "satin"): Finish => ({ id, name, look, colour, colour2, shine });
const J = (a: string, b: string, how: Joint["how"], note = ""): Joint => ({ a, b, how, note });

export const PEDESTAL = { kind: "side-table", name: "Turned pedestal side table", seen: "A round side table with a red and white striped stone top on a glossy red turned pedestal.",
  finishes: [F("stone", "Striped stone", "stripes", "#B3202A", "#F1E9DC", "gloss"), F("red", "Red lacquer", "plain", "#B0161C", "#B0161C", "mirror"), F("steel", "Black steel", "plain", "#2B2A29")],
  parts: [
    P("top", "Table top", "cylinder", "stone", "stone", { w: 500, h: 35, at: [[0, 565, 0, 0]] }), P("plate", "Top fixing plate", "cylinder", "steel", "steel", { w: 160, h: 8, at: [[0, 557, 0, 0]], hidden: true }),
    P("column", "Turned column", "turned", "hardwood", "red", { at: [[0, 300, 0, 0]], smooth: true, points: [[62, 0], [44, 10], [34, 22], [32, 34], [58, 44], [66, 52], [58, 60], [36, 70], [34, 80], [62, 96], [78, 126], [80, 150], [70, 178], [46, 200], [34, 212], [50, 222], [52, 230], [44, 238], [58, 247], [85, 257]] }),
    P("base", "Bell base", "turned", "hardwood", "red", { at: [[0, 12, 0, 0]], wall: 28, smooth: true, points: [[145, 0], [150, 14], [150, 90], [146, 140], [134, 190], [110, 232], [82, 262], [64, 288]] }),
    P("feet", "Adjustable foot", "cylinder", "hardware", "steel", { w: 32, h: 12, at: [[125, 0, 0, 0]], around: 3 }),
  ], joints: [J("top", "plate", "glue", "Epoxy, plate let in flush"), J("plate", "column", "bolt", "M10 down the centre"), J("column", "base", "dowel", "Centre spigot Ø40"), J("feet", "base", "bolt", "M8 insert")], notes: ["Turn the column and base from glued-up blocks and seal the end grain before lacquer.", "Choose the stripe layout from the actual slab."] };

export const DRUM = { kind: "side-table", name: "Leather drum side table", seen: "A tall drum wrapped in burgundy crocodile leather with a thin brushed brass disc on top.",
  finishes: [F("brass", "Brushed brass", "brushed", "#B4975A"), F("croc", "Crocodile leather", "crocodile", "#4E1A22", "#2C0D12", "gloss"), F("board", "Board", "plain", "#C8A982"), F("black", "Matt black", "plain", "#232221", "#232221", "matt")],
  parts: [
    P("top", "Brass top", "cylinder", "brass", "brass", { w: 400, h: 6, at: [[0, 814, 0, 0]] }), P("bracket", "Top fixing bracket", "slab", "steel", "black", { w: 140, d: 60, h: 4, r: 8, at: [[0, 810, 0, 0]], hidden: true }),
    P("ring-top", "Top board", "cylinder", "plywood", "board", { w: 288, h: 18, at: [[0, 792, 0, 0]], hidden: true }), P("core", "Drum core", "cylinder", "mdf", "board", { w: 312, h: 798, wall: 12, at: [[0, 12, 0, 0]], hidden: true }),
    P("leather", "Leather skin", "cylinder", "cladding", "croc", { w: 320, h: 798, wall: 4, at: [[0, 12, 0, 0]] }), P("ring-base", "Base board", "cylinder", "plywood", "board", { w: 288, h: 18, at: [[0, 12, 0, 0]], hidden: true }),
    P("peg", "Brass peg", "tube", "brass", "brass", { r: 7, points: [[0, 0, 0], [0, 0, 16]], at: [[0, 780, 159, 0]] }), P("feet", "Levelling foot", "cylinder", "hardware", "black", { w: 34, h: 12, at: [[95, 0, 95, 0]], mirror: "xz" }),
  ], joints: [J("top", "bracket", "screw", "Countersunk M5 from below"), J("bracket", "ring-top", "screw"), J("ring-top", "core", "glue"), J("leather", "core", "glue", "Seam at the back, edges turned in 15 mm"), J("peg", "leather", "peg"), J("feet", "ring-base", "bolt")], notes: ["Match the leather pattern at the seam before gluing.", "Keep the brass film on until delivery."] };

// each leg is two brass strips that meet at a pinch and open again below, leaving a slot between them
const strip = (s: 1 | -1): number[][] => [[0, 0, 20 * s, 66, 4, 0], [190, 0, 20 * s, 66, 4, 0], [270, 0, 17 * s, 57, 4, 0], [322, 0, 9 * s, 30, 5, 0], [345, 0, 3.5 * s, 12, 6, 0], [368, 0, 9 * s, 32, 5, 0], [415, 0, 17 * s, 58, 4, 0], [500, 0, 20 * s, 66, 4, 0]];
export const BRASS = { kind: "side-table", name: "Sculptural brass side table", seen: "A round upholstered top with a brass rim on a cluster of pinched, slotted brass legs.",
  finishes: [F("ivory", "Ivory shagreen", "shagreen", "#DDD5C6", "#C9BFAC", "matt"), F("brass", "Antique brass", "brushed", "#9C7C4A"), F("board", "Board", "plain", "#C8A982"), F("black", "Black nylon", "plain", "#232221", "#232221", "matt")],
  parts: [
    P("top", "Upholstered top", "soft", "upholstery", "ivory", { w: 470, d: 470, h: 34, r: 12, at: [[0, 554, 0, 0]] }),
    P("rim", "Brass rim", "cylinder", "brass", "brass", { w: 474, h: 6, wall: 6, at: [[0, 548, 0, 0]] }), P("panel", "Top board", "cylinder", "plywood", "board", { w: 460, h: 18, at: [[0, 530, 0, 0]], hidden: true }),
    P("skirt", "Upholstered edge", "cylinder", "upholstery", "ivory", { w: 474, h: 32, wall: 6, at: [[0, 516, 0, 0]] }), P("support", "Top support ring", "cylinder", "brass", "brass", { w: 300, h: 6, wall: 70, at: [[0, 510, 0, 0]] }),
    P("leg-in", "Leg, inner strip", "leg", "brass", "brass", { points: strip(-1), at: [[0, 10, 112, 0]], around: 6 }), P("leg-out", "Leg, outer strip", "leg", "brass", "brass", { points: strip(1), at: [[0, 10, 112, 0]], around: 6 }),
    P("spacer", "Base spacer ring", "cylinder", "brass", "brass", { w: 180, h: 6, wall: 20, at: [[0, 20, 0, 0]] }), P("glide", "Levelling glide", "cylinder", "hardware", "black", { w: 24, h: 10, at: [[0, 0, 112, 0]], around: 6 }),
  ], joints: [J("top", "panel", "staple"), J("rim", "skirt", "glue"), J("support", "panel", "screw"), J("leg-out", "support", "weld"), J("leg-in", "spacer", "weld"), J("glide", "leg-out", "bolt", "M6 insert")], notes: ["Bend each strip in a jig so all six legs match.", "Brush the brass along its length, then lacquer."] };
// a padded block has corners, so a round padded top is written as a turned one
BRASS.parts[0] = P("top", "Upholstered top", "turned", "upholstery", "ivory", { at: [[0, 554, 0, 0]], points: [[232, 0], [235, 4], [235, 22], [230, 30], [218, 34]] });

export const CHAIR = { kind: "armchair", name: "Barrel lounge chair", seen: "A low lounge chair with a wrapped curved back, a loose seat cushion and splayed walnut legs.",
  finishes: [F("cloth", "Olive bouclé", "boucle", "#7C8455", "#7C8455", "matt"), F("wood", "Walnut", "wood", "#5A3A28"), F("frame", "Frame", "wood", "#C9A272")],
  parts: [
    P("back", "Wrapped back", "cut-top", "upholstery", "cloth", { h: 430, at: [[0, 290, 0, 0]], smooth: true, points: [[-365, 330], [-385, 100], [-330, -170], [-180, -335], [0, -375], [180, -335], [330, -170], [385, 100], [365, 330], [270, 330], [275, 100], [235, -110], [130, -225], [0, -255], [-130, -225], [-235, -110], [-275, 100], [-270, 330]] }),
    P("deck", "Seat base", "cut-top", "upholstery", "cloth", { h: 110, at: [[0, 180, 0, 0]], smooth: true, points: [[-360, 340], [-380, 100], [-330, -170], [-180, -330], [0, -370], [180, -330], [330, -170], [380, 100], [360, 340], [0, 350]] }),
    P("seat", "Seat cushion", "soft", "cushion", "cloth", { w: 460, h: 140, d: 500, r: 45, at: [[0, 290, 85, 0]] }), P("pillow", "Back cushion", "pillow", "cushion", "cloth", { w: 340, h: 270, d: 110, at: [[0, 430, -110, 0]], lean: 10 }),
    P("ring", "Seat frame", "cut-top", "plywood", "frame", { h: 18, at: [[0, 200, 0, 0]], hidden: true, points: [[-300, 280], [-300, -120], [-160, -280], [160, -280], [300, -120], [300, 280]], holes: [[[-220, 210], [-220, -90], [-120, -210], [120, -210], [220, -90], [220, 210]]] }),
    P("leg", "Splayed leg", "leg", "hardwood", "wood", { r: 1, points: [[0, 50, 45, 24, 24, 0], [180, 0, 0, 44, 44, 0]], at: [[240, 0, 210, 0]], mirror: "xz" }),
  ], joints: [J("leg", "deck", "plate", "Angled plate, 10°"), J("ring", "deck", "staple"), J("seat", "deck", "loose"), J("back", "deck", "bolt")], notes: ["Make the back from two 12 mm bending-ply skins over ribs.", "Seat foam 40 kg/m³ with a soft wrap."] };
export const EXAMPLES = [["pedestal", PEDESTAL], ["drum", DRUM], ["brass", BRASS], ["chair", CHAIR]] as const;

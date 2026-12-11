// The Kevalya Test brief: a G + 4 joint-family house, with test answers (not a real client's confirmations).
import { DEFAULT_REQUIREMENTS, type Requirements } from "../src/lib/requirements";
const bed = (type: "master" | "parents" | "kids" | "guest" | "bedroom", attached = true, dressing = false) => ({ type, attached, dressing });
export const KEVALYA: Requirements = {
  ...DEFAULT_REQUIREMENTS,
  name: "Kevalya Test", city: "Bengaluru", plotW: 12192, plotD: 18288, facing: "w",
  left: "house", right: "open", rear: "open",
  floors: 5, floorUse: "one-home", lift: true,
  members: [
    { id: "k-par", kind: "elders", label: "Parents", people: 2 },
    { id: "k-gp", kind: "grandparent", label: "Grandparent", people: 1 },
    { id: "k-c1", kind: "couple", label: "You and spouse", people: 2 },
    { id: "k-c2", kind: "couple", label: "Brother's family", people: 2 },
    { id: "k-kids", kind: "child", label: "Children", people: 2 },
    { id: "k-help", kind: "help", label: "Live-in help", people: 1 },
  ],
  guests: "often", needs: { elderly: true, childSafety: true, wheelchair: false, wfh: false },
  bedrooms: 5, bathrooms: 8, staffToilet: "own",
  mandir: true, mandirPrefs: { lowFloor: true, nothingAbove: true, nearGarden: true },
  prefs: ["Natural light and ventilation", "Terrace garden", "Solar-ready roof"],
  connections: [{ a: "Kitchen", b: "Dining", how: "direct" }, { a: "Garden", b: "Living room", how: "direct" }],
  budget: [115, 255],
  floorPlan: [
    { beds: 1, baths: 2, spaces: ["drawing", "kitchen", "dining", "parking", "garden", "sitout", "utility"], rooms: [bed("parents")] },
    { beds: 1, baths: 2, spaces: ["lounge"], rooms: [bed("master", true, true)] },
    { beds: 1, baths: 2, spaces: ["living", "puja"], rooms: [bed("kids")] },
    { beds: 1, baths: 1, spaces: ["gym"], rooms: [bed("bedroom")] },
    { beds: 1, baths: 1, spaces: ["hall"], rooms: [bed("guest")] },
  ],
  // the answers the test client gave; everything else in the fixture is a default
  touched: ["facing", "floors", "floorUse", "lift", "members", "bedrooms", "bathrooms", "mandir", "mandirPrefs", "prefs", "connections", "floorPlan", "staffToilet", "left", "right", "rear", "plotW", "plotD", "parking", "garden"],
};

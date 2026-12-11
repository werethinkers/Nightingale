import { DEFAULT_REQUIREMENTS, type Requirements } from "../src/lib/requirements";

/** Abhi's "test 02" brief: G+4 on a 40 × 60 ft west-facing plot in Delhi NCR, a joint family whose elders asked
 *  for a ground-floor bedroom, and floors set one by one with no bedroom on the ground floor. */
const bed = (type: "master" | "guest" | "kids", attached = true, dressing = true) => ({ type, attached, dressing });
export const T02: Requirements = {
  ...DEFAULT_REQUIREMENTS, name: "test 02", city: "Delhi NCR", plotW: 12192, plotD: 18288, facing: "w",
  left: "house", right: "open", rear: "open", floors: 5, floorUse: "one-home", lift: true,
  members: [
    { id: "a", kind: "couple", label: "You and spouse", people: 2 }, { id: "b", kind: "couple", label: "Brother 1's family", people: 2 },
    { id: "c", kind: "child", label: "Child", people: 2 }, { id: "d", kind: "elders", label: "Parents", people: 2, groundFloor: true },
    { id: "e", kind: "grandparent", label: "Grandparent", people: 1, groundFloor: true }, { id: "f", kind: "help", label: "Live-in help", people: 1 },
  ],
  guests: "often", needs: { elderly: true, childSafety: false, wheelchair: false, wfh: false },
  bedrooms: 5, bathrooms: 8, bedroomExtras: ["Walk-in wardrobe", "Dressing area", "Study table", "Bath with every bedroom", "Guest bedroom"],
  livingType: "family", drawingRoom: true, dining: true, mandir: true, garden: false, sitout: false, utility: true, store: true,
  kitchen: "open", mandirPrefs: { lowFloor: false, nothingAbove: false, nearGarden: true }, vastu: "strict",
  parking: "car",
  floorPlan: [
    { beds: 0, baths: 1, spaces: ["parking"], rooms: [] },
    { beds: 2, baths: 3, spaces: ["drawing"], rooms: [bed("master"), bed("guest")] },
    { beds: 0, baths: 1, spaces: ["living", "kitchen", "dining", "puja", "utility", "store"], rooms: [] },
    { beds: 3, baths: 3, spaces: [], rooms: [bed("master"), bed("master"), bed("kids")] },
    { beds: 0, baths: 0, spaces: ["gym", "store"], rooms: [] },
  ],
};

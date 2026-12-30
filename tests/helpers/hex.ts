import { tidy } from "../../src/lib/maker/spec";
/** The colour each finish ends up with after an AI's description is tidied. */
export const hexTest = (colours: string[]) => { const s = tidy({ name: "Box", kind: "table", finishes: colours.map((colour, i) => ({ id: `f${i}`, name: `F${i}`, look: "plain", colour, colour2: colour, shine: "matt" })), parts: colours.map((_, i) => ({ id: `p${i}`, name: `P${i}`, shape: "box", stuff: "solid wood", finish: `f${i}`, x: 0, y: 0, z: i * 30, w: 500, d: 500, h: 30, qty: 1 })), joints: [], notes: "" }); return s!.finishes.map((f) => f.colour); };

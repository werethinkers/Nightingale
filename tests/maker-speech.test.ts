import { describe, expect, it } from "vitest";
import { templateById } from "../src/lib/maker/templates";
import { defaults, type Params } from "../src/lib/maker/model";
import { hear } from "../src/lib/maker/speak";

const say = (id: string, text: string) => { const t = templateById(id)!, b = defaults(t), h = hear(t, b, text), diff: Params = {}; for (const k of Object.keys(b)) if (h.params[k] !== b[k]) diff[k] = h.params[k]; return { ...h, diff }; };
const CASES: [string, string, Params][] = [
  ["sofa", "make it 7 feet wide", { width: 2130 }], ["sofa", "make it two metres wide in olive green", { width: 2000, color: "olive" }], ["sofa", "make it six and a half feet wide", { width: 1980 }], ["sofa", "make it 200 mm wider", { width: 2300 }],
  ["sofa", "reduce the width by 10 cm", { width: 2000 }], ["sofa", "increase the depth to 950 mm", { depth: 950 }], ["sofa", "increase width by 500", { width: 2600 }], ["sofa", "make it 6 feet wide and 3 feet deep", { width: 1830, depth: 910 }],
  ["sofa", "thinner arms", { armWidth: 135 }], ["sofa", "softer seats", { cushion: 155 }], ["sofa", "make the legs taller", { legHeight: 130 }], ["sofa", "two seats", { seats: 2 }], ["sofa", "add one more seat", { seats: 4 }], ["sofa", "remove one seat", { seats: 2 }], ["sofa", "sage green fabric", { color: "sage" }], ["sofa", "4 seater", { seats: 4 }],
  ["sofa", "isko 6 feet chauda karo", { width: 1830 }], ["sofa", "2 inch aur chauda karo", { width: 2150 }], ["sofa", "सोफा 7 फुट चौड़ा करो", { width: 2130 }], ["sofa", "रंग हरा करो", { color: "olive" }], ["sofa", "lambai 8 feet", { width: 2440 }],
  ["bed", "king size", { mattress: "king" }], ["bed", "no storage", { storage: "none" }], ["bed", "headboard 1200 mm high", { height: 1200 }], ["wardrobe", "sliding doors", { opening: "sliding" }], ["wardrobe", "add a shelf", { shelves: 5 }],
  ["tv", "no panel", { panel: "none" }], ["mandir", "stepped top", { crown: "steps" }], ["dining", "marble top", { topMaterial: "stone" }], ["side", "drum base", { base: "drum" }], ["bedside", "make it 2 feet high with 3 drawers", { height: 610, drawers: 3 }],
];
describe("spoken changes", () => {
  it.each(CASES)("%s: %s", (id, text, want) => { const h = say(id, text); expect(h.diff).toEqual(want); expect(h.problems).toEqual([]); });
  it.each([["sofa", "width 20 feet"], ["sofa", "purple fabric"], ["bed", "make it wider"]])("%s: “%s” is refused with a reason and changes nothing", (id, text) => { const h = say(id, text); expect(h.diff).toEqual({}); expect(h.problems.length).toBeGreaterThan(0); });
  it("actions and piece counts", () => { expect(say("sofa", "undo").action).toBe("undo"); expect(say("sofa", "looks good next").action).toBe("next"); expect(say("sofa", "make 10 pieces").pieces).toBe(10); });
  it("half-heard phrases never change something else", () => {
    const words = "make it two metres wide in olive green".split(" ");
    for (let i = 1; i <= words.length; i++) expect(["", "width", "color,width", "width,color"]).toContain(Object.keys(say("sofa", words.slice(0, i).join(" ")).diff).join());
  });
});

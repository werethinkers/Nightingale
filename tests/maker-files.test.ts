import { describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/lib/maker/templates";
import { make } from "../src/lib/maker/model";
import { boq } from "../src/lib/maker/boq";
import { check } from "../src/lib/maker/checks";
import { sheets } from "../src/lib/maker/sheets";
import { dxf, readBack } from "../src/lib/maker/cad";
import { mainColour } from "../src/lib/maker/photo";
import { PALETTE } from "../src/lib/maker/model";

const order = (rates = {}) => ({ city: "Mumbai", margin: 20, rates });
describe("CAD file and bill", () => {
  for (const t of TEMPLATES) {
    const d = make(t);
    it(`${t.name}: every CAD dimension matches its lines, and the overall sizes are there`, () => {
      const r = readBack(dxf(sheets(d, { date: "1 Jan 2027", checks: check(d) })));
      expect(r.count).toBeGreaterThan(10); expect(r.wrong).toBe(0);
      for (const v of [d.W, d.D, d.H]) expect(r.values.some((q) => Math.abs(q - v) < 0.05), `${v}`).toBe(true);
    });
    it(`${t.name}: the bill adds up, for one and for many`, () => {
      const one = boq(d, 1, order()), ten = boq(d, 10, order());
      for (const b of [one, ten]) {
        expect(b.rows.every((r) => Number.isFinite(r.amount) && r.amount > 0 && r.buy > 0), b.rows.filter((r) => !(r.amount > 0)).map((r) => r.item).join()).toBe(true);
        expect(b.cost).toBe(b.rows.reduce((s, r) => s + r.amount, 0)); expect(b.total).toBe(b.cost + b.contingencyAmount + b.marginAmount + b.gst);
      }
      expect(ten.total / 10).toBeLessThanOrEqual(one.total); expect(boq(d, 200, order()).total / 200).toBeLessThanOrEqual((ten.total / 10) * 1.001); expect(ten.total).toBeGreaterThan(one.total * 3);
      for (const l of ten.layouts) { // every part cut, none overlapping or off the board
        for (const s of l.sheets) s.forEach((a, i) => { expect(a.x + a.w).toBeLessThanOrEqual(2440); expect(a.y + a.h).toBeLessThanOrEqual(1220); for (const b of s.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true); });
      }
    });
  }
  it("read-back catches a wrong dimension", () => { const d = make(TEMPLATES[0]), f = dxf(sheets(d, { date: "", checks: [] })); expect(readBack(f.replace(/(\n *42\n)2100(\.0*)?\n/, "$12111\n")).wrong).toBe(1); });
  it("a changed rate changes the total", () => { const d = make(TEMPLATES[0]), a = boq(d, 1, order()), r = a.rows[0]; expect(boq(d, 1, order({ [r.id]: r.rate * 2 })).total).toBeGreaterThan(a.total); });
  it("photo colour: finds the product, not the wall", () => {
    const px = new Uint8ClampedArray(56 * 56 * 4), hex = PALETTE.find((p) => p.v === "olive")!.hex!, c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) px.set([...(x > 14 && x < 42 && y > 20 && y < 44 ? c : [236, 232, 224]), 255], (y * 56 + x) * 4);
    expect(mainColour(px, 56).color).toBe("olive");
  });
});

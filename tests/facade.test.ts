import { describe, expect, it } from "vitest";
import { FACADE_STYLES, conceptFor, sunProblem, tidyConcept, type FacadeConcept } from "../src/lib/facade";

describe("a facade is a set of moves, not a style switch", () => {
  for (const style of FACADE_STYLES) {
    it(`${style} is expressed in the vocabulary and says what it is doing`, () => {
      const c = conceptFor(style, 4);
      expect(c.elements.length).toBeGreaterThan(2);
      expect(c.language.length).toBeGreaterThan(20);
      for (const e of c.elements) {
        expect(e.from).toBeGreaterThanOrEqual(0);
        expect(e.to).toBeGreaterThanOrEqual(e.from);
      }
    });
  }

  it("the four styles are genuinely different compositions, not the same one recoloured", () => {
    const sets = FACADE_STYLES.map((s) => conceptFor(s, 4).elements.map((e) => e.t).sort().join(","));
    expect(new Set(sets).size).toBe(FACADE_STYLES.length);
  });

  it("collapses onto a single-storey house without asking for floors that do not exist", () => {
    for (const style of FACADE_STYLES)
      for (const e of conceptFor(style, 1).elements) {
        expect(e.from).toBe(0);
        expect(e.to).toBe(0);
      }
  });
});

describe("tidyConcept keeps what the renderer can draw", () => {
  const rough = (els: unknown[]): FacadeConcept => ({ language: "x".repeat(400), elements: els as FacadeConcept["elements"] });

  it("puts a backwards span the right way round", () => {
    const [e] = tidyConcept(rough([{ t: "clad", x0: 0.8, x1: 0.2, from: 0, to: 1 }]), 3).elements;
    expect([(e as { x0: number }).x0, (e as { x1: number }).x1]).toEqual([0.2, 0.8]);
  });

  it("drops a span too thin to see", () => {
    expect(tidyConcept(rough([{ t: "clad", x0: 0.5, x1: 0.505, from: 0, to: 0 }]), 3).elements).toHaveLength(0);
  });

  it("pulls a span back onto the facade", () => {
    const [e] = tidyConcept(rough([{ t: "glass", x0: -3, x1: 9, from: 0, to: 0 }]), 2).elements;
    expect([(e as { x0: number }).x0, (e as { x1: number }).x1]).toEqual([0, 1]);
  });

  it("clamps a floor the building does not have, and never inverts the range", () => {
    const [e] = tidyConcept(rough([{ t: "band", from: 7, to: 9, project: 0.3 }]), 3).elements;
    expect(e.from).toBe(2);
    expect(e.to).toBe(2);
  });

  it("caps the language and the number of moves", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ t: "band", from: 0, to: 0, project: 0.1 + i / 100 }));
    const c = tidyConcept(rough(many), 2);
    expect(c.elements.length).toBeLessThanOrEqual(24);
    expect(c.language.length).toBeLessThanOrEqual(300);
  });
});

describe("the sun is read from the orientation", () => {
  it("asks for screening on a west front and none on a north one", () => {
    expect(sunProblem("w")).toMatch(/afternoon sun/);
    expect(sunProblem("n")).toMatch(/no direct sun/);
    expect(sunProblem("w")).not.toEqual(sunProblem("e"));
  });
});

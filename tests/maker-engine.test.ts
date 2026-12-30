import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/lib/maker/templates";
import { defaults, envelope, make, type Params, type Template } from "../src/lib/maker/model";
import { check } from "../src/lib/maker/checks";
import { draw } from "../src/lib/maker/lines";

const fails = (t: Template, p: Params = {}) => check(make(t, p)).filter((c) => c.state === "fail").map((c) => `${c.id}: ${c.detail}`);
/** Small repeatable random numbers. */
const rng = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
export function randomParams(t: Template, r: () => number): Params {
  return Object.fromEntries(t.params.map((p) => [p.key, p.kind === "enum" ? p.options[Math.floor(r() * p.options.length)].v : p.min + p.step * Math.floor(r() * (Math.floor((p.max - p.min) / p.step) + 1))]));
}

describe("maker templates", () => {
  for (const t of TEMPLATES) {
    it(`${t.name}: the standard design passes every check, with nothing outside usual practice`, () => {
      expect(check(make(t)).filter((c) => c.state !== "ok").map((c) => `${c.label}: ${c.detail}`)).toEqual([]);
    });
    it(`${t.name}: each setting works at both ends of its range`, () => {
      const bad: string[] = [];
      for (const p of t.params) for (const v of p.kind === "enum" ? p.options.map((o) => o.v) : [p.min, p.max]) for (const f of fails(t, { [p.key]: v })) bad.push(`${p.key}=${v} ${f}`);
      expect(bad).toEqual([]);
    });
    it(`${t.name}: front, side and top views measure the overall size exactly`, () => {
      const d = make(t), parts = d.parts.filter((p) => !p.loose && !p.outside);
      for (const [v, w, h] of [["front", d.W, d.H], ["side", d.D, d.H], ["top", d.W, d.D]] as const) {
        const b = draw(d, v, { parts }).box;
        expect(Math.abs(b.x1 - b.x0 - w), `${v} width`).toBeLessThan(0.6); expect(Math.abs(b.y1 - b.y0 - h), `${v} height`).toBeLessThan(0.6);
      }
    });
  }
  it("random combinations: report how many are refused, never a wrong size", () => {
    const r = rng(7), tally: Record<string, number> = {};
    for (const t of TEMPLATES) for (let i = 0; i < 150; i++) {
      const p = randomParams(t, r), d = make(t, p), cs = check(d), f = cs.filter((c) => c.state === "fail");
      expect(d.parts.every((q) => q.size.every(Number.isFinite))).toBe(true);
      const e = envelope(d.parts.filter((q) => !q.loose && !q.outside));
      if (!f.length) expect(Math.abs(e.x1 - e.x0 - d.W)).toBeLessThan(0.6);
      for (const c of f) { const k = `${t.id} ${c.id} ${c.detail.slice(0, 90)}`; tally[k] = (tally[k] ?? 0) + 1; }
    }
    if (process.env.SHOW) writeFileSync(process.env.SHOW, JSON.stringify(tally, null, 1));
    expect(defaults(TEMPLATES[0]).width).toBe(2100);
  }, 40000);
});

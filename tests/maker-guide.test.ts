import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { boq, GROUPS } from "../src/lib/maker/boq";
import { dxf } from "../src/lib/maker/cad";
import { check } from "../src/lib/maker/checks";
import { EXAMPLES } from "../src/lib/maker/examples";
import { xlsx } from "../src/lib/maker/files";
import { freeTemplate, paramsOf } from "../src/lib/maker/free";
import { cutList, foamList, layerGuide, masterSizes, phases, qualityChecks } from "../src/lib/maker/guide";
import { make } from "../src/lib/maker/model";
import { sheets } from "../src/lib/maker/sheets";
import { TEMPLATES, templateById } from "../src/lib/maker/templates";

const all = [...TEMPLATES.map((t) => [t.id, make(t)] as const), ...EXAMPLES.map(([id, s]) => { const p = paramsOf(s)!; return [id, make(freeTemplate(p)!, p)] as const; })];
const sofa = make(templateById("sofa")!, { ...make(templateById("sofa")!).params, shape: "angled", piping: "yes", legs: "plinth" });

describe("workshop package", () => {
  it.each(all)("%s has complete lists, steps and checks", (_, d) => {
    const cut = cutList(d), foam = foamList(d), text = JSON.stringify([cut, foam, phases(d), qualityChecks(d), masterSizes(d)]);
    expect(text).not.toMatch(/NaN|undefined|null|Infinity/); expect(cut.length).toBeGreaterThan(0); expect(cut.every((c) => c.l > 0 && c.w > 0 && c.t > 0 && c.qty > 0 && c.how)).toBe(true);
    expect(masterSizes(d).slice(0, 3).map((q) => q.mm)).toEqual([d.W, d.D, d.H]); expect(phases(d).length).toBeGreaterThan(2);
  });
  it.each(all)("%s: the workbook's formulas give the totals shown in the app", async (_, d) => {
    const b = boq(d, 4), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await (await xlsx(d, b)).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["BOQ and cost", "Carpenter cut list", ...(foamList(d).length ? ["Foam and upholstery"] : []), "Sizes and making guide"]);
    const w = wb.worksheets[0], memo = new Map<string, number>();
    const cell = (a: string): number => { if (memo.has(a)) return memo.get(a)!; const v = w.getCell(a).value, r = typeof v === "number" ? v : v && typeof v === "object" && "formula" in v ? run(String(v.formula)) : 0; memo.set(a, r); return r; };
    const run = (f: string): number => { const js = f.replace(/SUM\(([A-Z])(\d+):[A-Z](\d+)\)/g, (_m, c, x, y) => `(${Array.from({ length: y - x + 1 }, (_q, i) => cell(`${c}${+x + i}`)).join("+")})`).replace(/ROUND\((.+),0\)/, "Math.round($1)").replace(/\b([A-Z])(\d+)\b/g, (_m, c, r) => String(cell(`${c}${r}`))); return new Function(`return ${js}`)() as number; };
    let total = 0; w.eachRow((r, n) => { if (String(r.getCell(2).value).startsWith("Grand total")) total = cell(`H${n}`); }); expect(Math.abs(total - b.total)).toBeLessThanOrEqual(1);
  });
  it("codes every item, in workshop order", () => { const b = boq(sofa, 1), g = b.rows.map((r) => Object.keys(GROUPS).indexOf(r.group)); expect(g).toEqual([...g].sort((x, y) => x - y)); expect(new Set(b.rows.map((r) => r.code)).size).toBe(b.rows.length); expect(b.contingencyAmount).toBe(Math.round(b.cost * 0.08)); });
  it("puts each kind of line on its own CAD layer, and explains them", () => {
    const f = dxf(sheets(sofa, { date: "", checks: check(sofa) }, boq(sofa, 1))), used = new Set([...f.matchAll(/\n8\n(A-[A-Z-]+)\n/g)].map((m) => m[1])), guide = layerGuide(sofa);
    for (const l of ["A-OUTLINE", "A-CUSHION", "A-PIPING", "A-PLINTH", "A-SECTION", "A-DIMS", "A-TEXT", "A-TITLEBLOCK"]) expect(used.has(l), l).toBe(true);
    for (const l of used) expect(guide).toContain(l);
  });
});

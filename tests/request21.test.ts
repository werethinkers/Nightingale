import { beforeEach, describe, expect, it, vi } from "vitest";

// the edge function is reached through supabase; this stands in for a call Google refused
const invoke = vi.fn();
vi.mock("../src/lib/supabase", () => ({ supabase: () => ({ functions: { invoke } }) }));

import { generateHome } from "../src/lib/generator";
import { reviewIssues } from "../src/lib/discovery";
import { connectionSpaces, requirementsDoc, syncFloorPlan, toBrief, type Requirements } from "../src/lib/requirements";
import { requirementsHtml } from "../src/lib/requirements-html";
import { projectData } from "../src/lib/project-data";
import { readRequirementsFile, sheetDataTag } from "../src/lib/requirements-file";
import { clearErrors, errorsText, logError, readErrors } from "../src/lib/error-log";
import { edgeCaller, googleReason } from "../src/lib/design-ai/client";
import { T02 } from "./test02";

const ft = (n: number) => Math.round(n * 304.8);
const LINKS: Requirements["connections"] = [
  { a: "Kitchen", b: "Dining", how: "direct" }, { a: "Kitchen", b: "Utility", how: "direct" },
  { a: "Kitchen", b: "Store", how: "direct" }, { a: "Dining", b: "Living room", how: "direct" },
];
const req = (w: number, d: number, facing: Requirements["facing"] = "w") => syncFloorPlan({ ...T02, plotW: ft(w), plotD: ft(d), facing, connections: LINKS });

// a small in-memory localStorage for the error log
beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  invoke.mockReset();
});

describe("the design meets the links the family asked for", () => {
  for (const [w, d] of [[30, 40], [40, 60]]) it(`${w}x${d}: kitchen, dining and living links are all met`, () => {
    const g = generateHome(toBrief(req(w, d)));
    expect(g.report.ok).toBe(true);
    const unmet = (g.report.connections ?? []).filter((c) => !c.ok && c.a !== "Mandir" && c.b !== "Mandir").map((c) => `${c.a}–${c.b}`);
    expect(unmet).toEqual([]);
  });

  it("a mandir on an upper floor with no garden gets a garden added beside it in the brief", () => {
    const b = toBrief(req(40, 60));
    const own = (b.custom ?? []).flatMap((f) => f.own ?? []);
    expect(own).toContain("Garden by the mandir");
    expect(b.connections?.some((c) => [c.a, c.b].includes("Mandir") && [c.a, c.b].includes("Garden"))).toBe(true);
    expect(connectionSpaces(req(40, 60))).toContain("Garden");
    // the family's own floor plan is left as it was
    expect(req(40, 60).floorPlan!.flatMap((f) => f.own ?? [])).not.toContain("Garden by the mandir");
  });

  it("asking for a garden by the mandir is a check to confirm, not a choice to make", () => {
    const r = req(40, 60);
    const issue = reviewIssues(r, generateHome(toBrief(r))).find((i) => i.id === "mandir-garden");
    if (issue) { expect(issue.kind).toBe("verify"); expect(issue.blocks).toBe(false); expect(issue.choices?.map((c) => c.id)).toContain("ok"); }
  });
});

describe("a floor the family fixed is stated, not offered", () => {
  it("the sheet says the mandir is on the floor they planned it on", () => {
    const rows = requirementsDoc(req(40, 60)).flatMap((s) => [...s.rows, ...(s.groups ?? []).flatMap((g) => g.rows)]);
    const mandir = rows.find(([k]) => k === "Mandir")?.[1] ?? "";
    expect(mandir).toMatch(/on the second floor/i);
    expect(mandir).not.toMatch(/ground or first floor/);
  });
});

describe("uploading a downloaded sheet", () => {
  const r = { ...req(40, 60), name: "Sharma residence </script><b>", notes: "Pooja room facing east" };
  it("reads the answers back from the HTML sheet", () => {
    const html = requirementsHtml(r);
    const back = readRequirementsFile(html);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.requirements.name).toBe(r.name);
      expect(back.requirements.plotW).toBe(r.plotW);
      expect(back.requirements.floorPlan).toEqual(r.floorPlan);
      expect(back.requirements.connections).toEqual(r.connections);
    }
    // the name can't close the data tag early
    expect(sheetDataTag(r)).not.toMatch(/<\/script><b>/);
  });
  it("reads the answers back from the project data file", () => {
    const back = readRequirementsFile(JSON.stringify(projectData(r)));
    expect(back.ok && back.requirements.notes).toBe("Pooja room facing east");
  });
  it("says plainly when a file can't be read", () => {
    const old = readRequirementsFile("<html><body>Made with Nightingale.</body></html>");
    expect(old.ok).toBe(false);
    if (!old.ok) expect(old.error).toMatch(/made before uploads/);
    const other = readRequirementsFile('{"hello": 1}');
    expect(other.ok).toBe(false);
  });
  it("fills in answers added since an older file was made", () => {
    const older: Partial<Requirements> = { ...r }; delete older.mandirPrefs;
    const back = readRequirementsFile(JSON.stringify({ format: "nightingale-requirements", version: 1, requirements: older }));
    expect(back.ok && back.requirements.mandirPrefs).toBeTruthy();
  });
});

describe("the error log", () => {
  it("keeps entries with keys cut out, and clears", () => {
    logError("gemini", "plan: failed", "400 ... ?key=AIzaSyA1234567890abcdefghijk");
    const list = readErrors();
    expect(list).toHaveLength(1);
    expect(list[0].detail).not.toMatch(/AIza/);
    expect(errorsText()).toMatch(/\[gemini\]/);
    clearErrors();
    expect(readErrors()).toEqual([]);
  });

  it("a refused Gemini call shows Google's reason and is logged", async () => {
    const body = JSON.stringify({ error: "The design service failed", detail: '400 {"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}' });
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error("Edge Function returned a non-2xx status code"), { context: new Response(body, { status: 502 }) }) });
    const r = await edgeCaller({ task: "plan" });
    expect(r.ok).toBe(false);
    expect(r.error).toBe("The design service failed Google said: API key not valid. Please pass a valid API key (400).");
    expect(readErrors()[0]).toMatchObject({ source: "gemini", message: "plan: The design service failed" });
    expect(readErrors()[0].detail).toMatch(/HTTP 502/);
  });

  it("puts Google's words in a short sentence", () => {
    expect(googleReason("404 models/x is not found")).toBe("Google said: models/x is not found (404).");
  });
});

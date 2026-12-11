import { describe, expect, it } from "vitest";
import { DEFAULT_BRIEF, floorSummary, generateHome, type HomeBrief } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, requirementsDoc, toBrief, type Requirements } from "../src/lib/requirements";

const ft = (n: number) => Math.round(n * 304.8);
const brief = (o: Partial<HomeBrief> = {}): HomeBrief => ({ ...DEFAULT_BRIEF, ...o });
const names = (p: { rooms: { name: string }[] }) => p.rooms.map((r) => r.name);

describe("basement as its own floor", () => {
  it("a basement without cars holds the stair, water tank, pump room, store and hall", () => {
    const g = generateHome(brief({ plotW: ft(40), plotD: ft(60), floors: 2, parking: "none", basement: true }));
    const b = g.plans[0];
    expect(b.level).toBe(-1);
    expect(b.rooms.some((r) => r.kind === "stair")).toBe(true);
    expect(names(b)).toEqual(expect.arrayContaining(["Underground water tank", "Pump and electrical room", "Basement store", "Basement hall"]));
    expect((b.notes ?? []).join(" ")).toMatch(/stair/);
  });

  it("puts the staff room and toilet in the basement when asked", () => {
    const g = generateHome(brief({ plotW: ft(40), plotD: ft(60), floors: 2, parking: "none", basement: true, staffBelow: true }));
    expect(names(g.plans[0])).toEqual(expect.arrayContaining(["Staff room", "Staff toilet"]));
  });

  it("basement parking also has the water tank and pump room", () => {
    const g = generateHome(brief({ plotW: ft(40), plotD: ft(60), floors: 3, parking: "two-cars", parkingAt: "basement" }));
    expect(names(g.plans[0])).toEqual(expect.arrayContaining(["Underground water tank", "Pump and electrical room"]));
  });

  it("the floor summary starts with a basement row", () => {
    const rows = floorSummary(brief({ floors: 2, parking: "none", basement: true }));
    expect(rows[0].level).toBe("Basement");
    expect(rows[0].text).toMatch(/water tank/);
  });

  it("the brief document has a basement plan section", () => {
    const r: Requirements = { ...DEFAULT_REQUIREMENTS, plotW: ft(40), plotD: ft(60), floors: 2, parking: "none", basement: true };
    const doc = requirementsDoc(r, generateHome(toBrief(r)));
    expect(JSON.stringify(doc)).toMatch(/Basement plan/);
  });
});

describe("main entrance", () => {
  for (const [label, o] of [
    ["ground-floor home", { floors: 2 }],
    ["stilt parking", { plotW: ft(40), plotD: ft(60), floors: 3, parking: "two-cars", parkingAt: "stilt" }],
    ["with a basement", { plotW: ft(40), plotD: ft(60), floors: 2, parking: "none", basement: true }],
  ] as [string, Partial<HomeBrief>][]) {
    it(`is marked once on the entry floor (${label})`, () => {
      const g = generateHome(brief(o));
      const entry = g.plans.find((p) => (p.level ?? 0) === 0)!;
      const e = entry.openings.filter((x) => x.entrance);
      expect(e).toHaveLength(1);
      expect(e[0].kind).toBe("door");
      for (const p of g.plans.filter((p) => p !== entry)) expect(p.openings.some((x) => x.entrance)).toBe(false);
    });
  }
});

describe("drawings and Gemini's plan", () => {
  it("the brief's floor drawings show the entrance, the road and the basement's way up", async () => {
    const { requirementsHtml } = await import("../src/lib/requirements-html");
    const r: Requirements = { ...DEFAULT_REQUIREMENTS, plotW: ft(40), plotD: ft(60), floors: 2, parking: "none", basement: true };
    const html = requirementsHtml(r, { generated: generateHome(toBrief(r)) });
    expect(html).toMatch(/data-entrance="true"/);
    expect(html).toMatch(/>Entrance</);
    expect(html).toMatch(/>ROAD</);
    expect(html).toMatch(/up to the house/);
    expect(html).toMatch(/class="fig-note"/);
  });

  it("Gemini is told about the basement and what goes in it", async () => {
    const { planningInput } = await import("../src/lib/design-ai/input");
    const b = brief({ plotW: ft(40), plotD: ft(60), floors: 2, parking: "none", basement: true, staffBelow: true });
    const g = generateHome(b);
    const pi = planningInput(b, g.plans, g.report);
    expect(pi.must.basement).toBe(true);
    expect(pi.must.basement_has).toEqual(expect.arrayContaining(["stair", "underground water tank", "staff room"]));
    expect(pi.rooms.some((x) => x[0] === -1)).toBe(true);
  });
});

describe("Gemini designs for this family", () => {
  it("the client brief carries what they told us and leaves out empty answers", async () => {
    const { clientBrief } = await import("../src/lib/design-ai/client-brief");
    const c = clientBrief({ ...DEFAULT_REQUIREMENTS, notes: "We love big windows and a courtyard feel.", vastuNotes: "", priorities: ["Natural light", "Premium look"] });
    expect(c.client_notes).toMatch(/courtyard/);
    expect(c.priorities).toEqual(["Natural light", "Premium look"]);
    expect(c.interior_style).toMatch(/Warm Earthy/);
    expect("vastu_notes" in c).toBe(false);
  });

  it("every stage gets the client brief and the design goals", async () => {
    const { clientBrief } = await import("../src/lib/design-ai/client-brief");
    const { designHouse } = await import("../src/lib/design-ai/client");
    const r: Requirements = { ...DEFAULT_REQUIREMENTS, notes: "Courtyard feel please" };
    const g = generateHome(toBrief(r));
    const b = { ...g.report.brief!, client: clientBrief(r) };
    const seen: Record<string, { client?: { client_notes?: string }; goals?: string[] }> = {};
    await designHouse(b, g.plans, { ...g.report, brief: b }, {
      ledger: () => {},
      call: async (body) => { seen[body.task as string] ??= body.input as never; return { ok: false, error: "stop" }; },
    });
    // the layout is the first thing asked for, and it is told everything about the family
    expect(seen.layout.client?.client_notes).toMatch(/Courtyard/);
    expect(seen.layout.goals?.length).toBeGreaterThan(3);
    // so are the room sizes, when the layout cannot be used and that stage has to stand in
    const { planningInput } = await import("../src/lib/design-ai/input");
    expect((planningInput(b, g.plans, g.report).client as { client_notes: string }).client_notes).toMatch(/Courtyard/);
    // interiors and facade see it too
    const { interiorInput, elevationInput } = await import("../src/lib/design-ai/input");
    expect((interiorInput(g.plans[0], { level: 0, brief: b }).client as { client_notes: string }).client_notes).toMatch(/Courtyard/);
    expect(elevationInput(g.plans, { brief: b }).goals.length).toBeGreaterThan(2);
  });
});

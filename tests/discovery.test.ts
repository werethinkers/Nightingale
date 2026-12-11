import { describe, expect, it } from "vitest";
import { generateHome, parkingOptions, type HomeBrief } from "../src/lib/generator";
import { DEFAULT_REQUIREMENTS, requirementsDoc, requirementsText, setParkingAt, syncFloorPlan, toBrief, newMember, type Requirements } from "../src/lib/requirements";
import { planOf, readiness, resolveIssue, reviewIssues, suggestSleeps } from "../src/lib/discovery";
import { projectData } from "../src/lib/project-data";
import { KEVALYA } from "./kevalya";

const ft = (n: number) => Math.round(n * 304.8);
const req = (o: Partial<Requirements> = {}): Requirements => ({ ...DEFAULT_REQUIREMENTS, ...o });
const issuesOf = (r: Requirements) => reviewIssues(r, generateHome(toBrief(r)));

// The 24 issues the Kevalya regression test must find, in the order the spec lists them.
const KEVALYA_IDS = [
  "mandir-floor", "mandir-above", "staff-room", "staff-toilet", "bath-count", "sleep-k-gp", "guest-room", "garden-Living room",
  "mandir-garden", "front-setback", "footprint", "height", "neighbours", "road", "open-land", "dining", "drawing", "lounge",
  "beds", "gym", "hall", "roof-mandir", "access", "exterior",
];

describe("final check: Kevalya regression", () => {
  const r = syncFloorPlan(KEVALYA);
  const issues = issuesOf(r);
  const ids = issues.map((i) => i.id);

  it.each(KEVALYA_IDS)("finds %s", (id) => expect(ids).toContain(id));

  it("does not draw the first concept until the blocking items are settled", () => {
    const st = readiness(issues);
    expect(st.ready).toBe(false);
    expect(st.blocking).toBeGreaterThan(0);
  });

  it("lists conflicts first, then missing facts, then things to verify", () => {
    const order = { conflict: 0, missing: 1, verify: 2 } as const;
    const kinds = issues.map((i) => order[i.kind]);
    expect([...kinds].sort((a, b) => a - b)).toEqual(kinds);
  });

  it("never gives the grandparent the guest room by itself", () => {
    const sug = suggestSleeps(r);
    expect(sug["k-gp"]).toBeUndefined();
    expect(Object.values(sug)).not.toContain(expect.stringMatching(/guest/));
  });

  it("moving the mandir to the ground floor clears that conflict and logs it", () => {
    const i = issues.find((x) => x.id === "mandir-floor")!;
    const next = resolveIssue(r, i, i.choices.find((c) => c.label.includes("ground"))!);
    expect(planOf(next)[0].spaces).toContain("puja");
    expect(issuesOf(next).map((x) => x.id)).not.toContain("mandir-floor");
    expect(next.decisions.map((d) => d.title)).toContain("Mandir floor");
    expect(requirementsText(next)).toContain("DECISIONS MADE IN THE FINAL CHECK");
  });

  it("an answer for later stays open in the brief", () => {
    const i = issues.find((x) => x.id === "road")!;
    const next = resolveIssue(r, i, i.choices.find((c) => c.id === "later")!);
    const road = issuesOf(next).find((x) => x.id === "road");
    expect(road?.answer).toBe("later");
    expect(requirementsDoc(next).find((s) => s.id === "open")!.rows.map((x) => x[0])).toContain("Road width");
  });

  it("answering a missing fact removes it", () => {
    const i = issues.find((x) => x.id === "road")!;
    const next = resolveIssue(r, i, i.choices.find((c) => c.id === "w30")!);
    expect(next.roadFt).toBe(30);
    expect(issuesOf(next).map((x) => x.id)).not.toContain("road");
  });
});

describe("requirements sheet", () => {
  it("has the new sections and never treats a setback as zero", () => {
    const r = syncFloorPlan(KEVALYA);
    const doc = requirementsDoc(r, generateHome(toBrief(r)));
    const ids = doc.map((s) => s.id);
    for (const id of ["sleeps", "baths", "vertical", "open", "assumptions", "verify", "implications", "design-brief"]) expect(ids).toContain(id);
    const plot = doc.find((s) => s.id === "plot")!;
    expect(plot.rows.find((x) => x[0] === "Front setback")![1]).toMatch(/Not known yet/);
    expect(plot.rows.find((x) => x[0] === "Buildable footprint")![1]).toMatch(/^Provisional/);
  });

  it("lists defaults the client never chose as assumptions", () => {
    const doc = requirementsDoc(req());
    const rows = doc.find((s) => s.id === "assumptions")!.rows.map((x) => x[0]);
    expect(rows).toContain("Kitchen");
    const chosen = requirementsDoc(req({ touched: ["kitchen"] })).find((s) => s.id === "assumptions")!.rows.map((x) => x[0]);
    expect(chosen).not.toContain("Kitchen");
  });

  it("exports structured project data with the status of each answer", () => {
    const r = syncFloorPlan(KEVALYA);
    const d = projectData(r, generateHome(toBrief(r)));
    expect(d.schema).toBe("nightingale.project/v1");
    expect(d.site.footprintProvisional).toBe(true);
    expect(d.site.roadWidthFt.status).toBe("missing");
    expect(d.building.floors.status).toBe("confirmed");
    expect(d.household.members.find((m) => m.id === "k-gp")!.room).toBeNull();
    expect(d.review.ready).toBe(false);
    expect(d.vertical[0].status).toBe("missing");
    expect(() => JSON.stringify(d)).not.toThrow();
  });
});

describe("where the cars go", () => {
  const brief = (o: Partial<HomeBrief>): HomeBrief => ({ ...toBrief(req()), parking: "two-cars", frontSetback: 1500, ...o });

  it("offers ground, stilt and basement", () => {
    const opts = parkingOptions(brief({ plotW: ft(40), plotD: ft(60), floors: 3 }));
    expect(opts.map((o) => o.at)).toEqual(["ground", "stilt", "basement"]);
    expect(opts.every((o) => o.ok)).toBe(true);
  });

  it("a stilt ground floor has no bedrooms and the home moves up", () => {
    const g = generateHome(brief({ plotW: ft(40), plotD: ft(60), floors: 3, parkingAt: "stilt" }));
    expect(g.report.ok).toBe(true);
    expect(g.plans[0].rooms.some((x) => x.kind === "bedroom")).toBe(false);
    expect(g.plans[0].rooms.some((x) => /Stilt parking/.test(x.name))).toBe(true);
    expect(g.report.parking?.at).toBe("stilt");
    expect(g.report.parking!.cars).toBeGreaterThanOrEqual(2);
  });

  it("a basement sits under the house with the stair lined up", () => {
    const g = generateHome(brief({ plotW: ft(40), plotD: ft(60), floors: 3, parkingAt: "basement" }));
    expect(g.report.ok).toBe(true);
    expect(g.plans[0].level).toBe(-1);
    expect(g.plans[0].name).toMatch(/Basement/);
    const stair = (i: number) => g.plans[i].rooms.find((x) => x.kind === "stair")!;
    expect(stair(0)).toBeDefined();
    expect([stair(0).x, stair(0).y]).toEqual([stair(1).x, stair(1).y]);
  });

  it("switching to stilt and back keeps the rooms", () => {
    const r = syncFloorPlan(req({ floors: 2, parking: "two-cars", plotW: ft(40), plotD: ft(60) }));
    const up = setParkingAt(r, "stilt");
    expect(up.floors).toBe(3);
    expect(up.parkingAt).toBe("stilt");
    const back = setParkingAt(up, "ground");
    expect(back.parkingAt).toBe("ground");
    const beds = (x: Requirements) => planOf(x).reduce((t, f) => t + f.beds, 0);
    expect(beds(back)).toBe(beds(r));
  });

  it.each([
    [30, 50, 2], [40, 60, 3], [50, 80, 2], [40, 60, 5],
  ])("a %i × %i ft plot over %i floors fits for every option that says it does", (w, d, floors) => {
    for (const o of parkingOptions(brief({ plotW: ft(w), plotD: ft(d), floors: floors as HomeBrief["floors"] }))) {
      if (!o.ok) continue;
      const g = generateHome(brief({ plotW: ft(w), plotD: ft(d), floors: o.floors as HomeBrief["floors"], parkingAt: o.at }));
      expect(g.report.ok, `${o.at}: ${g.report.errors.join("; ")}`).toBe(true);
    }
  });

  it("elders on a stilt home without a lift are flagged", () => {
    const r = syncFloorPlan(setParkingAt(req({ floors: 2, parking: "two-cars", plotW: ft(40), plotD: ft(60), members: [newMember("elders"), newMember("couple")] }), "stilt"));
    expect(issuesOf(r).map((i) => i.id)).toContain("stilt-elders");
  });
});

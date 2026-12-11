import { describe, expect, it } from "vitest";
import { contradictions, rechecksFor } from "../src/lib/contradictions";
import { reviewIssues, resolveIssue } from "../src/lib/discovery";
import { DEFAULT_REQUIREMENTS, syncFloorPlan, type Requirements } from "../src/lib/requirements";

const req = (over: Partial<Requirements>): Requirements => syncFloorPlan({ ...DEFAULT_REQUIREMENTS, ...over } as Requirements);
const ids = (r: Requirements) => contradictions(r).map((c) => c.id);
const take = (r: Requirements, id: string) => contradictions(r).find((c) => c.id === id)!;

describe("answers that cannot both be true", () => {
  it("says nothing about a brief that agrees with itself", () => {
    expect(ids(req({ diningSeats: 6, touched: ["bedrooms"] }))).toEqual([]);
  });

  it("catches a formal living room with no drawing room, and settles it either way", () => {
    const r = req({ livingType: "formal", drawingRoom: false, touched: ["bedrooms"] });
    const c = take(r, "x-formal");
    expect(c.said[0]).toMatch(/formal/i);
    expect(c.choices[0].apply!(r).drawingRoom).toBe(true);
    expect(c.choices[1].apply!(r).livingType).toBe("family");
  });

  it("catches a pantry in a house with no store", () => {
    const r = req({ kitchenExtras: ["Pantry"], store: false, touched: ["bedrooms"] });
    expect(ids(r)).toContain("x-pantry");
    expect(take(r, "x-pantry").choices[0].apply!(r).store).toBe(true);
    expect(take(r, "x-pantry").choices[1].apply!(r).kitchenExtras).toEqual([]);
  });

  it("catches an open kitchen the client also wants kept away from the living", () => {
    const r = req({ kitchen: "open", connections: [{ a: "Kitchen", b: "Living room", how: "apart" }], touched: ["bedrooms"] });
    const c = take(r, "x-kitchen");
    expect(c.choices.map((x) => x.id)).toContain("convertible");
    expect(c.choices[0].apply!(r).connections).toHaveLength(0);
    expect(c.choices[1].apply!(r).kitchen).toBe("closed");
  });

  it("catches a table sized for nobody who lives there", () => {
    const big = req({ diningSeats: 12, members: [{ id: "a", kind: "couple", label: "Couple", people: 2 }], guests: "rarely", touched: ["bedrooms"] });
    expect(ids(big)).toContain("x-dining");
    const small = req({ diningSeats: 4, members: [{ id: "a", kind: "couple", label: "Couple", people: 2 }, { id: "b", kind: "child", label: "Kids", people: 4 }], touched: ["bedrooms"] });
    expect(ids(small)).toContain("x-dining");
    expect(take(small, "x-dining").choices[0].apply!(small).diningSeats).toBeGreaterThan(4);
  });

  it("catches a lift with nowhere to go and a budget that reads backwards", () => {
    const lift = req({ floors: 1, lift: true, touched: ["bedrooms"], diningSeats: 6 });
    expect(ids(lift)).toContain("x-lift");
    expect(take(lift, "x-lift").choices[0].apply!(lift).lift).toBe(false);
    const money = req({ budget: [200, 75], touched: ["bedrooms"], diningSeats: 6 });
    expect(take(money, "x-budget-range").choices[0].apply!(money).budget).toEqual([75, 200]);
  });

  it("catches rooms the client linked that their own floors put on different levels", () => {
    const r = req({
      floors: 2, connections: [{ a: "Kitchen", b: "Master Bedroom", how: "direct" }], touched: ["bedrooms"], diningSeats: 6,
      floorPlan: [
        { beds: 0, baths: 1, spaces: ["living", "kitchen", "dining"], rooms: [] },
        { beds: 2, baths: 2, spaces: [], rooms: [{ type: "master", attached: true, dressing: false }, { type: "kids", attached: true, dressing: false }] },
      ],
    } as never);
    expect(ids(r)).toContain("x-floors");
  });
});

describe("the same question asked again, in other words", () => {
  it("only re-asks what the client has already answered", () => {
    const asked = rechecksFor(req({ diningSeats: 8, dining: true, vastu: "balanced" })).map((x) => x.id);
    expect(asked).toContain("re-dining");
    expect(asked).toContain("re-vastu");
    expect(rechecksFor(req({ diningSeats: null, dining: true })).map((x) => x.id)).not.toContain("re-dining");
    // the elders question only exists when there are elders and stairs
    expect(rechecksFor(req({ floors: 1 })).map((x) => x.id)).not.toContain("re-elders");
  });

  it("asks it differently from the first time", () => {
    const x = rechecksFor(req({ diningSeats: 8, dining: true })).find((y) => y.id === "re-dining")!;
    expect(x.question).not.toMatch(/how many people should the dining table seat/i);
    expect(x.question).toMatch(/festival/i);
    expect(x.current(req({ diningSeats: 8, dining: true }))).toBe("8 seats");
  });

  it("lets the client contradict themselves: the new answer is applied and the change is logged", () => {
    const r = req({ diningSeats: 8, dining: true, touched: ["bedrooms"] });
    const issue = reviewIssues(r).find((i) => i.id === "re-dining")!;
    expect(issue.was).toBe("8 seats");
    const twelve = issue.choices.find((c) => c.label === "12 chairs")!;
    const next = resolveIssue(r, issue, twelve);
    expect(next.diningSeats).toBe(12);
    expect(next.decisions.find((d) => d.id === "re-dining")?.answer).toBe("8 seats → 12 chairs");
  });

  it("logs nothing as changed when the second answer matches the first", () => {
    const r = req({ diningSeats: 8, dining: true, touched: ["bedrooms"] });
    const issue = reviewIssues(r).find((i) => i.id === "re-dining")!;
    const same = issue.choices.find((c) => c.id === "s8")!;
    const next = resolveIssue(r, issue, same);
    expect(next.diningSeats).toBe(8);
    expect(next.decisions.find((d) => d.id === "re-dining")?.answer).toBe("8 chairs");
  });

  it("puts the contradictions and the rechecks into the final check", () => {
    const r = req({ livingType: "formal", drawingRoom: false, diningSeats: 6, touched: ["bedrooms"] });
    const seen = reviewIssues(r);
    expect(seen.find((i) => i.id === "x-formal")?.kind).toBe("conflict");
    expect(seen.find((i) => i.id === "re-guests")?.kind).toBe("verify");
    // a conflict is put with both sides named, so nobody has to remember what they said
    expect(seen.find((i) => i.id === "x-formal")?.question).toMatch(/You said:/);
  });
});

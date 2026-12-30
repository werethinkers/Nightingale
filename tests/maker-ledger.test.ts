import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billed, ledgerOn, type Use } from "../src/lib/maker/ledger";
import { googleUse, openaiUse } from "../src/lib/maker/ai-server";

type Call = { name: string; body: Record<string, unknown> };
let calls: Call[] = [], begin: unknown = { ok: true }, broken = 0;
const use: Use = { provider: "Gemini", model: "gemini-3.8-flash", ok: true, input: 10, cached: 0, output: 5, image: 0, ms: 1 };
const run = (good = true) => billed({ user: "ann", kind: "ask", holdUsd: 0.02 }, async (bill) => { bill.push(use); return { res: Response.json({ hi: 1 }), good }; });
beforeEach(() => {
  calls = []; begin = { ok: true }; broken = 0; vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("ARQZEN_LEDGER_SECRET", "s3cret"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://db.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, o: { body: string }) => { const name = url.split("/").pop()!; calls.push({ name, body: JSON.parse(o.body) }); if (name === "ng_ai_end" && broken-- > 0) return new Response("", { status: 503 }); return Response.json(name === "ng_ai_begin" ? begin : { charged: 1 }); });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("tokens", () => {
  it("counts Gemini's thinking as output and pictures separately", () => {
    expect(googleUse({ usage: { total_input_tokens: 100, total_cached_tokens: 20, total_output_tokens: 1150, total_thought_tokens: 49, output_tokens_by_modality: [{ modality: "text", tokens: 30 }, { modality: "image", tokens: 1120 }] } })).toEqual({ input: 100, cached: 20, output: 79, image: 1120 });
    expect(googleUse(null)).toEqual({ input: 0, cached: 0, output: 0, image: 0 });
  });
  it("reads OpenAI's figures", () => expect(openaiUse({ usage: { input_tokens: 7, input_tokens_details: { cached_tokens: 3 }, output_tokens: 9 } })).toEqual({ input: 7, cached: 3, output: 9, image: 0 }));
});
describe("the ledger", () => {
  it("records the calls and whether the person got something", async () => {
    expect((await run()).status).toBe(200); expect(calls.map((c) => c.name)).toEqual(["ng_ai_begin", "ng_ai_end"]); expect(calls[1].body).toMatchObject({ p_secret: "s3cret", p_good: true, p_calls: [use], p_request: calls[0].body.p_request });
    calls = []; await run(false); expect(calls[1].body.p_good).toBe(false);
  });
  it("stops before the AI when the wallet is too low", async () => {
    begin = { ok: false, balance: 3, need: 12.5 }; const work = vi.fn(), r = await billed({ user: "ann", kind: "look", holdUsd: 1 }, work); expect(r.status).toBe(402); expect((await r.json()).error).toContain("₹12.5"); expect(work).not.toHaveBeenCalled();
  });
  it("closes the request without a charge when the AI breaks", async () => {
    const r = await billed({ user: "ann", kind: "ask", holdUsd: 0 }, async (bill) => { bill.push(use); throw new Error("boom"); }); expect(r.status).toBe(502); expect(calls[1].body).toMatchObject({ p_good: false, p_calls: [use] });
  });
  it("tries again if recording fails", async () => { broken = 1; expect((await run()).status).toBe(200); expect(calls.filter((c) => c.name === "ng_ai_end")).toHaveLength(2); });
  it("keeps the AI off when the ledger isn't set up", () => { vi.stubEnv("ARQZEN_LEDGER_SECRET", ""); expect(ledgerOn()).toBe(false); });
});

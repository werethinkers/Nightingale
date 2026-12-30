// Runs the ng-wallet payment function against a stand-in Razorpay and database.
import { readFileSync } from "node:fs";
import ts from "typescript";
import { beforeEach, describe, expect, it } from "vitest";

type Pay = { id: string; order_id: string; amount: number; currency: string; status: string };
let payments: Record<string, Pay[]>, topups: { user_id: string; inr_amount: number; razorpay_order_id: string; status: string }[], captured: string[], keys: Record<string, string>, handler: (r: Request) => Promise<Response>;
const source = readFileSync("supabase/functions/ng-wallet/index.ts", "utf8").replace(/^import .*$/m, ""), js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const db = {
  auth: { getUser: async (t: string) => ({ data: { user: t === "ann" || t === "bob" ? { id: t, email: `${t}@example.test` } : null } }) },
  from: () => { const f: Record<string, unknown> = {}, q = { insert: async (row: (typeof topups)[number]) => { topups.push({ ...row, status: "created" }); return { error: null }; }, select: () => q, eq: (k: string, v: unknown) => { f[k] = v; return q; }, gt: () => q, order: () => q, limit: async () => ({ data: topups.filter((t) => t.user_id === f.user_id && t.status === f.status), error: null }) }; return q; },
  rpc: async (_n: string, a: { p_order: string }) => { const t = topups.find((x) => x.razorpay_order_id === a.p_order && x.status === "created"); if (t) t.status = "paid"; return { data: !!t, error: null }; },
};
const razorpay = async (url: string, o: { body?: string } = {}) => {
  if (url.endsWith("/orders")) return Response.json({ id: `order_${topups.length + 1}`, ...JSON.parse(o.body!) });
  const cap = /payments\/(\w+)\/capture$/.exec(url); if (cap) { captured.push(cap[1]); return Response.json({ ...Object.values(payments).flat().find((p) => p.id === cap[1])!, status: "captured" }); }
  return Response.json({ items: payments[/orders\/(\w+)\/payments$/.exec(url)![1]] ?? [] });
};
const ask = async (body: unknown, who = "ann") => { const r = await handler(new Request("http://x", { method: "POST", headers: { Authorization: `Bearer ${who}` }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
beforeEach(() => {
  payments = {}; topups = []; captured = []; keys = { RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "x" };
  new Function("Deno", "createClient", "fetch", js)({ env: { get: (k: string) => keys[k] }, serve: (h: typeof handler) => { handler = h; } }, () => db, razorpay);
});

describe("adding money", () => {
  it("adds a captured payment once", async () => {
    expect((await ask({ action: "order", inr: 500 })).body).toMatchObject({ orderId: "order_1", amount: 50000 }); expect((await ask({ action: "check" })).body.added).toBe(0);
    payments.order_1 = [{ id: "p1", order_id: "order_1", amount: 50000, currency: "INR", status: "captured" }]; expect((await ask({ action: "check" })).body.added).toBe(500); expect((await ask({ action: "check" })).body.added).toBe(0);
  });
  it("captures a payment that is only authorised", async () => { await ask({ action: "order", inr: 100 }); payments.order_1 = [{ id: "p1", order_id: "order_1", amount: 10000, currency: "INR", status: "authorized" }]; expect((await ask({ action: "check" })).body.added).toBe(100); expect(captured).toEqual(["p1"]); });
  it("ignores failed, short and foreign payments", async () => {
    await ask({ action: "order", inr: 500 }); const p = { id: "p1", order_id: "order_1", amount: 50000, currency: "INR", status: "captured" };
    payments.order_1 = [{ ...p, status: "failed" }, { ...p, amount: 100 }, { ...p, currency: "USD" }, { ...p, order_id: "order_9" }]; expect((await ask({ action: "check" })).body.added).toBe(0);
  });
  it("never gives one person's payment to another", async () => { await ask({ action: "order", inr: 500 }); payments.order_1 = [{ id: "p1", order_id: "order_1", amount: 50000, currency: "INR", status: "captured" }]; expect((await ask({ action: "check" }, "bob")).body.added).toBe(0); });
  it("refuses odd amounts, visitors, and payments before keys are set", async () => {
    for (const inr of [99, 10001, 150.5, "500", -500]) expect((await ask({ action: "order", inr })).status).toBe(400); expect((await ask({ action: "order", inr: 500 }, "nobody")).status).toBe(401);
    keys = {}; expect((await ask({ action: "order", inr: 500 })).status).toBe(501);
  });
});

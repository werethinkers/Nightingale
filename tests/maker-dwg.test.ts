import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dwgPrice } from "../src/lib/maker/dwg-price";
import { POST } from "../src/app/api/dwg/route";
import { dxf } from "../src/lib/maker/cad";
import { isDwg, newest, ours, SCRIPT, toDwg } from "../src/lib/maker/dwg";
import { defaults, make } from "../src/lib/maker/model";
import { sheets } from "../src/lib/maker/sheets";
import { TEMPLATES } from "../src/lib/maker/templates";
import { hexTest } from "./helpers/hex";

const t = TEMPLATES[0], file = dxf(sheets(make(t, defaults(t)), { date: "1 Jan 2027", checks: [] }));
/** The same drawing with one written dimension changed by 5 mm. */
const tampered = (() => { const L = file.split("\n"); let inside = false; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i].trim() === "0") inside = L[i + 1] === "DIMENSION"; else if (inside && L[i].trim() === "42") { L[i + 1] = String(Number(L[i + 1]) + 5); break; } } return L.join("\n"); })();
/** A stand-in for Autodesk, following its published addresses and answers. */
const store = new Map<string, Buffer>(), seen: { method: string; path: string; body: string; auth?: string }[] = []; let server: Server, end = "success", polls = 0, refuse = false;
beforeAll(async () => {
  server = createServer((q, r) => { const parts: Buffer[] = []; q.on("data", (c) => parts.push(c)); q.on("end", () => {
    const body = Buffer.concat(parts), path = q.url!.split("?")[0], say = (j: unknown, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(j)); }, base = `http://127.0.0.1:${(server.address() as { port: number }).port}`; seen.push({ method: q.method!, path, body: body.toString(), auth: q.headers.authorization });
    if (path.endsWith("/token")) return refuse ? say({}, 401) : say({ access_token: "stand-in", expires_in: 3599 }); if (path === "/oss/v2/buckets") return say({}, 409); if (path.endsWith("/forgeapps/me")) return say("owner");
    if (path.endsWith("/engines")) return say({ data: ["Autodesk.AutoCAD+24_3", "Autodesk.Revit+2026", "Autodesk.AutoCAD+25_1", "Autodesk.AutoCAD+25"], paginationToken: null }); if (path.includes("/activities")) return say({}, path.endsWith("aliases") ? 200 : 200);
    if (path.startsWith("/s3/")) { store.set(path.slice(4), body); r.writeHead(200); return r.end(); } if (path.startsWith("/get/")) { r.writeHead(200); return r.end(store.get(path.slice(5))); }
    const o = /objects\/([^/]+)\/(\w+)$/.exec(path); if (o?.[2] === "signeds3upload") return say(q.method === "GET" ? { uploadKey: "k", urls: [`${base}/s3/${o[1]}`] } : {}); if (o?.[2] === "signeds3download") return store.has(o[1]) ? say({ status: "complete", url: `${base}/get/${o[1]}` }) : say({}, 404);
    if (path.endsWith("/workitems")) { polls = 0; const a = JSON.parse(body.toString()).arguments; if (end === "success") store.set(a.Result.url.split("/").pop(), Buffer.concat([Buffer.from("AC1032"), Buffer.alloc(9000, 1)])); return say({ id: "w1", status: "pending" }); }
    if (path.endsWith("/workitems/w1")) return say(++polls < 2 ? { id: "w1", status: "inprogress" } : { id: "w1", status: end, stats: { timeDownloadStarted: "2027-01-01T00:00:00Z", timeFinished: "2027-01-01T00:00:12Z" } }); say({}, 500);
  }); }); await new Promise<void>((k) => server.listen(0, "127.0.0.1", k));
  process.env.APS_BASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`; process.env.APS_CLIENT_ID = "id"; process.env.APS_CLIENT_SECRET = "secret";
});
afterAll(() => { server.close(); for (const k of ["APS_BASE_URL", "APS_CLIENT_ID", "APS_CLIENT_SECRET"]) delete process.env[k]; });

describe("DWG through AutoCAD", () => {
  it("reports a wrong key plainly, then recovers", async () => { refuse = true; const r = await toDwg(file, 5); refuse = false; expect(r.ok ? "" : r.why).toMatch(/key isn’t working/); });
  it("sends only checked Arqzen drawings", () => { expect(ours(file)).toBe(true); expect(ours("0\nSECTION\n0\nEOF")).toBe(false); expect(ours(tampered)).toBe(false); });
  it("picks the newest AutoCAD", () => { expect(newest(["Autodesk.AutoCAD+24_3", "Autodesk.AutoCAD+25_1", "Autodesk.AutoCAD+25", "Autodesk.AutoCAD+26!RCTEST", "Autodesk.Revit+2027"])).toBe("Autodesk.AutoCAD+25_1"); expect(newest([])).toBeUndefined(); });
  it("uploads the exact drawing, waits, and returns the DWG", async () => {
    seen.length = 0; const r = await toDwg(file, 5); expect(r.ok && isDwg(r.data)).toBe(true); expect(r.ok && r.seconds).toBe(12); expect([...store.entries()].find(([k]) => k.endsWith(".dxf"))![1].toString()).toBe(file);
    const w = JSON.parse(seen.find((q) => q.path.endsWith("/workitems"))!.body); expect(w.activityId).toMatch(/^owner\.ArqzenDwg_25_1_\w+\+live$/); expect(w.arguments.Result.verb).toBe("put"); expect(seen.find((q) => q.path.startsWith("/s3/"))!.auth).toBeUndefined();
    const a = JSON.parse(seen.find((q) => q.path.endsWith("/activities"))!.body); expect(a.settings.script).toBe(SCRIPT); expect(a.engine).toBe("Autodesk.AutoCAD+25_1");
  });
  it("reuses a drawing made today", async () => { seen.length = 0; const r = await toDwg(file, 5); expect(r.ok && r.seconds).toBe(0); expect(seen.some((q) => q.path.endsWith("/workitems"))).toBe(false); });
  it("says so when AutoCAD fails, and never passes on a bad file", async () => { end = "failedInstructions"; const r = await toDwg(`${file}\n`, 5); expect(r.ok).toBe(false); store.set([...store.keys()].find((k) => k.endsWith(".dwg"))!, Buffer.from("not a drawing")); expect(isDwg(Buffer.from("not a drawing"))).toBe(false); end = "success"; });
  it("rounds the price up, so nobody pays more than they were told", () => expect(dwgPrice(1.171)).toEqual({ from: 36, to: 71, most: 118 }));
  it("charges a new drawing by time, a repeat not at all, and stops when the wallet is too low", async () => {
    const led: { name: string; body: Record<string, unknown> }[] = [], real = globalThis.fetch; let low = false; for (const [k, v] of Object.entries({ NODE_ENV: "production", ARQZEN_LEDGER_SECRET: "s", NEXT_PUBLIC_SUPABASE_URL: "http://db.test" })) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", async (u: string, o: RequestInit) => { if (!String(u).startsWith("http://db.test")) return real(u, o); if (String(u).endsWith("/user")) return Response.json({ id: "ann" }); const name = String(u).split("/").pop()!; led.push({ name, body: JSON.parse(String(o.body)) }); return Response.json(name === "ng_ai_begin" ? (low ? { ok: false, balance: 5, need: 117.11 } : { ok: true }) : {}); });
    const ask = (d: string, token = "t".repeat(30), agreed = true) => POST(new Request("http://x/api/dwg", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ design: "10000000-0000-4000-8000-000000000001", name: "Oak bed", agreed, dxf: d }) })), fresh = `${file}\n\n`;
    expect((await ask(fresh, "")).status).toBe(401); expect((await ask(fresh, undefined, false)).status).toBe(428); expect(led).toHaveLength(0); low = true; const poor = await ask(fresh); expect(poor.status).toBe(402); expect((await poor.json()).error).toMatch(/₹117.11.*DXF for free/); expect(led.map((l) => l.name)).toEqual(["ng_ai_begin"]); low = false; led.length = 0;
    const r = await ask(fresh); expect(r.status).toBe(200); expect(isDwg(new Uint8Array(await r.arrayBuffer()))).toBe(true); expect(led[0].body).toMatchObject({ p_kind: "dwg", p_hold_usd: 100 * 3 / 720 }); expect(led[1].body).toMatchObject({ p_good: true, p_name: "Oak bed", p_calls: [{ provider: "Autodesk", model: "autocad-automation", seconds: 12, input: 0 }] });
    led.length = 0; expect((await ask(fresh)).status).toBe(200); expect(led).toHaveLength(0); vi.unstubAllGlobals(); vi.unstubAllEnvs();
  }, 20000);
  it("reads AI colours with or without the #", () => { expect(hexTest([" #E6DFD3", "9EB0B8", "#abcdef", "teal"])).toEqual(["#E6DFD3", "#9EB0B8", "#ABCDEF", "#B9A88F"]); });
});

// DWG files. AutoCAD itself, run by Autodesk Platform Services, opens Arqzen's checked drawing and saves it as a DWG.
// Off until APS_CLIENT_ID and APS_CLIENT_SECRET are set. A drawing that was made in the last day is reused.
import { LONGEST } from "./dwg-price";
import { createHash } from "node:crypto";
import { readBack } from "./cad";

const env = process.env, API = () => env.APS_BASE_URL ?? "https://developer.api.autodesk.com", DA = () => `${API()}/da/us-east/v3`, OSS = () => `${API()}/oss/v2/buckets`;
export const dwgOn = () => !!(env.APS_CLIENT_ID && env.APS_CLIENT_SECRET);
export type Dwg = { ok: true; data: Uint8Array; seconds: number } | { ok: false; status: number; why: string; /** Time Autodesk still charges for. */ seconds: number };
/** Dollars set aside before AutoCAD starts: the longest it may take, at $3 for 12 minutes. */
export const DWG_HOLD = (LONGEST * 3) / 720, DWG_MODEL = "autocad-automation";
class Trouble extends Error { constructor(readonly step: string, readonly status: number) { super(`${step} ${status}`); } }

/** Only drawings Arqzen made, with every dimension matching its lines, are sent. */
export const ours = (dxf: string): boolean => { if (!dxf.includes("A-TITLEBLOCK") || !dxf.includes("ARQZEN") || !dxf.trimEnd().endsWith("EOF")) return false; const r = readBack(dxf); return r.count > 0 && r.wrong === 0; };
/** Every DWG starts with its version: AC1032 is AutoCAD 2018 and later. */
export const isDwg = (b: Uint8Array) => b.length > 5000 && /^AC10\d\d$/.test(String.fromCharCode(...b.slice(0, 6)));

let token: { value: string; until: number } | null = null, ready: Promise<{ bucket: string; activity: string }> | null = null;
async function auth(): Promise<string> {
  if (token && token.until > Date.now() + 660_000) return token.value;
  const r = await fetch(`${API()}/authentication/v2/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", Authorization: `Basic ${Buffer.from(`${env.APS_CLIENT_ID}:${env.APS_CLIENT_SECRET}`).toString("base64")}` }, body: new URLSearchParams({ grant_type: "client_credentials", scope: "code:all data:read data:write data:create bucket:create bucket:read" }), signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Trouble("sign-in", r.status); const j = (await r.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, until: Date.now() + j.expires_in * 1000 }; return j.access_token;
}
async function call<T>(step: string, method: string, url: string, body?: unknown, fine: number[] = []): Promise<{ status: number; json: T }> {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${await auth()}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  if (!r.ok && !fine.includes(r.status)) throw new Trouble(step, r.status); return { status: r.status, json: (await r.json().catch(() => null)) as T };
}

/** The newest AutoCAD Autodesk offers, such as Autodesk.AutoCAD+25_1. */
export const newest = (ids: string[]) => ids.flatMap((id) => { const m = /^Autodesk\.AutoCAD\+(\d+)(?:_(\d+))?$/.exec(id); return m ? [{ id, v: Number(m[1]) * 100 + Number(m[2] ?? 0) }] : []; }).sort((a, b) => b.v - a.v)[0]?.id;
export const SCRIPT = ["_.FILEDIA", "0", "_.AUDIT", "_Y", "_.ZOOM", "_E", "_.SAVEAS", "2018", "drawing.dwg", ""].join("\n");
/** The storage and the AutoCAD job are set up once in the account, then reused. */
async function setup() {
  const bucket = `arqzen-dwg-${createHash("sha256").update(env.APS_CLIENT_ID!).digest("hex").slice(0, 20)}`; await call("storage", "POST", OSS(), { bucketKey: bucket, policyKey: "transient" }, [409]);
  const owner = String((await call<unknown>("account", "GET", `${DA()}/forgeapps/me`)).json), ids: string[] = []; let page = "";
  do { const r = (await call<{ data?: string[]; paginationToken?: string }>("engines", "GET", `${DA()}/engines${page ? `?page=${encodeURIComponent(page)}` : ""}`)).json; ids.push(...(r.data ?? [])); page = r.paginationToken ?? ""; } while (page && ids.length < 1000);
  const engine = newest(ids); if (!engine) throw new Trouble("engine", 404); const id = `ArqzenDwg_${engine.split("+")[1]}_${createHash("sha256").update(SCRIPT).digest("hex").slice(0, 8)}`;
  await call("job", "POST", `${DA()}/activities`, { id, engine, commandLine: ['$(engine.path)\\accoreconsole.exe /i "$(args[Drawing].path)" /s "$(settings[script].path)"'], parameters: { Drawing: { verb: "get", localName: "drawing.dxf", required: true }, Result: { verb: "put", localName: "drawing.dwg", required: true } }, settings: { script: SCRIPT }, description: "Saves an Arqzen drawing as DWG" }, [409]);
  await call("job name", "POST", `${DA()}/activities/${id}/aliases`, { id: "live", version: 1 }, [409]); return { bucket, activity: `${owner}.${id}+live` };
}

const fetched = async (bucket: string, key: string): Promise<Uint8Array | null> => {
  const r = await call<{ url?: string; status?: string }>("result", "GET", `${OSS()}/${bucket}/objects/${key}/signeds3download`, undefined, [404]); if (r.status === 404 || !r.json?.url) return null;
  const f = await fetch(r.json.url, { signal: AbortSignal.timeout(60_000) }); if (!f.ok) throw new Trouble("result", f.status); return new Uint8Array(await f.arrayBuffer());
};
/** The DWG of a drawing made in the last day, or null. It costs nothing to fetch again. */
export async function madeBefore(dxf: string): Promise<Uint8Array | null> {
  try { const { bucket } = await (ready ??= setup().catch((e) => { ready = null; throw e; })), b = await fetched(bucket, `${createHash("sha256").update(dxf).digest("hex")}.dwg`); return b && isDwg(b) ? b : null; } catch { return null; }
}
type Work = { id: string; status: string; stats?: { timeDownloadStarted?: string; timeInstructionsStarted?: string; timeFinished?: string } };
export async function toDwg(dxf: string, wait = 3000): Promise<Dwg> {
  let seconds = 0;
  try {
    const key = createHash("sha256").update(dxf).digest("hex"), { bucket, activity } = await (ready ??= setup().catch((e) => { ready = null; throw e; })), have = await fetched(bucket, `${key}.dwg`); if (have && isDwg(have)) return { ok: true, data: have, seconds: 0 };
    const at = `${OSS()}/${bucket}/objects/${key}.dxf/signeds3upload`, up = (await call<{ uploadKey: string; urls: string[] }>("upload", "GET", `${at}?minutesExpiration=10`)).json, put = await fetch(up.urls[0], { method: "PUT", body: dxf, signal: AbortSignal.timeout(60_000) }); if (!put.ok) throw new Trouble("upload", put.status);
    await call("upload", "POST", at, { uploadKey: up.uploadKey });
    const urn = (ext: string) => `urn:adsk.objects:os.object:${bucket}/${key}.${ext}`, headers = { Authorization: `Bearer ${await auth()}` };
    let w = (await call<Work>("start", "POST", `${DA()}/workitems`, { activityId: activity, limitProcessingTimeSec: LONGEST, arguments: { Drawing: { url: urn("dxf"), verb: "get", headers }, Result: { url: urn("dwg"), verb: "put", headers } } })).json;
    for (const t0 = Date.now(); w.status === "pending" || w.status === "inprogress"; ) { if (Date.now() - t0 > 220_000) return { ok: false, status: 504, why: "AutoCAD is busy. Try again in a few minutes.", seconds }; await new Promise((k) => setTimeout(k, wait)); w = (await call<Work>("wait", "GET", `${DA()}/workitems/${w.id}`)).json; }
    const s = w.stats; seconds = s?.timeFinished ? Math.max(0, Math.ceil((Date.parse(s.timeFinished) - Date.parse(s.timeDownloadStarted ?? s.timeInstructionsStarted ?? s.timeFinished)) / 1000)) : 0; console.info("dwg", w.status, `${seconds}s`);
    if (w.status !== "success") return { ok: false, status: 502, why: "AutoCAD couldn’t save this drawing. Use the DXF for now.", seconds };
    const data = await fetched(bucket, `${key}.dwg`); return data && isDwg(data) ? { ok: true, data, seconds } : { ok: false, status: 502, why: "AutoCAD’s file didn’t pass our check. Use the DXF for now.", seconds };
  } catch (e) {
    const t = e instanceof Trouble ? e : null; console.error("dwg failed", t ? t.message : "no answer"); if (t && [401, 403].includes(t.status)) { token = null; ready = null; }
    return { ok: false, status: t?.status === 429 ? 429 : 502, why: t?.step === "sign-in" ? "The Autodesk key isn’t working." : t?.status === 429 ? "Autodesk’s limit is used up for now. Use the DXF." : "Autodesk didn’t answer. Try again, or use the DXF.", seconds };
  }
}

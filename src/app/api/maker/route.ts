// The product maker's AI. The person never writes a prompt: they add a photo or just talk, and the instructions are
// written here. Every value an AI proposes is checked again by the design engine before it is used.
import { connection } from "next/server";
import { z } from "zod";
import { trimUnderTops } from "@/lib/maker/spec";
import { adopt, adoptPhoto, askSchema, askSystem, askUser, changeSchema, changeSystem, changeUser, fixText, lookSchema, lookSystem, pictureText, type Answer, type Changed, type Looked } from "@/lib/maker/ai";
import { allowed, askAll, askOne, person, picture, pictureOn, services } from "@/lib/maker/ai-server";
import { defaults, make, validate, type Params, type Template } from "@/lib/maker/model";
import { check } from "@/lib/maker/checks";
import { CUSTOM, alter, paramsOf, specOf } from "@/lib/maker/free";
import { assemble } from "@/lib/maker/spec";
import { settle } from "@/lib/maker/speak";
import { templateById, templateFor } from "@/lib/maker/templates";

const params = z.record(z.string().max(40), z.union([z.string().max(90_000), z.number()])), jpeg = z.string().max(3_000_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/), template = z.string().max(20);
const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ask"), template, params, text: z.string().min(1).max(500), before: z.array(z.string().max(500)).max(6) }),
  z.object({ kind: z.literal("look"), photo: jpeg }),
  z.object({ kind: z.literal("fix"), template, params, model: jpeg, photo: jpeg }),
  z.object({ kind: z.literal("picture"), template, params, model: jpeg, photo: jpeg.nullable() }),
]);
const no = (why: string, status: number) => Response.json({ error: why }, { status }), raw = (s: string) => s.slice(s.indexOf(",") + 1);
/** An AI's reading as a design that can be built, or null. It is built once here, so a description that breaks the engine never reaches the person. */
const built = (g: Looked, sofaNow?: Params): { product: string; params: Params } | null => {
  try {
    if (!g || g.found === false) return null;
    if (g.use === "sofa") { const t = templateById("sofa")!, a = adoptPhoto(t, sofaNow ?? defaults(t), { settings: Array.isArray(g.sofa) ? g.sofa : [] }); return a.changed.length || sofaNow ? { product: "sofa", params: a.params } : null; }
    const first = paramsOf(g), neat = first && specOf(first), p = neat ? paramsOf(trimUnderTops(neat)) : null; if (!p) return null; const t = templateFor(CUSTOM, p)!; return settle(t, p).ok ? { product: CUSTOM, params: p } : null;
  } catch { return null; }
};
const known = (t: Template, given: Params) => { const now = defaults(t); for (const [k, v] of Object.entries(given)) { const q = validate(t, k, v); if (q.ok) now[k] = q.value; } return now; };
export async function GET() { await connection(); return Response.json({ ai: services(), picture: pictureOn() }, { headers: { "Cache-Control": "no-store" } }); }

export async function POST(req: Request) {
  if (!services().length) return no("AI is off", 503);
  const id = await person(req); if (!id) return no("Sign in to use the AI.", 401);
  const got = Body.safeParse(await req.json().catch(() => null)); if (!got.success) return no("Bad request", 400);
  const b = got.data; if (!allowed(req, id)) return no("The AI has had a lot of requests. Try again in a minute.", 429);
  if (b.kind === "look") {
    const all = await askAll<Looked>({ system: lookSystem(), text: "Describe the piece of furniture in this photo so it can be built.", images: [raw(b.photo)], schema: lookSchema(), effort: "high", tokens: 32000, ms: 150_000, signal: req.signal });
    const good = all.flatMap((r) => (r.ok ? [{ ...r.data, by: r.by }] : [])); if (!good.length) return no(all.map((r) => (r.ok ? "" : r.why)).join(" "), 502);
    const answers = good.flatMap((g) => { const a = built(g); return a ? [{ by: g.by, ...a, seen: String(g.seen ?? ""), different: String(g.different ?? "") }] : []; });
    return Response.json({ answers, seen: String(good[0].seen ?? ""), failed: all.flatMap((r) => (r.ok ? [] : [r.why])) });
  }
  const t = templateFor(b.template, b.params); if (!t) return no("Unknown template", 400); const now = known(t, b.params), spec = t.id === CUSTOM ? specOf(now) : null;
  if (b.kind === "fix") {
    const problems = spec ? check(make(t, now)).filter((c) => c.state !== "ok").map((c) => `${c.label}: ${c.detail}`) : [];
    const r = await askOne<Looked>({ system: lookSystem(), text: fixText(now, spec ? JSON.stringify(spec) : null, problems), images: [raw(b.photo), raw(b.model)], schema: lookSchema(), effort: "medium", tokens: 32000, ms: 150_000, signal: req.signal }, true);
    if (!r.ok) return no(r.why, r.status); const a = built(r.data, t.id === "sofa" ? now : undefined); if (!a || a.product !== t.id) return no("The AI gave no answer.", 502);
    return Response.json({ params: a.params, seen: String(r.data.seen ?? ""), different: String(r.data.different ?? "") });
  }
  if (b.kind === "picture") { if (!pictureOn()) return no("Pictures are off", 503); const r = await picture({ text: pictureText(make(t, now), !!b.photo), images: [raw(b.model), ...(b.photo ? [raw(b.photo)] : [])], signal: req.signal }); return r.ok ? Response.json({ image: r.data }) : no(r.why, r.status); }
  if (spec) {
    const w = assemble(String(now.spec), spec), r = await askOne<Changed>({ system: changeSystem(), schema: changeSchema(), effort: "medium", tokens: 16000, ms: 60_000, signal: req.signal, text: changeUser(JSON.stringify(spec), [w.W, w.D, w.H].map(Math.round).join(" × "), now, b.text, b.before) });
    if (!r.ok) return no(r.why, r.status); const c = r.data; if (!c || !Array.isArray(c.put)) return no("The AI gave no answer.", 502);
    let whole = now, why = ""; try { const a = alter(now, c), q = templateFor(CUSTOM, a.params)!, f = settle(q, a.params); if (f.ok) whole = a.params; else why = f.why; if (a.why) why = a.why; } catch { why = "That change couldn’t be built. Try saying it another way."; }
    return Response.json({ whole, reply: why || c.reply, ok: !why, action: c.action, pieces: c.pieces || null });
  }
  const r = await askOne<Answer>({ system: askSystem(t), schema: askSchema(t), effort: "low", tokens: 4000, ms: 20_000, signal: req.signal, text: askUser(t, now, b.text, b.before) });
  if (!r.ok) return no(r.why, r.status); if (!Array.isArray(r.data.settings)) return no("The AI gave no answer.", 502);
  const a = adopt(t, now, r.data.settings), delta = Object.fromEntries(Object.entries(a.params).filter(([k, v]) => now[k] !== v)), stopped = a.problems.length > 0 && !a.changed.length;
  return Response.json({ delta, reply: stopped ? a.problems.join(" ") : [r.data.reply, ...a.problems].join(" ").trim(), ok: !a.problems.length, action: r.data.action, pieces: r.data.pieces });
}

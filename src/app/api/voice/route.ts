// Optional AI fallback for voice. Only runs when ANTHROPIC_API_KEY is set on the server.
// It never edits the plan: it rewrites an unparsed sentence into Arqzen's command grammar,
// and the browser runs that through the same deterministic parser (which still clarifies).
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { person } from "@/lib/maker/ai-server";
import { billed, ledgerOn } from "@/lib/maker/ledger";

const Body = z.object({ text: z.string().min(1).max(400), rooms: z.array(z.string().max(60)).max(60), furniture: z.array(z.string().max(40)).max(60) });

const SYSTEM = `You convert an interior designer's spoken request (English, Hindi or Hinglish) into ONE short English command for a home design app.
Allowed command shapes (combine with commas for several edits):
- paint <room> <colour> | make <room> floor <material> | make <room> <N> feet wider/smaller | make <room> <W> by <L> feet
- move the <item> to the <corner|north wall|...> of <room> | rotate the <item> | remove the <item> | add a <item> to <room>
- add a door between <room> and <room> | add a window to the <side> wall of <room> | add a pendant light to <room>
- <param> <value> e.g. "arms up 20 mm", "nailheads antique brass", "legs cabriole"
- show 3d | show iso | show plan | inspect the <item> | undo | what's the cost
- <N>BHK on a <W> by <D> feet plot, <facing> facing
Use only these rooms: ROOMS. Never invent a size or colour the speaker did not say; if a value is missing, leave it out.
Reply with the command only, or NONE if it is not a design request.`;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY || !ledgerOn()) return Response.json({ command: null, reason: "AI fallback is off" }, { status: 200 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const { text, rooms, furniture } = parsed.data;
  const user = await person(req); if (!user) return Response.json({ command: null, reason: "Sign in to use the AI" });
  const client = new Anthropic();
  return billed({ user, kind: "voice", holdUsd: 0.001 }, async (bill) => { try {
    const t0 = Date.now();
    const res = await client.messages.create({
      // the smallest current model keeps this fallback cheap; it only rewrites one sentence
      model: "claude-haiku-5-5",
      max_tokens: 120,
      system: SYSTEM.replace("ROOMS", rooms.join(", ") || "none") + `\nFurniture present: ${furniture.join(", ") || "none"}.`,
      messages: [{ role: "user", content: text }],
    });
    bill.push({ provider: "Claude", model: res.model, ok: true, input: res.usage.input_tokens, cached: 0, output: res.usage.output_tokens, image: 0, ms: Date.now() - t0 });
    const out = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ").trim().split("\n")[0];
    const none = !out || /^none$/i.test(out); return { res: Response.json({ command: none ? null : out.slice(0, 300) }), good: !none };
  } catch (e) {
    return { res: Response.json({ command: null, reason: e instanceof Anthropic.APIError ? `AI error ${e.status}` : "AI unavailable" }), good: false };
  } });
}

// Gemini, kept switched off. Nightingale calls it only when both of these are set on the server:
//   GEMINI_API_KEY  – added by the owner in the hosting settings (never committed, never read from the database)
//   USE_GEMINI=1    – turned on only when the owner says to use it
// Nothing in the app calls askGemini yet; a feature that wants it must check geminiOn() first.
import "server-only";

export function geminiOn(): boolean {
  return process.env.USE_GEMINI === "1" && !!process.env.GEMINI_API_KEY;
}

/** One text answer from Gemini, or null when it is off or fails. */
export async function askGemini(prompt: string, opts: { model?: string; maxTokens?: number } = {}): Promise<string | null> {
  if (!geminiOn()) return null;
  const model = opts.model ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: opts.maxTokens ?? 512 } }),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || null;
  } catch {
    return null;
  }
}

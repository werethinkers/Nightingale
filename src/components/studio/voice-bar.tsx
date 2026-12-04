"use client";
import * as React from "react";
import { Mic, MicOff, Send, Undo2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseCommand, type ParseResult } from "@/lib/voice";
import { useStudio } from "@/lib/store";
import { cn } from "@/lib/utils";

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;
const getSR = (): SR | null =>
  typeof window === "undefined" ? null : (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;

const EXAMPLES = [
  "Paint the living room sage green",
  "Make the master bedroom floor walnut",
  "Add a wardrobe to bedroom 3",
  "Kitchen ki deewar terracotta kar do",
  "Make the kitchen 12 feet 6 inches wide",
  "What's the total cost?",
  "Show 3D",
];

/** Turn a clarification choice back into a full command. Room names replace the vague word; values are appended. */
function fillOption(heard: string, option: string, isRoom: boolean) {
  if (!isRoom) return `${heard} ${option}`;
  const re = /\b(bedrooms?|toilets?|bathroom|room|it|this)\b/i;
  return re.test(heard) ? heard.replace(re, option) : `${heard} in ${option}`;
}

export function VoiceBar() {
  const { plan, apply } = useStudio();
  const [listening, setListening] = React.useState(false);
  const [interim, setInterim] = React.useState("");
  const [text, setText] = React.useState("");
  const [lang, setLang] = React.useState<"en-IN" | "hi-IN">("en-IN");
  const [speak, setSpeak] = React.useState(true);
  const [result, setResult] = React.useState<(ParseResult & { reply?: string }) | null>(null);
  const [supported, setSupported] = React.useState(true);
  const recRef = React.useRef<SR>(null);

  React.useEffect(() => setSupported(!!getSR()), []);

  const say = React.useCallback((msg: string) => {
    if (!speak || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg); u.lang = lang; u.rate = 1.05;
    window.speechSynthesis.speak(u);
  }, [speak, lang]);

  const run = React.useCallback((command: string) => {
    const st = useStudio.getState();
    const r = parseCommand(command, { plan: st.plan, selectedRoomId: st.selectedId && st.plan.rooms.some((x) => x.id === st.selectedId) ? st.selectedId : null, lastRoomIds: st.lastRoomIds });
    if (r.ok) {
      const { spoken } = apply(r.actions);
      setResult({ ...r, reply: spoken });
      say(spoken);
    } else {
      setResult(r);
      say(r.clarify);
    }
    setText("");
  }, [apply, say]);

  const toggle = () => {
    const SRc = getSR();
    if (!SRc) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SRc();
    rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
    rec.onresult = (e: any) => {
      let fin = "", inter = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          // pick the first alternative that parses cleanly; else the top one (precision over guessing)
          const alts: string[] = Array.from({ length: res.length }, (_, k) => res[k].transcript);
          const st = useStudio.getState();
          fin = alts.find((a) => parseCommand(a, { plan: st.plan, selectedRoomId: st.selectedId, lastRoomIds: st.lastRoomIds }).ok) ?? alts[0];
        } else inter += res[0].transcript;
      }
      setInterim(inter);
      if (fin) { setInterim(""); run(fin); }
    };
    rec.onerror = (e: any) => { setListening(false); setResult({ ok: false, clarify: e.error === "not-allowed" ? "Microphone permission was blocked. Allow it in the browser bar, or type the command." : `Mic error: ${e.error}`, heard: "" }); };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start(); setListening(true);
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() === "m" && !["INPUT", "TEXTAREA"].includes(t.tagName) && !e.metaKey && !e.ctrlKey) toggle();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-border bg-card/90 p-3 shadow-2xl backdrop-blur-xl" data-testid="voice-bar">
      <div className="flex items-center gap-2">
        <Button
          size="icon"
          onClick={toggle}
          disabled={!supported}
          aria-label={listening ? "Stop listening" : "Start voice command"}
          title={supported ? "Voice command (M)" : "This browser has no speech recognition. Use Chrome or Edge, or type."}
          className={cn("size-11 shrink-0 rounded-full", listening ? "bg-pink-500 hover:bg-pink-500/90 animate-pulse" : "")}
        >
          {listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </Button>
        <form className="flex flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run(text); }}>
          <Input
            data-testid="voice-input"
            value={listening ? interim || "Listening…" : text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Speak or type: “paint the kitchen sage green”"
            className="h-11 rounded-full px-4"
            readOnly={listening}
          />
          <Button type="submit" size="icon" variant="secondary" className="size-11 shrink-0 rounded-full" aria-label="Run command"><Send /></Button>
        </form>
        <select value={lang} onChange={(e) => setLang(e.target.value as "en-IN" | "hi-IN")} className="h-11 rounded-full border border-border bg-background px-3 text-xs" aria-label="Voice language">
          <option value="en-IN">English</option>
          <option value="hi-IN">हिंदी</option>
        </select>
        <Button size="icon" variant="ghost" onClick={() => setSpeak((s) => !s)} aria-label={speak ? "Mute replies" : "Speak replies"} className="shrink-0">{speak ? <Volume2 /> : <VolumeX />}</Button>
      </div>

      {result && (
        <div className="mt-3 space-y-2 px-1 text-sm" data-testid="voice-result" aria-live="polite">
          {result.heard && <p className="text-muted-foreground">Heard: <span className="text-foreground">“{result.heard}”</span></p>}
          {result.ok ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {result.chips.map((c) => (
                  <code key={c} className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-xs text-accent">{c}</code>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-300">
                <span>✓ {result.reply}</span>
                <Button size="sm" variant="outline" onClick={() => { useStudio.getState().undo(); setResult(null); }}><Undo2 /> Undo</Button>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
              <p>{result.clarify}</p>
              {result.options && result.options.length <= 8 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.options.map((o) => (
                    <button key={o} className="rounded-full border border-amber-400/40 px-2.5 py-0.5 text-xs hover:bg-amber-400/10"
                      onClick={() => run(fillOption(result.heard, o, plan.rooms.some((r) => r.name === o)))}>
                      {o}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {!result && (
        <div className="mt-2 flex flex-wrap gap-1.5 px-1">
          {EXAMPLES.slice(0, 4).map((e) => (
            <button key={e} onClick={() => run(e)} className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{e}</button>
          ))}
        </div>
      )}
      {!supported && <p className="mt-2 px-1 text-xs text-muted-foreground">Voice input needs Chrome or Edge. Typing works everywhere, and both are free.</p>}
    </div>
  );
}

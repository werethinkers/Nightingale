"use client";
// Voice UI (blueprint "Voice UI"): pink mic, hold Space to talk, live waveform, transcript with
// edit chips, several edits per sentence, clarify instead of guess, spoken confirmation, one undo
// per command, and the downstream-updates panel. English, Hindi and Hinglish.
import * as React from "react";
import { Mic, Send, Undo2, Volume2, VolumeX, Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseCommand, EXAMPLES, type ParseResult } from "@/lib/voice";
import { useStudio } from "@/lib/store";
import { formatINR } from "@/lib/cost";
import { cn } from "@/lib/utils";

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;
const getSR = (): SR | null =>
  typeof window === "undefined" ? null : (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;

const ctxOf = () => {
  const st = useStudio.getState();
  return { plan: st.plan, selectedId: st.selectedId, lastRoomIds: st.lastRoomIds, lastFurnitureIds: st.lastFurnitureIds };
};

/** Live mic level bars from an AnalyserNode. */
function Waveform({ stream }: { stream: MediaStream | null }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    if (!stream || !ref.current) return;
    const ac = new AudioContext();
    const an = ac.createAnalyser(); an.fftSize = 64;
    ac.createMediaStreamSource(stream).connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    const g = ref.current.getContext("2d")!;
    let raf = 0;
    const draw = () => {
      an.getByteFrequencyData(data);
      const { width: W, height: H } = g.canvas;
      g.clearRect(0, 0, W, H);
      const n = 24, bw = W / n;
      for (let i = 0; i < n; i++) {
        const v = data[i + 2] / 255, h = Math.max(2, v * H);
        g.fillStyle = `hsl(330 90% ${55 + v * 20}%)`;
        g.fillRect(i * bw + 1, (H - h) / 2, bw - 2, h);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); ac.close(); };
  }, [stream]);
  return <canvas ref={ref} width={160} height={32} className="h-8 w-40" aria-hidden />;
}

type Shown = (ParseResult & { reply?: string; fromAi?: boolean }) | null;

export function VoiceBar() {
  const lastChange = useStudio((s) => s.lastChange);
  const [listening, setListening] = React.useState(false);
  const [interim, setInterim] = React.useState("");
  const [text, setText] = React.useState("");
  const [lang, setLang] = React.useState<"en-IN" | "hi-IN">("en-IN");
  const [speak, setSpeak] = React.useState(true);
  const [result, setResult] = React.useState<Shown>(null);
  const [supported, setSupported] = React.useState(true);
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  const [showDown, setShowDown] = React.useState(false);
  const [thinking, setThinking] = React.useState(false);
  const recRef = React.useRef<SR>(null);
  const holdRef = React.useRef(false);
  const commitRef = React.useRef<(() => void) | null>(null);
  const [heardNow, setHeardNow] = React.useState<string | null>(null);

  React.useEffect(() => setSupported(!!getSR()), []);

  const say = React.useCallback((msg: string) => {
    if (!speak || typeof window === "undefined" || !window.speechSynthesis || !msg) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg); u.lang = lang; u.rate = 1.05;
    window.speechSynthesis.speak(u);
  }, [speak, lang]);

  // The last question we asked, so a short spoken answer ("north wall", "the sofa") finishes it.
  const pendingRef = React.useRef<{ heard: string; options: { label: string; command: string }[] } | null>(null);

  const run = React.useCallback(async (command: string, alts: string[][] = []) => {
    setText("");
    const ctx = ctxOf();
    let r = parseCommand(command, ctx);
    // 1. an answer to the question we just asked: match an option by its label, or finish the sentence
    const pend = pendingRef.current;
    if (!r.ok && pend) {
      const said = command.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim();
      const hit = pend.options.find((o) => { const l = o.label.toLowerCase(); return said === l || said.includes(l) || (said.length > 2 && l.includes(said)); });
      if (hit) r = { ...parseCommand(hit.command, ctx), heard: `${pend.heard} → ${command}` };
      // a fresh command ("move the…") is never glued onto an older question
      else if (said.split(" ").length <= 5 && !/^(please )?(move|add|paint|make|rotate|turn|remove|delete|set|change|show|split|put|place|undo|redo|open|select)\b/.test(said)) {
        const joined = parseCommand(`${pend.heard} ${command}`, ctx);
        if (joined.ok || (joined.options?.length ?? 0) > 0) r = joined;
      }
    }
    // 2. other things the recogniser thought it heard (only now, once, never on every partial result)
    if (!r.ok && alts.length) {
      for (let i = 0; i < alts.length && !r.ok; i++) for (const a of alts[i].slice(1)) {
        const tryText = alts.map((seg, j) => (j === i ? a : seg[0])).join(" ");
        const r2 = parseCommand(tryText, ctx); if (r2.ok) { r = r2; break; }
      }
    }
    if (r.ok) {
      pendingRef.current = null;
      const spoken = useStudio.getState().runVoice(r);
      setResult({ ...r, reply: spoken });
      say(spoken);
      return;
    }
    pendingRef.current = r.options?.length ? { heard: r.heard ?? command, options: r.options } : null;
    setResult(r);
    say(r.clarify);
    // 3. Nothing understood at all: ask the optional AI helper in the background to reword it into
    // the command grammar. It never blocks and never edits by itself: its reading is offered first.
    if (!r.options?.length || /didn't catch the whole/.test(r.clarify)) {
      const asked = command;
      setThinking(true);
      try {
        const st = useStudio.getState();
        const res = await fetch("/api/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: command, rooms: st.plan.rooms.map((x) => x.name), furniture: [...new Set(st.plan.furniture.map((f) => f.kind))] }) });
        const j = res.ok ? await res.json() : null;
        if (j?.command && j.command !== asked) {
          const r2 = parseCommand(j.command, ctxOf());
          if (r2.ok || r2.options?.length) {
            const options = [{ label: `“${j.command}”`, command: j.command }, ...(r.options ?? [])];
            setResult((cur) => (cur && !cur.ok && cur.heard === r.heard ? { ...cur, clarify: "Did you mean:", options, fromAi: true } : cur));
            pendingRef.current = { heard: asked, options };
          }
        }
      } catch { /* offline or no key: keep the options we showed */ }
      setThinking(false);
    }
  }, [say]);

  const start = React.useCallback(() => {
    const SRc = getSR();
    if (!SRc || recRef.current) return;
    window.speechSynthesis?.cancel(); // don't talk over the person
    const rec = new SRc();
    // Always continuous: a pause mid-sentence ("move the sofa… to the corner") must not cut it off.
    // We commit after a short silence instead, or when Space is released.
    rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = true;
    const finals: string[][] = [];
    let interimText = "", timer: ReturnType<typeof setTimeout> | undefined, done = false;
    const commit = () => {
      if (done) return; done = true; clearTimeout(timer);
      const textNow = [...finals.map((a) => a[0]), interimText].join(" ").replace(/\s+/g, " ").trim();
      try { rec.stop(); } catch { /* already stopped */ }
      if (textNow) { setInterim(textNow); setHeardNow(textNow); setTimeout(() => run(textNow, interimText ? [] : finals), 0); }
    };
    commitRef.current = commit;
    rec.onresult = (e: any) => {
      interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals.push(Array.from({ length: res.length }, (_, k) => String(res[k].transcript).trim()));
        else interimText += res[0].transcript;
      }
      setInterim([...finals.map((a) => a[0]), interimText].join(" ").trim());
      clearTimeout(timer);
      if (!holdRef.current) timer = setTimeout(commit, interimText ? 1600 : 1100); // silence = done
    };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      setResult({ ok: false, clarify: e.error === "not-allowed" ? "Microphone permission was blocked. Allow it in the browser bar, or type the command." : `Microphone error: ${e.error}. You can type the command instead.` } as Shown);
    };
    rec.onend = () => {
      recRef.current = null; commitRef.current = null; setListening(false);
      setStream((st) => { st?.getTracks().forEach((t) => t.stop()); return null; });
      if (!done) commit();
      setTimeout(() => setInterim(""), 0);
    };
    recRef.current = rec;
    setHeardNow(null);
    rec.start(); setListening(true);
    navigator.mediaDevices?.getUserMedia?.({ audio: true }).then(setStream).catch(() => {});
  }, [lang, run]);
  const stop = React.useCallback(() => { if (commitRef.current) commitRef.current(); else recRef.current?.stop(); }, []);

  // Space = push-to-talk (hold), M = toggle
  React.useEffect(() => {
    const typing = (t: EventTarget | null) => ["INPUT", "TEXTAREA", "SELECT"].includes((t as HTMLElement)?.tagName) || (t as HTMLElement)?.isContentEditable;
    const down = (e: KeyboardEvent) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey) return;
      if (e.code === "Space") { e.preventDefault(); if (!e.repeat && !holdRef.current) { holdRef.current = true; start(); } }
      else if (e.key.toLowerCase() === "m" && !e.repeat) { if (recRef.current) stop(); else start(); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space" && holdRef.current) { holdRef.current = false; stop(); } };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [start, stop]);

  const delta = lastChange ? lastChange.costAfter - lastChange.costBefore : 0;

  return (
    <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-border bg-card/90 p-3 shadow-2xl backdrop-blur-xl" data-testid="voice-bar">
      <div className="flex items-center gap-2">
        <button
          onPointerDown={(e) => { e.preventDefault(); if (listening) stop(); else start(); }}
          disabled={!supported}
          aria-label={listening ? "Stop listening" : "Start voice command"}
          title={supported ? "Click, press M, or hold Space to talk" : "This browser has no speech recognition. Use Chrome or Edge, or type."}
          className={cn("relative grid size-12 shrink-0 place-items-center rounded-full bg-pink-500 text-white shadow-lg shadow-pink-500/30 transition hover:bg-pink-400 disabled:opacity-40", listening && "ring-4 ring-pink-500/40")}
          data-testid="mic"
        >
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-pink-500/40" />}
          <Mic className="relative size-5" />
        </button>
        {listening ? (
          <div className="flex h-11 flex-1 items-center gap-3 rounded-full border border-pink-500/40 bg-background px-4">
            <Waveform stream={stream} />
            <span className={cn("truncate text-sm", interim ? "text-foreground" : "text-muted-foreground")} data-testid="voice-interim">{interim || (lang === "hi-IN" ? "सुन रहा हूँ… रुकें तो मैं समझ लूँगा" : "Listening… pause when you're done")}</span>
          </div>
        ) : (
          <form className="flex flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run(text); }}>
            <Input data-testid="voice-input" value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Speak or type: “sofa to the corner”" className="h-11 rounded-full px-4" />
            <Button type="submit" size="icon" variant="secondary" className="size-11 shrink-0 rounded-full" aria-label="Run command" disabled={thinking}><Send /></Button>
          </form>
        )}
        <select value={lang} onChange={(e) => setLang(e.target.value as "en-IN" | "hi-IN")} className="hidden h-11 rounded-full border border-border bg-background px-3 text-xs sm:block" aria-label="Voice language">
          <option value="en-IN">English</option>
          <option value="hi-IN">हिंदी / Hinglish</option>
        </select>
        <Button size="icon" variant="ghost" onClick={() => setSpeak((s) => !s)} aria-label={speak ? "Mute replies" : "Speak replies"} className="hidden shrink-0 sm:inline-flex">{speak ? <Volume2 /> : <VolumeX />}</Button>
      </div>

      {thinking && <p className="mt-2 px-1 text-xs text-muted-foreground ng-fade"><Sparkles className="mr-1 inline size-3 animate-pulse" />Working out “{heardNow ?? "that"}”…</p>}

      {result && (
        <div key={result.heard ?? (result.ok ? "" : result.clarify)} className="mt-3 space-y-2 px-1 text-sm ng-rise" data-testid="voice-result" aria-live="polite">
          {result.heard && <p className="text-muted-foreground">Heard: <span className="text-foreground">“{result.heard}”</span>{"fromAi" in result && result.fromAi && <span className="ml-1 text-[10px] uppercase text-pink-300">AI-reworded</span>}</p>}
          {result.ok ? (
            <>
              <div className="flex flex-wrap gap-1.5" data-testid="voice-chips">
                {result.chips.map((c, i) => <code key={i} className="rounded-md border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 font-mono text-xs text-pink-200">{c}</code>)}
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-300">
                <span data-testid="voice-reply">✓ {result.reply}</span>
                <Button size="sm" variant="outline" onClick={() => { useStudio.getState().undo(); setResult(null); say("Undone."); }}><Undo2 /> Undo</Button>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200" data-testid="voice-clarify">
              <p>{result.clarify}</p>
              {!!result.options?.length && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.options.slice(0, 10).map((o) => (
                    <button key={o.command} className="rounded-full border border-amber-400/40 px-2.5 py-0.5 text-xs hover:bg-amber-400/10" onClick={() => run(o.command)}>{o.label}</button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {lastChange && (
        <div className="mt-2 px-1 text-xs">
          <button onClick={() => setShowDown((v) => !v)} className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-muted-foreground hover:bg-secondary" data-testid="downstream-toggle">
            <span>Last change: <span className="text-foreground">{lastChange.label}</span>{Math.abs(delta) >= 1 && <span className={cn("ml-2 font-mono", delta > 0 ? "text-amber-300" : "text-emerald-300")}>{delta > 0 ? "+" : "−"}{formatINR(Math.abs(delta))}</span>}</span>
            {showDown ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
          </button>
          {showDown && (
            <ul className="mt-1 space-y-0.5 rounded-lg border border-border p-2 text-muted-foreground" data-testid="downstream">
              <li className="font-medium text-foreground">Updated automatically:</li>
              {lastChange.downstream.map((d) => <li key={d}>· {d}</li>)}
              <li>· Issues: {lastChange.issuesBefore} → {lastChange.issuesAfter} errors · total {formatINR(lastChange.costAfter)}</li>
            </ul>
          )}
        </div>
      )}

      {!result && (
        <div className="mt-2 flex flex-wrap gap-1.5 px-1">
          {EXAMPLES.slice(0, 5).map((e) => (
            <button key={e} onClick={() => run(e)} className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-pink-500/50 hover:text-foreground">{e}</button>
          ))}
        </div>
      )}
      {!supported && <p className="mt-2 px-1 text-xs text-muted-foreground">Voice input needs Chrome or Edge. Typing works everywhere, and both are free.</p>}
    </div>
  );
}

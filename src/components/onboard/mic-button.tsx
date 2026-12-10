"use client";
// Floating "describe it" mic for the wizard. The recognition engine (continuous listening, commit on
// a pause, live waveform) is lifted from this same branch's studio/voice-bar.tsx — it already is the
// "floating auto-hide mic" pattern the product wants — just pointed at mergeVoiceBrief() instead of
// the plan-editing voice parser.
import * as React from "react";
import { Mic, Sparkles } from "lucide-react";
import { mergeVoiceBrief, type WizardAnswers } from "@/lib/wizard";
import { cn } from "@/lib/utils";

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;
const getSR = (): SR | null => (typeof window === "undefined" ? null : (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null);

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
      const n = 20, bw = W / n;
      for (let i = 0; i < n; i++) {
        const v = data[i + 2] / 255, h = Math.max(2, v * H);
        g.fillStyle = `hsl(254 89% ${60 + v * 20}%)`;
        g.fillRect(i * bw + 1, (H - h) / 2, bw - 2, h);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); ac.close(); };
  }, [stream]);
  return <canvas ref={ref} width={140} height={28} className="h-7 w-[140px]" aria-hidden />;
}

export function MicButton({ answers, onHeard }: { answers: WizardAnswers; onHeard: (next: WizardAnswers, understood: string[], missing: string[]) => void }) {
  const [listening, setListening] = React.useState(false);
  const [interim, setInterim] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  const [supported, setSupported] = React.useState(true);
  const [result, setResult] = React.useState<{ understood: string[]; missing: string[] } | null>(null);
  const recRef = React.useRef<SR>(null);
  const commitRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => setSupported(!!getSR()), []);

  const commitText = React.useCallback((text: string) => {
    if (!text.trim()) return;
    const r = mergeVoiceBrief(answers, text);
    setResult({ understood: r.understood, missing: r.missing });
    onHeard(r.answers, r.understood, r.missing);
  }, [answers, onHeard]);

  const start = React.useCallback(() => {
    const SRc = getSR();
    if (!SRc || recRef.current) return;
    const rec = new SRc();
    rec.lang = "en-IN"; rec.interimResults = true; rec.continuous = true;
    const finals: string[] = [];
    let interimText = "", timer: ReturnType<typeof setTimeout> | undefined, done = false;
    const commit = () => {
      if (done) return; done = true; clearTimeout(timer);
      const textNow = [...finals, interimText].join(" ").replace(/\s+/g, " ").trim();
      try { rec.stop(); } catch { /* already stopped */ }
      if (textNow) setTimeout(() => commitText(textNow), 0);
    };
    commitRef.current = commit;
    rec.onresult = (e: any) => {
      interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals.push(String(res[0].transcript).trim()); else interimText += res[0].transcript;
      }
      setInterim([...finals, interimText].join(" ").trim());
      clearTimeout(timer);
      timer = setTimeout(commit, interimText ? 1600 : 1100);
    };
    rec.onerror = () => { setListening(false); };
    rec.onend = () => {
      recRef.current = null; commitRef.current = null; setListening(false);
      setStream((st) => { st?.getTracks().forEach((t) => t.stop()); return null; });
      if (!done) commit();
    };
    recRef.current = rec;
    rec.start(); setListening(true); setResult(null);
    navigator.mediaDevices?.getUserMedia?.({ audio: true }).then(setStream).catch(() => {});
  }, [commitText]);
  const stop = React.useCallback(() => { if (commitRef.current) commitRef.current(); else recRef.current?.stop(); }, []);

  // Auto-collapse the panel 4s after a successful parse.
  React.useEffect(() => {
    if (!result || listening) return;
    const t = setTimeout(() => { setOpen(false); setResult(null); }, 4000);
    return () => clearTimeout(t);
  }, [result, listening]);

  if (!supported) return null;
  const expanded = open || listening || !!result;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-end px-5">
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        {expanded && (
          <div className="w-72 rounded-2xl border border-border bg-card/95 p-3 shadow-2xl backdrop-blur-xl ng-rise">
            {listening ? (
              <div className="flex items-center gap-2 rounded-full border border-primary/40 bg-background px-3 py-1.5">
                <Waveform stream={stream} />
                <span className={cn("truncate text-xs", interim ? "text-foreground" : "text-muted-foreground")}>{interim || "Listening..."}</span>
              </div>
            ) : result ? (
              <div className="space-y-1.5 text-xs">
                <div className="flex flex-wrap gap-1">{result.understood.map((u) => <span key={u} className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">{u}</span>)}</div>
                {!!result.missing.length && <p className="text-amber-500">Didn&apos;t catch: {result.missing.join(", ")}. You can set these on the next screens.</p>}
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Sparkles className="size-3.5 text-primary" />Tap the mic and describe your home in one go — plot size, floors, bedrooms, facing.</p>
            )}
          </div>
        )}
        <button
          onClick={() => { if (listening) stop(); else { setOpen(true); start(); } }}
          aria-label={listening ? "Stop listening" : "Describe your home by voice"}
          className={cn(
            "relative grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 transition-transform hover:scale-105",
            listening && "scale-110 ring-4 ring-primary/30",
          )}>
          {listening && <span className="absolute inset-0 animate-ping rounded-full bg-primary/40" />}
          <Mic className="relative size-5" />
        </button>
      </div>
    </div>
  );
}

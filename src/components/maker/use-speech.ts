"use client";
import * as React from "react";
/* eslint-disable @typescript-eslint/no-explicit-any */
const engine = () => (typeof window === "undefined" ? null : (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null);
export type Lang = "en-IN" | "hi-IN";

/** Keeps listening until switched off. `onWords` gets every partial phrase as it is heard, `final` when it settles. */
export function useSpeech(lang: Lang, onWords: (text: string, final: boolean) => void) {
  const [on, setOn] = React.useState(false), [error, setError] = React.useState<string | null>(null), [supported, setSupported] = React.useState(true);
  const rec = React.useRef<any>(null), want = React.useRef(false), cb = React.useRef(onWords);
  React.useEffect(() => { cb.current = onWords; }); React.useEffect(() => { setSupported(!!engine()); return () => { want.current = false; rec.current?.abort(); }; }, []);
  const stop = React.useCallback(() => { want.current = false; setOn(false); rec.current?.stop(); }, []);
  const start = React.useCallback(() => {
    const E = engine(); if (!E) { setError("Voice needs Chrome, Edge or Safari. You can type your change instead."); return; }
    if (!window.isSecureContext) { setError("The microphone only works on a secure (https) address. You can type your change instead."); return; }
    rec.current?.abort(); const r = new E(); rec.current = r; r.lang = lang; r.continuous = true; r.interimResults = true; want.current = true; let failed = 0;
    r.onstart = () => { setOn(true); setError(null); };
    r.onresult = (e: any) => { failed = 0; let live = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) cb.current(t, true); else live += t; } if (live) cb.current(live, false); };
    r.onerror = (e: any) => { if (e.error === "no-speech" || e.error === "aborted") return; want.current = false; setOn(false); setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "The microphone is blocked. Allow it from the icon beside the web address, then try again." : e.error === "audio-capture" ? "No microphone was found." : "Voice stopped working. Check your internet connection, or type your change."); };
    r.onend = () => { if (want.current && rec.current === r && failed++ < 6) { try { r.start(); return; } catch { /* falls through to off */ } } if (rec.current === r) { want.current = false; setOn(false); } };
    try { r.start(); } catch { setError("Voice could not start. Try again."); }
  }, [lang]);
  React.useEffect(() => { if (want.current) start(); }, [lang, start]);
  return { on, error, supported, start, stop };
}

"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { ArrowRight, ArrowUp, Boxes, Mic, Minus, Plus, Redo2, Ruler, Undo2 } from "lucide-react";
import { MATS, colourName, fmt, qtyOf, sizeText, type Design, type EnumDef, type NumDef, type Params, type Template } from "@/lib/maker/model";
import { sheets, type Meta } from "@/lib/maker/sheets";
import { svg } from "@/lib/maker/render";
import { photographs, shoot } from "./geometry";
import { Mark } from "./bits";
import { useSpeech, type Lang } from "./use-speech";
import type { Look } from "./piece-3d";

const Piece3D = dynamic(() => import("./piece-3d"), { ssr: false, loading: () => <div style={{ display: "grid", placeItems: "center", height: "100%" }} className="muted">Building the 3D model</div> });
const IDEAS: Record<string, string[]> = {
  custom: ["A little taller", "Marble top", "Make it olive green", "10 cm wider"],
  sofa: ["Make it curved", "Add cobalt piping", "Three loose cushions", "Thinner arms", "Make it 7 feet wide"], bed: ["King size", "Taller headboard", "No storage", "Ink blue headboard"], wardrobe: ["Sliding doors", "7 feet high", "Add a shelf", "Sage doors"], tv: ["6 feet wide", "Four drawers", "No panel", "Teak wood"],
  mandir: ["Make it 3 feet wide", "Stepped top", "Sheesham wood", "Taller"], dining: ["Make it 6 feet long", "Marble top", "Straight legs", "Teak wood"], coffee: ["Stone top", "Make it wider", "Lower", "Oak wood"], side: ["Drum base", "Make it 24 inches high", "Olive green", "Wood top"], bedside: ["Three drawers", "Open shelf", "Add 50 mm height", "Terracotta fronts"],
};
export type Reply = { you: string; text: string; ok: boolean } | null;

function Num({ d, v, onSet }: { d: NumDef; v: number; onSet: (n: number) => void }) {
  const [text, setText] = React.useState<string | null>(null), step = d.unit !== "mm" ? (d.unit === "count" ? 1 : 5) : Math.max(d.step, d.size ? 50 : 10), go = () => { if (text !== null && text.trim() && Number(text) !== v) onSet(Number(text)); setText(null); };
  return <div className="mk-num"><button aria-label={`Less ${d.label.toLowerCase()}`} disabled={v <= d.min} onClick={() => onSet(Math.max(d.min, v - step))}><Minus /></button><input aria-label={d.label} inputMode="numeric" value={text ?? fmt(v)} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} onBlur={go} onKeyDown={(e) => { if (e.key === "Enter") go(); if (e.key === "Escape") setText(null); }} /><em>{d.unit === "count" ? "" : d.unit === "deg" ? "°" : d.unit}</em><button aria-label={`More ${d.label.toLowerCase()}`} disabled={v >= d.max} onClick={() => onSet(Math.min(d.max, v + step))}><Plus /></button></div>;
}
function Choice({ d, v, onSet }: { d: EnumDef; v: string; onSet: (s: string) => void }) {
  return <div className="mk-set col"><span>{d.label}{d.options[0].hex && <span className="muted">: {d.options.find((o) => o.v === v)?.label ?? (d.key.startsWith("f-") ? v : colourName(v))}</span>}</span>{d.options[0].hex ? <div className="mk-sw">{v.startsWith("#") && <button title={`From your photo, ${v}`} aria-label={`From your photo, ${v}`} aria-pressed style={{ background: v }} />}{d.options.map((o) => <button key={o.v} title={o.label} aria-label={o.label} aria-pressed={o.v === v} style={{ background: o.hex }} onClick={() => onSet(o.v)} />)}</div> : <div className="mk-row" style={{ gap: 7 }}>{d.options.map((o) => <button key={o.v} className="mk-chip" aria-pressed={o.v === v} onClick={() => onSet(o.v)}>{o.label}</button>)}</div>}</div>;
}

export function DesignStep({ t, design, params, meta, photo, pictures, reply, live, busy, onWords, onSet, look, setLook, explode, setExplode, undo, redo, canUndo, canRedo, onNext }: {
  t: Template; design: Design; params: Params; meta: Meta; photo?: string; pictures: boolean; reply: Reply; live: string; busy: string; onWords: (text: string, final: boolean) => void; onSet: (key: string, v: number | string) => void;
  look: { v: Look; n: number }; setLook: (l: Look) => void; explode: boolean; setExplode: (b: boolean) => void; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean; onNext: () => void;
}) {
  const [view, setView] = React.useState<"3d" | "sheet" | "real">("3d"), [dims, setDims] = React.useState(true), [pick, setPick] = React.useState<number | null>(null), [text, setText] = React.useState(""), [lang, setLang] = React.useState<Lang>("en-IN");
  const mic = useSpeech(lang, onWords), later = React.useDeferredValue(design), part = design.parts.find((p) => p.no === pick);
  const pages = React.useMemo(() => (view === "sheet" ? sheets(later, { ...meta, ...photographs(later) }).map(svg) : []), [later, meta, view]);
  const [real, setReal] = React.useState<{ key: string; src?: string; error?: string; busy?: boolean } | null>(null), key = JSON.stringify(params), realNow = real?.key === key ? real : null;
  const paint = async () => {
    setView("real"); if (realNow?.src || realNow?.busy) return; const model = shoot(design, 0, true)?.src; if (!model) { setReal({ key, error: "This device can’t draw the 3D model for the picture." }); return; } setReal({ key, busy: true });
    try { const r = await fetch("/api/maker", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "picture", template: t.id, params, model, photo: photo ?? null }) }), a = (await r.json()) as { image?: string; error?: string }; setReal({ key, src: a.image, error: a.image ? undefined : a.error ?? "The picture couldn’t be made." }); } catch { setReal({ key, error: "The picture couldn’t be made. Check your connection." }); }
  };
  React.useEffect(() => { const k = (e: KeyboardEvent) => { if (/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return; if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey) { if (mic.on) mic.stop(); else mic.start(); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [mic, undo, redo]);
  const open = t.params.filter((p) => !p.when || p.when(params)), nums = open.filter((p): p is NumDef => p.kind === "num"), row = (d: NumDef) => <div className="mk-set" key={d.key}><span>{d.label}</span><Num d={d} v={Number(params[d.key])} onSet={(n) => onSet(d.key, n)} /></div>;
  const advice = meta.checks.filter((c) => c.state === "advice");
  return (
    <main className="mk-work">
      <section className="mk-stage" aria-label="Your design">
        <div className="mk-bar">
          <div className="mk-seg"><button aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D</button><button aria-pressed={view === "sheet"} onClick={() => setView("sheet")} data-testid="show-sheet">Design sheet</button>{pictures && <button aria-pressed={view === "real"} onClick={paint} data-testid="real">Realistic</button>}</div>
          {view === "3d" && <><div className="mk-seg looks">{(["turn", "front", "side", "top"] as const).map((v) => <button key={v} aria-pressed={look.v === v} onClick={() => setLook(v)}>{{ turn: "Corner", front: "Front", side: "Side", top: "Top" }[v]}</button>)}</div>
            <button className="mk-btn line" aria-pressed={explode} onClick={() => setExplode(!explode)} data-testid="explode" aria-label={explode ? "Put together" : "Show parts"}><Boxes /><span>{explode ? "Put together" : "Show parts"}</span></button>{!explode && <button className="mk-btn line" aria-pressed={dims} onClick={() => setDims(!dims)} aria-label={dims ? "Hide sizes" : "Show sizes"}><Ruler /><span>{dims ? "Hide sizes" : "Show sizes"}</span></button>}</>}
        </div>
        {view === "3d" ? <Piece3D design={design} explode={explode} sizes={dims} look={look} picked={pick} onPick={setPick} /> : view === "real" ? <div className="mk-real">{realNow?.src ? <figure>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={realNow.src} alt={`Realistic picture of the ${design.name.toLowerCase()}`} data-testid="real-img" /><figcaption>Picture made by AI, for the look only. Build from the design sheet and CAD drawing.</figcaption></figure> : realNow?.busy ? <p className="mk-busy" role="status"><i />Making the picture</p> : <div>{realNow?.error && <p className="mk-alert" role="alert">{realNow.error}</p>}<button className="mk-btn dark" style={{ marginTop: 12 }} onClick={paint}>{realNow?.error ? "Try again" : "Make a picture of this version"}</button></div>}</div> : <div className="mk-sheet" tabIndex={0} aria-label="Design sheet pages">{pages.map((p, i) => <div key={i} className="mk-paper" dangerouslySetInnerHTML={{ __html: p }} />)}</div>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && view === "3d" && <div className="mk-inset"><img src={photo} alt="Your photo, for comparison" /></div>}
        {part && view === "3d" && <div className="mk-part" role="status"><b>{part.no}. {part.name}</b><span>{qtyOf(part)} × {sizeText(part)} mm</span><span>{MATS[part.mat].name}{part.look ? `, ${part.look.name.toLowerCase()}` : ""}</span></div>}
      </section>
      <aside className="mk-side">
        <div className="mk-talk">
          <button className={`mk-mic${mic.on ? " on" : ""}`} onClick={mic.on ? mic.stop : mic.start} aria-pressed={mic.on} data-testid="mic"><span className="dot">{mic.on ? <span className="mk-wave"><i /><i /><i /><i /></span> : <Mic />}</span><span><b>{mic.on ? "Listening" : "Say what to change"}</b><span className="sub">{mic.on ? "Changes show as you speak. Tap to stop." : "Tap, then just talk"}</span></span></button>
          <div className="mk-said" aria-live="polite">{mic.error ? <p className="bad">{mic.error}</p> : live ? <p className="you">“{live}”</p> : busy ? <p className="you" data-testid="busy">{busy}</p> : reply ? <><p className="you">“{reply.you}”</p><p className={reply.ok ? "good" : "bad"} data-testid="reply">{reply.text}</p></> : <p className="muted">Try “make it {t.id === "sofa" ? "two metres wide in olive green" : `${t.params.some((p) => p.key === "color") ? "sage green and " : ""}a little taller`}”.</p>}</div>
          <form className="mk-type" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onWords(text, true); setText(""); } }}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type a change" aria-label="Type a change" data-testid="type" /><button aria-label="Apply change" disabled={!text.trim()}><ArrowUp /></button></form>
          <div className="mk-chips">{IDEAS[t.id].map((s) => <button key={s} className="mk-chip" onClick={() => onWords(s, true)}>{s}</button>)}<button className="mk-chip" onClick={() => setLang(lang === "en-IN" ? "hi-IN" : "en-IN")} aria-label={`Speaking ${lang === "en-IN" ? "English" : "Hindi"}. Switch language.`}>{lang === "en-IN" ? "Speak in Hindi" : "Speak in English"}</button></div>
        </div>
        <div className="mk-scroll">
          <h2>{design.name}</h2>{advice.map((c) => <p key={c.id} className="mk-ok advice small" style={{ marginTop: 8 }}><Mark state="advice" /><span>{c.label}: {c.detail}.</span></p>)}
          <div style={{ marginTop: 6 }}>{nums.filter((d) => d.size).map(row)}{open.filter((p): p is EnumDef => p.kind === "enum").map((d) => <Choice key={d.key} d={d} v={String(params[d.key])} onSet={(v) => onSet(d.key, v)} />)}{nums.filter((d) => !d.size).map(row)}</div>
        </div>
        <div className="mk-foot"><button className="mk-btn line quiet" onClick={undo} disabled={!canUndo} aria-label="Undo"><Undo2 /></button><button className="mk-btn line quiet" onClick={redo} disabled={!canRedo} aria-label="Redo"><Redo2 /></button><button className="mk-btn dark grow" onClick={onNext} data-testid="to-cad">CAD drawing<ArrowRight /></button></div>
      </aside>
    </main>
  );
}

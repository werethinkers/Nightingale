"use client";
import * as React from "react";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { TEMPLATES, templateFor } from "@/lib/maker/templates";
import { EXAMPLES } from "@/lib/maker/examples";
import { CUSTOM, paramsOf } from "@/lib/maker/free";
import { readPhoto, type Photo } from "@/lib/maker/photo";
import { Thumb } from "./bits";
import type { Params } from "@/lib/maker/model";
import type { Saved } from "./maker";

const MADE = EXAMPLES.map(([id, s]) => ({ id, name: s.name, seen: s.seen, params: paramsOf(s)! }));

export function PhotoStep({ ai, work, miss, onCancel, photo, setPhoto, onPick, saved, onOpen, onDelete }: { ai: string[]; work: string; miss: string; onCancel: () => void; photo: Photo | null; setPhoto: (p: Photo | null) => void; onPick: (template: string, start?: Params) => void; saved: Saved[]; onOpen: (s: Saved) => void; onDelete: (id: string) => void }) {
  const [over, setOver] = React.useState(false), [busy, setBusy] = React.useState(false), [error, setError] = React.useState<string | null>(null), [browse, setBrowse] = React.useState(false), file = React.useRef<HTMLInputElement>(null), cam = React.useRef<HTMLInputElement>(null);
  const take = React.useCallback(async (f?: Blob | null) => { if (!f) return; setBusy(true); setError(null); try { setPhoto(await readPhoto(f)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }, [setPhoto]);
  React.useEffect(() => { const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((q) => q.type.startsWith("image/")); if (f) take(f); }; window.addEventListener("paste", paste); return () => window.removeEventListener("paste", paste); }, [take]);
  const inputs = <><input ref={file} type="file" accept="image/*" hidden data-testid="photo-file" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} /><input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} /></>;
  const cards = <div className="mk-grid">{!photo && MADE.map((m) => <button key={m.id} className="mk-tpl" onClick={() => onPick(CUSTOM, m.params)} data-testid={`made-${m.id}`}><Thumb id={CUSTOM} params={m.params} /><h3>{m.name}</h3><span>{m.seen}</span></button>)}{TEMPLATES.map((t) => <button key={t.id} className="mk-tpl" onClick={() => onPick(t.id)} data-testid={`tpl-${t.id}`}><Thumb id={t.id} /><h3>{t.name}</h3><span>{t.blurb}</span></button>)}</div>;

  if (photo) return (
    <main className="mk-main">{inputs}
      <div className="mk-photo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <figure><img src={photo.url} alt="The product you want to make" /><button className="mk-btn line" style={{ marginTop: 12 }} onClick={() => file.current?.click()}><ImagePlus />Change photo</button>{error && <p className="mk-alert" role="alert" style={{ marginTop: 12 }}>{error}</p>}</figure>
        {work ? <div role="status" data-testid="working"><h1 style={{ fontSize: "clamp(28px,3.4vw,40px)" }}>Building your piece</h1><p className="mk-busy" style={{ marginTop: 14 }}><i />{work}</p><p className="muted" style={{ marginTop: 10 }}>Nothing for you to do. The 3D model opens by itself, usually in a minute or two.</p><button className="mk-btn line" style={{ marginTop: 18 }} onClick={onCancel}>Pick the product myself</button></div>
        : <div><h1 style={{ fontSize: "clamp(28px,3.4vw,40px)" }}>What is it?</h1>{miss ? <p className="mk-alert" role="alert" style={{ marginTop: 10 }}>{miss}</p> : <p className="muted" style={{ marginTop: 10 }}>{ai.length ? "It opens in the colours of your photo." : "Arqzen can’t see your photo yet, because no AI is connected. Once one is, it builds the exact piece by itself. For now, these standard products open in your photo’s colours."}</p>}{cards}</div>}
      </div>
    </main>
  );
  return (
    <main className="mk-main">{inputs}
      <div className="mk-hero">
        <div><h1>Show us the piece. Get the drawings to build it.</h1><p className="lead">Add a photo, and Arqzen builds the 3D model. Then just say what to change.</p></div>
        <div className={`mk-drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
          <div className="mk-arch"><Thumb id="sofa" /></div>
          <div className="row"><button className="mk-btn terra" disabled={busy} onClick={() => file.current?.click()}><ImagePlus />{busy ? "Opening photo" : "Add a photo"}</button><button className="mk-btn line" disabled={busy} onClick={() => cam.current?.click()}><Camera />Take a photo</button></div>
          <p className="muted small">Drop or paste a picture here too. {ai.length ? `Your photo is sent to ${ai.join(", ").replace(/, ([^,]*)$/, " and $1")} so the AI can read it.` : "It stays on this device."}</p>
          {error && <p className="mk-alert" role="alert">{error}</p>}
        </div>
      </div>
      {saved.length > 0 && <section className="mk-again"><h2>Your designs</h2><p className="muted small">Kept in this browser</p><div className="mk-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", marginTop: 14 }}>{saved.map((s) => { const t = templateFor(s.template, s.params); if (!t) return null; return <div className="mk-saved" key={s.id}><button onClick={() => onOpen(s)}><Thumb id={s.template} params={s.params} /><span><h3>{t.name}</h3><span className="muted small">{["width", "depth", "height"].map((k) => s.params[k]).filter(Boolean).join(" × ")} mm</span></span></button><button className="del" aria-label={`Delete ${t.name}`} onClick={() => onDelete(s.id)}><Trash2 /></button></div>; })}</div></section>}
      <section className="mk-again"><h2>No photo? Ideas to start from</h2>{browse || saved.length === 0 ? cards : <button className="mk-btn line" style={{ marginTop: 14 }} onClick={() => setBrowse(true)}>Show ideas</button>}</section>
    </main>
  );
}

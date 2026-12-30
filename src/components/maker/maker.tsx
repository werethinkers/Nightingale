"use client";
import * as React from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { check } from "@/lib/maker/checks";
import { defaults, make, validate, type Params, type Template } from "@/lib/maker/model";
import { templateById, templateFor } from "@/lib/maker/templates";
import { CUSTOM } from "@/lib/maker/free";
import { hear, say, settle, type Action } from "@/lib/maker/speak";
import type { Photo } from "@/lib/maker/photo";
import { PhotoStep } from "./photo-step";
import { DesignStep, type Reply } from "./design-step";
import { CadStep } from "./cad-step";
import { BoqStep, type Order } from "./boq-step";
import type { Look } from "./piece-3d";
import { askMaker, inr, LOCAL, signOut, useAccount, useDesigns, useWallet } from "./account";

export type Saved = { id: string; at: number; template: string; params: Params; photo?: Photo | null; order: Order };
const ORDER: Order = { pieces: 1, city: "Mumbai", margin: 20, rates: {} };
const newId = () => crypto.randomUUID?.() ?? String(Date.now());
const STEPS = [["photo", "Photo"], ["design", "Design"], ["cad", "CAD drawing"], ["boq", "Quantities"]] as const;
type Step = (typeof STEPS)[number][0];
const PHOTO_CHECK = "Comparing it with your photo";
type Hist = { past: Params[]; now: Params; next: Params[] };

export function Maker() {
  const [step, setStep] = React.useState<Step>("photo"), [photo, setPhoto] = React.useState<Photo | null>(null), [id, setId] = React.useState(""), [tid, setTid] = React.useState<string | null>(null), [hist, setHist] = React.useState<Hist>({ past: [], now: {}, next: [] });
  const [preview, setPreview] = React.useState<Params | null>(null), [live, setLive] = React.useState(""), [reply, setReply] = React.useState<Reply>(null), [order, setOrder] = React.useState<Order>(ORDER), me = useAccount(), { list, state: keeping, keep, remove, fetchOne, flush } = useDesigns(me.user), { wallet } = useWallet(me.user), saved = list ?? [], opened = React.useRef("");
  const [look, setLookState] = React.useState<{ v: Look; n: number }>({ v: "turn", n: 0 }), [explode, setExplode] = React.useState(false), setLook = (v: Look) => setLookState((s) => ({ v, n: s.n + 1 }));
  const shown = preview ?? hist.now, t = React.useMemo(() => templateFor(tid, shown), [tid, shown]), tDone = React.useMemo(() => templateFor(tid, hist.now), [tid, hist.now]), histRef = React.useRef(hist), line = React.useRef<Promise<unknown>>(Promise.resolve());
  React.useEffect(() => { histRef.current = hist; }, [hist]);
  const design = React.useMemo(() => (t ? make(t, shown) : null), [t, shown]), settled = React.useMemo(() => (tDone ? make(tDone, hist.now) : null), [tDone, hist.now]);
  const [date, setDate] = React.useState(""), [ai, setAi] = React.useState<string[]>([]), [pictures, setPictures] = React.useState(false), [work, setWork] = React.useState(""), [miss, setMiss] = React.useState(""), job = React.useRef(0), aiKnown = React.useRef<Promise<string[]>>(Promise.resolve([])), [busy, setBusy] = React.useState(""), said = React.useRef<string[]>([]), turn = React.useRef(0), idRef = React.useRef(""), tidRef = React.useRef("");
  React.useEffect(() => { aiKnown.current = fetch("/api/maker").then((r) => r.json()).then((r: { ai?: string[]; picture?: boolean }) => { const on = Array.isArray(r.ai) ? r.ai : []; setAi(on); setPictures(!!r.picture); return on; }).catch(() => []); }, []);
  const meta = React.useMemo(() => ({ date, checks: design ? check(design) : [] }), [date, design]), metaDone = React.useMemo(() => ({ date, checks: settled ? check(settled) : [] }), [date, settled]);

  const go = React.useCallback((s: Step) => { setStep(s); setPreview(null); setLive(""); if (window.location.hash !== `#${s}`) window.history.pushState(null, "", `#${s}`); window.scrollTo(0, 0); }, []);
  React.useEffect(() => { setDate(new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date())); const pop = () => { const h = window.location.hash.slice(1) as Step; setStep(STEPS.some(([k]) => k === h) ? h : "photo"); }; window.addEventListener("popstate", pop); if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search); return () => window.removeEventListener("popstate", pop); }, []);
  // every change goes to the person's account; opening a design is not a change
  const kept = React.useRef<unknown[]>([]);
  React.useEffect(() => { if (!tid || !id) return; const now = [id, hist.now, photo, order]; if (now.every((v, i) => v === kept.current[i])) return; kept.current = now; if (opened.current === id) { opened.current = ""; return; } keep({ id, at: Date.now(), template: tid, params: hist.now, photo, order }); }, [id, tid, hist.now, photo, order, keep]);

  const push = React.useCallback((p: Params) => { histRef.current = { past: [...histRef.current.past.slice(-60), histRef.current.now], now: p, next: [] }; setHist(histRef.current); }, []);
  const undo = React.useCallback(() => { setPreview(null); setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], next: [h.now, ...h.next] } : h)); }, []);
  const redo = React.useCallback(() => { setPreview(null); setHist((h) => (h.next.length ? { past: [...h.past, h.now], now: h.next[0], next: h.next.slice(1) } : h)); }, []);

  const start = (template: string, nid: string, p: Params, note: Reply) => { idRef.current = nid; tidRef.current = template; turn.current++; said.current = []; histRef.current = { past: [], now: p, next: [] }; setBusy(""); setTid(template); setId(nid); setHist({ past: [], now: p, next: [] }); setReply(note); setExplode(false); setLook("turn"); go("design"); };
  /** The photo's own colours, for when a product is picked by hand or no AI is connected. */
  const dressed = (template: string, from?: Params): Params => {
    const q = templateById(template)!, p = { ...defaults(q), ...from }; if (!photo) return p;
    const key = q.params.some((d) => d.key === "color") ? "color" : "wood", d = q.params.find((e) => e.key === key);
    if (d) p[key] = key === "color" && d.kind === "enum" && d.free && photo.fabric ? photo.fabric : photo[key as "color" | "wood"];
    if (q.id === "sofa") { if (photo.accent) { p.accent = photo.accent; p.piping = "yes"; if (Number(p.scatter) > 0) p.print = "brush"; } if (photo.darkWood) p.wood = "wenge"; }
    return p;
  };
  const open1 = (template: string, p: Params, note: Reply, nid = newId()) => { start(template, nid, p, note); setOrder({ ...ORDER, city: order.city, margin: order.margin }); };
  /** A product picked by hand, in the photo's colours. */
  const begin = (template: string, from?: Params) => {
    if (template === CUSTOM) { open1(template, from!, null); return; }
    const q = templateById(template)!, p = dressed(template, from); if (!photo) { open1(template, p, null); return; }
    const key = q.params.some((d) => d.key === "color") ? "color" : "wood", d = q.params.find((e) => e.key === key);
    open1(template, p, { you: "Your photo", ok: true, text: `${d ? `Main finish: ${say(d, p[key])}. ` : ""}Sizes are standard${template === "sofa" ? ", and so is the shape. If yours is different, say “make it angled” or “make it curved”." : ", so say your own if you have measured."}` });
  };
  /** A photo is all it takes: every connected AI reads it and they vote, the result is built, and the best AI compares it with the photo and corrects it. */
  const auto = async (shot: Photo) => {
    const run = ++job.current, did = newId(); setWork("Studying your photo"); const slow = setTimeout(() => { if (job.current === run) setWork("Working out the shape and sizes"); }, 6000);
    try {
      const r = await askMaker({ design: did, kind: "look", photo: shot.url }), a = (await r.json()) as { error?: string; seen?: string; answers?: { by: string; product: string; params: Params; seen: string; different: string }[] };
      if (job.current !== run) return; const all = a.answers ?? []; if (!all.length) { setMiss(a.error ? `${a.error} Pick the product yourself for now.` : `${a.seen || "This photo isn’t clear enough."} Arqzen couldn’t find a piece of furniture to build in it. Try a photo that shows the whole piece.`); return; }
      // most votes for the product, then for its shape; the most capable service answers last, so it speaks for the winners
      const most = <T,>(l: T[], f: (x: T) => string) => { const n = (x: T) => l.filter((y) => f(y) === f(x)).length, top = Math.max(...l.map(n)), win = f(l.filter((x) => n(x) === top).at(-1)!); return l.filter((x) => f(x) === win); };
      // between descriptions of the same piece, the one with the fewest faults wins
      const faults = (q: (typeof all)[number]) => check(make(templateFor(q.product, q.params)!, q.params)).filter((c) => c.state !== "ok" && ["clash", "joined", "size", "real"].includes(c.id)).length, close = most(most(all, (q) => q.product), (q) => `${q.params.shape ?? ""}`), least = Math.min(...close.map(faults));
      const best = close.filter((q) => faults(q) === least).at(-1)!, t1 = templateFor(best.product, best.params)!, p = best.params, note = (seen: string, different: string): Reply => ({ you: "Your photo", ok: true, text: [seen, "Sizes are estimates from the photo, so check them.", different].filter(Boolean).join(" ") });
      const flaws = (q: Params) => check(make(templateFor(t1.id, q)!, q)).filter((c) => c.state !== "ok" && ["clash", "joined", "size", "real"].includes(c.id)).reduce((k, c) => k + c.detail.split("; ").length, 0);
      // the first reading is shown at once. The slower comparison with the photo then corrects it in place, unless the person has already started changing it
      open1(t1.id, p, note(best.seen, best.different), did); setWork(""); clearTimeout(slow); setBusy(PHOTO_CHECK);
      const nid = idRef.current, n = turn.current, same = () => job.current === run && idRef.current === nid && turn.current === n && histRef.current.now === p;
      try {
        const model = (await import("./geometry")).shoot(make(t1, p), 0, true)?.src, f = model ? await askMaker({ design: did, kind: "fix", template: t1.id, params: p, model, photo: shot.url }) : null;
        if (f?.ok) { const c = (await f.json()) as { params: Params; seen: string; different: string }; const t2 = templateFor(t1.id, c.params); if (same() && t2 && settle(t2, c.params).ok && flaws(c.params) <= flaws(p)) { if (JSON.stringify(c.params) !== JSON.stringify(p)) push(c.params); setReply(note(c.seen || best.seen, c.different)); } }
      } catch { /* the first reading still stands */ }
      finally { if (idRef.current === nid) setBusy((q) => (q === PHOTO_CHECK ? "" : q)); }
    } catch { if (job.current === run) setMiss("The photo couldn’t be read. Check your connection, or pick the product yourself."); }
    finally { clearTimeout(slow); if (job.current === run) setWork(""); }
  };
  const addPhoto = async (shot: Photo | null) => { const run = ++job.current; setPhoto(shot); setMiss(""); setWork(""); if (shot && (await aiKnown.current).length && job.current === run) auto(shot); };
  const open = async (s: Saved) => {
    const run = ++job.current; setMiss(""); setWork(""); const whole = "photo" in s ? s : await fetchOne(s.id); if (job.current !== run) return; if (!whole) { setMiss("That design couldn’t be opened. It may have been deleted, or it belongs to another account."); return; }
    const q = templateFor(whole.template, whole.params)!; opened.current = whole.id; setPhoto(whole.photo ?? null); setOrder({ ...ORDER, ...whole.order }); start(whole.template, whole.id, { ...defaults(q), ...whole.params }, null);
  };
  // a link from My designs opens that design once the person is known
  const wanted = React.useEffectEvent((d: string) => { window.history.replaceState(null, "", window.location.pathname); void fetchOne(d).then((s) => (s ? open(s) : setMiss("That design couldn’t be opened. It may have been deleted, or it belongs to another account."))); });
  React.useEffect(() => { const d = new URLSearchParams(window.location.search).get("design"); if (me.user && d) wanted(d); }, [me.user]);

  /** Runs on every partial phrase. Until the phrase is final it only previews, always from the last settled design. */
  const words = (text: string, final: boolean) => {
    if (!t) return; const base = histRef.current.now, h = hear(t, base, text), changed = Object.keys(h.params).some((k) => h.params[k] !== base[k]), fits = changed ? settle(templateFor(t.id, h.params)!, h.params) : { ok: true as const };
    if (!final) { setLive(text); setPreview(changed && fits.ok ? h.params : null); return; }
    setLive(""); setPreview(null); const you = text.trim(), tell = (m: string, ok = true) => setReply({ you, text: m, ok }); if (!you) return;
    const n = ++turn.current, before = said.current.slice(-5); setBusy(""); said.current = [...before, you];
    if (h.action) { act(h.action, tell); return; }
    if (h.pieces) { order500(h.pieces, tell); return; }
    const good = changed && fits.ok, local = () => { if (changed && !fits.ok) { tell(fits.why, false); return; } const m = h.changes.map((c) => c.text).join(", "); if (m || h.problems.length) tell([m && `${m}.`, ...h.problems].filter(Boolean).join(" "), !h.problems.length); else tell("I didn’t understand that as a change. Try a size, a colour or a part, like “wider” or “three seats”.", false); };
    if (good) push(h.params);
    // a short phrase that was fully understood needs no AI; anything else is worked out properly
    if (!ai.length || (good && !h.problems.length && you.split(/\s+/).length <= 5)) { local(); return; }
    setBusy(good ? "Checking I got all of that" : "Working it out"); if (t.id === CUSTOM) { line.current = line.current.then(() => rework(you, before, n, good, local, tell)); return; } think(t, base, good ? h.params : base, you, before, n, local, tell);
  };
  const order500 = (p: number, tell: (m: string, ok?: boolean) => void) => { if (p >= 1 && p <= 500) { setOrder((o) => ({ ...o, pieces: p })); tell(`Quantities are set for ${p} ${p === 1 ? "piece" : "pieces"}.`); } else tell("Up to 500 pieces at a time.", false); };
  const act = (a: Action, tell: (m: string, ok?: boolean) => void) => {
    switch (a) {
      case "undo": if (histRef.current.past.length) { undo(); tell("Went back one change."); } else tell("There is nothing to undo.", false); return;
      case "redo": if (histRef.current.next.length) { redo(); tell("Change put back."); } else tell("There is nothing to redo.", false); return;
      case "reset": push(defaults(t!)); tell("Back to the standard design."); return;
      case "explode": setExplode(true); tell("Showing every part."); return;
      case "assemble": setExplode(false); tell("Put back together."); return;
      case "front": case "side": case "top": case "turn": setLook(a); tell("View changed."); return;
      case "next": go("cad"); return;
    }
  };
  /** Ask the AI what was meant. The quick on-device guess is already showing; the AI's answer replaces it. */
  const think = async (q: Template, base: Params, guess: Params, text: string, before: string[], n: number, local: () => void, tell: (m: string, ok?: boolean) => void) => {
    const nid = idRef.current;
    try {
      const r = await askMaker({ design: nid, kind: "ask", template: q.id, params: base, text, before }), a = (await r.json()) as { error?: string; delta?: Params; reply?: string; ok?: boolean; action?: Action | "none"; pieces?: number | null };
      if (idRef.current !== nid) return; if (!r.ok || !a.delta) { if (turn.current === n) { if (r.status === 402) tell(a.error!, false); else local(); } return; }
      const cur = histRef.current.now, next = { ...cur }; for (const k of Object.keys(guess)) if (guess[k] !== base[k] && cur[k] === guess[k]) next[k] = base[k]; Object.assign(next, a.delta);
      const moved = Object.keys(next).some((k) => next[k] !== cur[k]), f = settle(q, next); if (!f.ok) { if (turn.current === n) tell(f.why, false); return; }
      if (moved) { const own = cur === guess && guess !== base; histRef.current = { past: own ? histRef.current.past : [...histRef.current.past, cur], now: next, next: [] }; setHist(histRef.current); }
      if (turn.current !== n) return; tell(a.reply || "Done.", a.ok !== false); if (a.pieces) order500(a.pieces, tell); if (a.action && a.action !== "none" && !Object.keys(a.delta).length) act(a.action, tell);
    } catch { if (idRef.current === nid && turn.current === n) local(); }
    finally { if (idRef.current === nid && turn.current === n) setBusy(""); }
  };
  /** The same for a described piece, where the AI may add, reshape or take away parts. Requests wait their turn, so each one builds on the last. */
  const rework = async (text: string, before: string[], n: number, done: boolean, local: () => void, tell: (m: string, ok?: boolean) => void) => {
    const nid = idRef.current, base = histRef.current.now; if (tidRef.current !== CUSTOM) return;
    try {
      const r = await askMaker({ design: nid, kind: "ask", template: CUSTOM, params: base, text: done ? `${text.slice(0, 440)} (some of this may already be done)` : text, before }), a = (await r.json()) as { error?: string; whole?: Params; reply?: string; ok?: boolean; action?: Action | "none"; pieces?: number | null };
      if (idRef.current !== nid) return; if (!r.ok || !a.whole) { if (turn.current === n) { if (r.status === 402) tell(a.error!, false); else local(); } return; }
      const cur = histRef.current.now, next = { ...a.whole }, moved = JSON.stringify(next) !== JSON.stringify(base); if (moved) for (const k of Object.keys(cur)) if (k !== "spec" && k in next && cur[k] !== base[k]) next[k] = cur[k]; // anything set by hand meanwhile stays
      if (moved && cur.spec === base.spec) push(next); if (turn.current !== n) return; tell(a.reply || "Done.", a.ok !== false); if (a.pieces) order500(a.pieces, tell); if (a.action && a.action !== "none" && !moved) act(a.action, tell);
    } catch { if (idRef.current === nid && turn.current === n) local(); }
    finally { if (idRef.current === nid && turn.current === n) setBusy(""); }
  };
  const set = (key: string, v: number | string) => { if (!t) return; const d = t.params.find((p) => p.key === key)!, you = `${d.label} ${say(d, v)}`, r = validate(t, key, v); if (!r.ok) { setReply({ you, text: r.reason, ok: false }); return; } if (r.value === hist.now[key]) return; const p = { ...hist.now, [key]: r.value }, f = settle(t, p); if (!f.ok) { setReply({ you, text: f.why, ok: false }); return; } push(p); setReply(null); };

  const at: Step = t && settled && design ? step : "photo";
  if (!me.ready) return <main className="mk-main"><p className="mk-busy" role="status"><i />Checking your sign-in</p></main>;
  return (
    <>
      <header className="mk-top"><Link href="/" className="mk-brand" aria-label="Arqzen home"><Logo className="size-8" />Arqzen</Link>
        <nav aria-label="Steps" style={{ display: "contents" }}><ol className="mk-steps">{STEPS.map(([k, label]) => <li key={k}><button aria-current={at === k ? "step" : undefined} disabled={k !== "photo" && !t} onClick={() => go(k)}>{label}</button></li>)}</ol></nav>
        {t && <button className="mk-btn line" onClick={() => { job.current++; setWork(""); setMiss(""); setPhoto(null); setTid(null); setId(""); setReply(null); go("photo"); }}>New design</button>}
        {t && !LOCAL && <span className="mk-kept" role="status" data-testid="kept">{keeping === "saved" ? "Saved" : keeping === "failed" ? "Not saved yet, trying again" : keeping === "saving" ? "Saving" : ""}</span>}
        {wallet && <Link className="mk-btn quiet" href="/wallet" data-testid="wallet">{wallet.free ? "Free account" : `Wallet ${inr(wallet.balance)}`}</Link>}
        <Link className="mk-btn quiet" href="/designs" data-testid="my-designs">My designs</Link>{!LOCAL && !t && <button className="mk-btn quiet" onClick={async () => { await flush(); await signOut(); }}>Sign out</button>}</header>
      {at === "photo" && <PhotoStep ai={ai} work={work} miss={miss} onCancel={() => { job.current++; setWork(""); }} photo={photo} setPhoto={addPhoto} onPick={begin} saved={saved} onOpen={open} onDelete={async (x) => { const ok = await remove(x); if (ok && x === id) { setTid(null); setId(""); } return ok; }} />}
      {at === "design" && <DesignStep key={id} t={t!} design={design!} params={shown} meta={meta} id={id} photo={photo?.url} pictures={pictures} reply={reply} live={live} busy={busy} onWords={words} onSet={set} look={look} setLook={setLook} explode={explode} setExplode={setExplode} undo={undo} redo={redo} canUndo={!!hist.past.length} canRedo={!!hist.next.length} onNext={() => go("cad")} />}
      {at === "cad" && <CadStep id={id} free={LOCAL || !!wallet?.free} design={settled!} meta={metaDone} onBack={() => go("design")} onNext={() => go("boq")} />}
      {at === "boq" && <BoqStep id={id} free={LOCAL || !!wallet?.free} design={settled!} meta={metaDone} photo={photo?.url} order={order} setOrder={setOrder} onBack={() => go("cad")} />}
    </>
  );
}

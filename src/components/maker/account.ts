"use client";
// Who is signed in, and their designs. Every design is kept in the person's own account; the database itself refuses anyone else.
import * as React from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { make } from "@/lib/maker/model";
import { templateFor } from "@/lib/maker/templates";
import type { Saved } from "./maker";

/** On a developer's own machine the page works without an account and keeps designs in the browser. */
export const LOCAL = process.env.NODE_ENV === "development";
const KEY = "arqzen:designs:v1", TABLE = "ng_maker_designs", UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const good = (s: Saved | null | undefined): s is Saved => !!(s?.params && s.order && templateFor(s.template, s.params));
const here = (): Saved[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter(good) : []; } catch { return []; } };
/** Photos take most of the room, so if storage is full the oldest photos go first, never a design. */
const keepHere = (list: Saved[]) => { const l = list.slice(0, 24); for (let i = l.length; i >= 0; i--) { try { localStorage.setItem(KEY, JSON.stringify(l.map((s, j) => (j < i ? s : { ...s, photo: null })))); return; } catch { /* full: try with one photo fewer */ } } };

/** Sends people without an account to the sign-in page, and brings them back to the page they wanted. */
export function useAccount(): { ready: boolean; user: string | null; email: string } {
  const [me, setMe] = React.useState<{ ready: boolean; user: string | null; email: string }>({ ready: false, user: null, email: "" });
  React.useEffect(() => {
    if (LOCAL) { setMe({ ready: true, user: "local", email: "" }); return; }
    const seen = (s: Session | null) => { if (s) setMe((m) => (m.user === s.user.id ? m : { ready: true, user: s.user.id, email: s.user.email ?? "" })); else { setMe({ ready: false, user: null, email: "" }); window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`); } };
    const { data } = supabase().auth.onAuthStateChange((_e, s) => seen(s)); return () => data.subscription.unsubscribe();
  }, []);
  return me;
}
export const signOut = async () => { await supabase().auth.signOut(); };

const USED = "arqzen:ai-used";
/** Calls the AI as the signed-in person, for one design, and has the balance read again afterwards. */
export async function askMaker(body: { design: string } & Record<string, unknown>): Promise<Response> {
  const token = LOCAL ? null : (await supabase().auth.getSession()).data.session?.access_token;
  try { return await fetch("/api/maker", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ ...body, design: UUID.test(body.design) ? body.design : undefined }) }); } finally { window.dispatchEvent(new Event(USED)); }
}

/** Whether the site can make DWG files yet. */
export function useDwg(): boolean {
  const [on, setOn] = React.useState(false); React.useEffect(() => { let live = true; fetch("/api/dwg").then((r) => r.json()).then((r: { on?: boolean }) => { if (live) setOn(!!r.on); }).catch(() => {}); return () => { live = false; }; }, []); return on;
}
/** AutoCAD turns the finished DXF into a DWG. Call it only after the person agreed to the price (dwg-ask.tsx). The message says what to do if it can't. */
export async function askDwg(o: { design: string; name: string; dxf: string }): Promise<Blob> {
  const token = LOCAL ? null : (await supabase().auth.getSession()).data.session?.access_token, r = await fetch("/api/dwg", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ ...o, agreed: true, name: o.name.slice(0, 160), design: UUID.test(o.design) ? o.design : undefined }) }).catch(() => null);
  window.dispatchEvent(new Event(USED));
  if (!r) throw new Error("The connection dropped. Try again."); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "The DWG could not be made. Use the DXF for now."); return r.blob();
}

type Row = { id: string; template: string; params: Saved["params"]; order_info: Saved["order"]; updated_at: string; photo?: Saved["photo"] };
const saved = (r: Row): Saved => ({ id: r.id, at: Date.parse(r.updated_at), template: r.template, params: r.params, order: r.order_info, ...("photo" in r ? { photo: r.photo } : {}) });
const nameOf = (s: Saved) => { try { return make(templateFor(s.template, s.params)!, s.params).name.slice(0, 160) || "Design"; } catch { return "Design"; } };

export type Keeping = "" | "saving" | "saved" | "failed";
/** The person's designs, newest first. Changes are queued and sent in order, and stay queued until the account has them. */
export function useDesigns(user: string | null) {
  const [list, setList] = React.useState<Saved[] | null>(null), [error, setError] = React.useState(false), [state, setState] = React.useState<Keeping>("");
  const queue = React.useRef(new Map<string, Saved>()), photos = React.useRef(new Map<string, string>()), timer = React.useRef<ReturnType<typeof setTimeout>>(undefined), sending = React.useRef<Promise<void> | null>(null), owner = React.useRef(user), again = React.useRef<() => void>(() => {});
  const load = React.useCallback(async () => {
    if (!user) return; if (LOCAL) { setList(here()); return; }
    const { data, error: bad } = await supabase().from(TABLE).select("id,template,params,order_info,updated_at").order("updated_at", { ascending: false }).limit(500);
    if (bad) { setError(true); return; } setError(false); const mine = (data as Row[]).map(saved).filter(good);
    setList((now) => { const newer = (now ?? []).filter((s) => queue.current.has(s.id)); return [...newer, ...mine.filter((s) => !newer.some((n) => n.id === s.id))]; });
  }, [user]);
  const send = React.useCallback((): Promise<void> => {
    clearTimeout(timer.current); if (sending.current) return sending.current;
    const run = (async () => {
      while (queue.current.size) {
        const [id, s] = queue.current.entries().next().value!, pic = s.photo?.url ?? "", fresh = photos.current.get(id) !== pic; if (!UUID.test(id)) { queue.current.delete(id); continue; }
        // the photo is large and rarely changes, so it is only sent when it is new
        const { error: bad } = await supabase().from(TABLE).upsert({ id, name: nameOf(s), template: s.template, params: s.params, order_info: s.order, ...(fresh ? { photo: s.photo ?? null } : {}) }, { onConflict: "id" });
        if (bad) { setState("failed"); timer.current = setTimeout(() => again.current(), 5000); return; }
        if (fresh) photos.current.set(id, pic); if (queue.current.get(id) === s) queue.current.delete(id);
      }
      setState("saved");
    })().finally(() => { sending.current = null; });
    return (sending.current = run);
  }, []);
  React.useEffect(() => { again.current = () => void send(); }, [send]);
  const keep = React.useCallback((s: Saved) => {
    setList((l) => { const next = [s, ...(l ?? []).filter((q) => q.id !== s.id)]; if (LOCAL) keepHere(next); return next; });
    if (LOCAL) { setState("saved"); return; } queue.current.set(s.id, s); setState("saving"); clearTimeout(timer.current); timer.current = setTimeout(() => void send(), 700);
  }, [send]);
  const remove = React.useCallback(async (id: string): Promise<boolean> => {
    queue.current.delete(id); if (sending.current) await sending.current; if (LOCAL) { setList((l) => { const next = (l ?? []).filter((s) => s.id !== id); keepHere(next); return next; }); return true; }
    const { error: bad } = await supabase().from(TABLE).delete().eq("id", id); if (bad) return false; setList((l) => (l ?? []).filter((s) => s.id !== id)); return true;
  }, []);
  /** One design with its photo. The list leaves photos out, so it stays quick. */
  const fetchOne = React.useCallback(async (id: string): Promise<Saved | null> => {
    if (LOCAL) return here().find((s) => s.id === id) ?? null; const waiting = queue.current.get(id); if (waiting) return waiting; if (!UUID.test(id)) return null;
    const { data } = await supabase().from(TABLE).select("id,template,params,order_info,updated_at,photo").eq("id", id).maybeSingle(); if (!data) return null;
    const s = saved(data as Row); if (!good(s)) return null; photos.current.set(id, s.photo?.url ?? ""); return s;
  }, []);
  React.useEffect(() => {
    if (!user) return; if (owner.current !== user) { owner.current = user; queue.current.clear(); photos.current.clear(); setList(null); }
    void (async () => {
      await load(); const old = LOCAL ? [] : here(); if (!old.length) return;
      // designs made in this browser before accounts existed move into the account, and leave the browser once they are safely there
      for (const s of old.reverse()) if (UUID.test(s.id)) queue.current.set(s.id, s); await send(); if (!queue.current.size) { localStorage.removeItem(KEY); await load(); }
    })();
  }, [user, load, send]);
  React.useEffect(() => { const ask = (e: BeforeUnloadEvent) => { if (queue.current.size) { void send(); e.preventDefault(); } }, back = () => { if (queue.current.size) void send(); }; window.addEventListener("beforeunload", ask); window.addEventListener("online", back); return () => { window.removeEventListener("beforeunload", ask); window.removeEventListener("online", back); void (queue.current.size ? send() : null); }; }, [send]);
  return { list, error, state, load, keep, remove, fetchOne, flush: send };
}

export type Wallet = { balance: number; free: boolean };
export const inr = (n: number, d = 2) => `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
/** The person's balance, read again after every AI request. */
export function useWallet(user: string | null) {
  const [wallet, setWallet] = React.useState<Wallet | null>(null);
  const refresh = React.useCallback(async () => { if (!user || LOCAL) return; const { data } = await supabase().rpc("ng_my_wallet"); if (data) setWallet({ balance: Number(data.balance), free: !!data.free }); }, [user]);
  React.useEffect(() => { const go = () => void refresh(); void (async () => { await refresh(); })(); window.addEventListener(USED, go); return () => window.removeEventListener(USED, go); }, [refresh]);
  return { wallet, refresh };
}

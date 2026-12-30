"use client";
// Asks before a DWG is made, with its price. Nothing is sent to AutoCAD or charged until the person says yes.
import * as React from "react";
import { supabase } from "@/lib/supabase";
import { dwgPrice } from "@/lib/maker/dwg-price";
import { inr } from "./account";

export type Answer = "yes" | "no" | null;
type Asking = { no: string; price: ReturnType<typeof dwgPrice>; balance: number | null; done: (a: Answer) => void };
/** `ask` resolves to "yes" at once for people who are never charged, and otherwise to what the person chose. */
export function useDwgAsk(free: boolean) {
  const [now, setNow] = React.useState<Asking | null>(null), box = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => { if (now && !box.current?.open) box.current?.showModal(); }, [now]);
  const ask = async (no: string): Promise<Answer> => {
    if (free) return "yes";
    const db = supabase(), [rate, mine] = await Promise.all([db.rpc("ng_dwg_rate"), db.rpc("ng_my_wallet")]), perSecond = Number(rate.data);
    if (mine.data?.free) return "yes";
    if (rate.error || !(perSecond > 0)) throw new Error("The price of the DWG couldn’t be checked, so nothing was made or charged. Try again.");
    return new Promise((done) => setNow({ no, price: dwgPrice(perSecond), balance: mine.data ? Number(mine.data.balance) : null, done }));
  };
  const say = (a: Answer) => { now?.done(a); setNow(null); }, low = now?.balance != null && now.balance < now.price.most;
  const dialog = now && (
    <dialog ref={box} className="mk-ask" aria-labelledby="dwg-ask" onCancel={(e) => { e.preventDefault(); say(null); }} data-testid="dwg-ask">
      <h2 id="dwg-ask">Make the AutoCAD drawing (DWG)?</h2>
      <p>It usually costs <b>{inr(now.price.from, 0)} to {inr(now.price.to, 0)}</b> from your wallet, and never more than {inr(now.price.most, 0)}. The exact amount depends on how long AutoCAD takes, and will be in your statement.</p>
      <p className="muted small">You aren’t charged if it can’t be made, or if you already made this same drawing today. The DXF is free and also opens in AutoCAD.</p>
      {now.balance != null && <p className="small">Your wallet has {inr(now.balance)}.{low && ` You need ${inr(now.price.most, 0)} in it to start.`}</p>}
      <div className="mk-stack">{low ? <a className="mk-btn terra" href="/wallet">Add money</a> : <button className="mk-btn terra" onClick={() => say("yes")} data-testid="dwg-yes">Yes, make it and charge my wallet</button>}<button className="mk-btn line" onClick={() => say("no")} data-testid="dwg-no">{now.no}</button></div>
    </dialog>);
  return { ask, dialog };
}

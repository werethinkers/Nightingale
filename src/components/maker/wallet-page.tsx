"use client";
// The wallet: balance, adding money through Razorpay, and every charge.
import * as React from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { supabase } from "@/lib/supabase";
import { inr, signOut, useAccount, useWallet, LOCAL } from "./account";

type Entry = { id: number; amount_inr: number; balance_inr: number; label: string; created_at: string };
const AMOUNTS = [100, 500, 1000];
const pay = async <T,>(body: object): Promise<T> => {
  const { data, error } = await supabase().functions.invoke("ng-wallet", { body });
  if (error) { const j = await (error as { context?: Response }).context?.json?.().catch(() => null); throw new Error(j?.error ?? "The payment service isn’t answering. Try again."); }
  return data as T;
};
export function WalletPage() {
  const me = useAccount(), { wallet, refresh } = useWallet(me.user), [rows, setRows] = React.useState<Entry[] | null>(null), [bad, setBad] = React.useState(false);
  const [amount, setAmount] = React.useState("500"), [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null), n = Number(amount), fits = Number.isInteger(n) && n >= 100 && n <= 10000;
  const load = React.useCallback(async () => { const { data, error } = await supabase().from("ng_wallet_entries").select("id,amount_inr,balance_inr,label,created_at").order("id", { ascending: false }).limit(200); setBad(!!error); if (data) setRows(data as Entry[]); await refresh(); }, [refresh]);
  /** Razorpay is asked what arrived, so a payment still counts if the page was closed halfway. */
  const collect = React.useCallback(async () => { const r = await pay<{ added: number }>({ action: "check" }); if (r.added) { setMsg({ ok: true, text: `${inr(r.added, 0)} was added to your wallet.` }); await load(); } return r.added; }, [load]);
  React.useEffect(() => { if (!me.user || LOCAL) return; void (async () => { await load(); await collect().catch(() => 0); })(); }, [me.user, load, collect]);
  const add = async () => {
    setBusy(true); setMsg(null);
    try {
      const o = await pay<{ orderId: string; amount: number; currency: string; keyId: string; email: string }>({ action: "order", inr: n });
      if (!window.Razorpay) await new Promise<void>((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = () => res(); s.onerror = () => rej(new Error("The payment window couldn’t open. Check your connection.")); document.body.appendChild(s); });
      const arrived = async () => { try { for (let i = 0; i < 4; i++) { if (await collect()) return; await new Promise((k) => setTimeout(k, 1500)); } } catch { /* said below */ } setMsg({ ok: false, text: "Your payment went through but hasn’t reached your wallet yet. Reopen this page in a minute." }); };
      new window.Razorpay!({ key: o.keyId, amount: o.amount, currency: o.currency, order_id: o.orderId, name: "Arqzen", description: "Add money to wallet", theme: { color: "#B4472B" }, prefill: { email: o.email }, handler: arrived }).open();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  if (!me.ready) return <main className="mk-main"><p className="mk-busy" role="status"><i />Checking your sign-in</p></main>;
  return (
    <>
      <header className="mk-top"><Link href="/" className="mk-brand" aria-label="Arqzen home"><Logo className="size-8" />Arqzen</Link><span style={{ marginLeft: "auto" }} />{!LOCAL && <button className="mk-btn quiet" onClick={signOut}>Sign out</button>}<Link className="mk-btn quiet" href="/designs">My designs</Link><Link className="mk-btn dark" href="/create">New design</Link></header>
      <main className="mk-main"><h1>Wallet</h1>
        <div className="mk-wallet">
          <section><p className="muted">Balance</p><p className="big" data-testid="balance">{wallet ? (wallet.free ? "Free account" : inr(wallet.balance)) : "…"}</p><p className="muted small">{wallet?.free ? "The AI and DWG files are free for you. Nothing is charged." : "The AI uses your wallet when it reads a photo, changes a design or makes a picture. AutoCAD (DWG) files are charged too. You aren’t charged when you get nothing."}</p></section>
          {wallet && !wallet.free && <section><h2>Add money</h2><div className="mk-row" style={{ gap: 8, marginTop: 12 }}>{AMOUNTS.map((a) => <button key={a} className="mk-chip" aria-pressed={amount === String(a)} onClick={() => setAmount(String(a))}>{inr(a, 0)}</button>)}</div>
            <label className="amt">Amount in rupees<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 5))} aria-describedby="amt-help" /></label><p id="amt-help" className="muted small">From ₹100 to ₹10,000</p><button className="mk-btn terra" disabled={!fits || busy} onClick={add}>{busy ? "Opening payment" : `Add ${fits ? inr(n, 0) : "money"}`}</button></section>}
        </div>
        {msg && <p className={msg.ok ? "mk-good" : "mk-alert"} role={msg.ok ? "status" : "alert"} style={{ marginTop: 18 }}>{msg.text}</p>}
        <h2 style={{ marginTop: 40 }}>Statement</h2>
        {bad ? <p className="mk-alert" role="alert" style={{ marginTop: 14 }}>Your statement couldn’t be loaded. Reload the page.</p> : !rows ? <p className="mk-busy" role="status" style={{ marginTop: 14 }}><i />Loading</p> : !rows.length ? <p className="muted" style={{ marginTop: 10 }}>No payments or charges yet.</p>
          : <div className="mk-scroll"><table className="mk-money"><thead><tr><th>Date</th><th>What for</th><th>Amount</th><th>Balance</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><td>{new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td><td>{r.label}</td><td>{Number(r.amount_inr) > 0 ? "+" : ""}{inr(Number(r.amount_inr))}</td><td>{inr(Number(r.balance_inr))}</td></tr>)}</tbody></table></div>}
      </main>
    </>
  );
}

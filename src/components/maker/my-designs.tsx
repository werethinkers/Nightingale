"use client";
import * as React from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { make } from "@/lib/maker/model";
import { templateFor } from "@/lib/maker/templates";
import { signOut, useAccount, useDesigns, LOCAL } from "./account";
import { Thumb } from "./bits";
import type { Saved } from "./maker";

const when = (at: number) => new Date(at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
export function DesignCard({ s, onOpen, onDelete }: { s: Saved; /** Opens in place; without it the card is a link. */ onOpen?: () => void; onDelete: (id: string) => Promise<boolean> }) {
  const [bad, setBad] = React.useState(false), { name, W, D, H } = React.useMemo(() => make(templateFor(s.template, s.params)!, s.params), [s.template, s.params]);
  const inside = <><Thumb id={s.template} params={s.params} /><span><h3>{name}</h3><span className="muted small">{[W, D, H].map(Math.round).join(" × ")} mm</span><br /><span className="muted small">{bad ? "Couldn’t delete. Try again." : when(s.at)}</span></span></>;
  return (
    <div className="mk-saved" data-testid="design">{onOpen ? <button className="open" onClick={onOpen}>{inside}</button> : <Link className="open" href={`/create?design=${s.id}`}>{inside}</Link>}
      <button className="del" aria-label={`Delete ${name}`} onClick={async () => { if (confirm(`Delete “${name}”? This cannot be undone.`)) setBad(!(await onDelete(s.id))); }}><Trash2 /></button></div>
  );
}
export function MyDesigns() {
  const me = useAccount(), { list, error, load, remove } = useDesigns(me.user);
  return (
    <>
      <header className="mk-top"><Link href="/" className="mk-brand" aria-label="Arqzen home"><Logo className="size-8" />Arqzen</Link><span style={{ marginLeft: "auto" }} />{me.user && !LOCAL && <button className="mk-btn quiet" onClick={signOut}>Sign out</button>}<Link className="mk-btn quiet" href="/wallet">Wallet</Link><Link className="mk-btn dark" href="/create"><Plus />New design</Link></header>
      <main className="mk-main"><h1>My designs</h1>{me.email && <p className="muted" style={{ marginTop: 8 }}>Saved to {me.email}</p>}
        {error ? <div className="mk-alert" role="alert" style={{ marginTop: 22 }}>Your designs couldn’t be loaded. <button style={{ textDecoration: "underline", background: "none", border: 0 }} onClick={() => void load()}>Try again</button></div>
          : !list ? <p className="mk-busy" role="status" style={{ marginTop: 22 }}><i />Opening your designs</p>
          : !list.length ? <div style={{ marginTop: 28 }}><p>Nothing here yet. Add a photo of a piece of furniture and your first design is saved here by itself.</p><Link className="mk-btn terra" style={{ marginTop: 18 }} href="/create">Start with a photo</Link></div>
          : <div className="mk-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,320px),1fr))" }}>{list.map((s) => <DesignCard key={s.id} s={s} onDelete={remove} />)}</div>}
      </main>
    </>
  );
}

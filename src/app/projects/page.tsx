"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderOpen, Loader2, LogOut, Plus, Trash2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/lib/supabase";
import { loadLocal } from "@/lib/store";
import type { Plan } from "@/lib/plan";

type Row = { id: string; name: string; updated_at: string; plan: Plan };

export default function ProjectsPage() {
  const router = useRouter();
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [email, setEmail] = React.useState<string | null>(null);
  const [local, setLocal] = React.useState<Plan | null>(null);

  React.useEffect(() => {
    document.title = "Projects · Nightingale";
    setLocal(loadLocal());
    (async () => {
      const sb = supabase();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { setRows([]); return; }
      setEmail(user.email ?? null);
      const { data } = await sb.from("ng_projects").select("id,name,updated_at,plan").order("updated_at", { ascending: false });
      setRows((data as Row[]) ?? []);
    })();
  }, []);

  const del = async (id: string) => {
    if (!confirm("Delete this project from the cloud? This cannot be undone.")) return;
    await supabase().from("ng_projects").delete().eq("id", id);
    setRows((r) => r?.filter((x) => x.id !== id) ?? null);
  };

  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> Nightingale</Link>
        <div className="ml-auto flex items-center gap-2">
          {email ? <Button variant="ghost" size="sm" onClick={async () => { await supabase().auth.signOut(); router.replace("/"); }}><LogOut /> Sign out</Button>
            : <Button variant="outline" size="sm" asChild><Link href="/login?next=/projects">Sign in</Link></Button>}
          <Button size="sm" asChild><Link href="/studio"><Plus /> New design</Link></Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-8 p-6">
        <h1 className="text-2xl font-semibold">Your projects</h1>
        {local && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">On this device</h2>
            <Link href="/studio" className="flex items-center justify-between rounded-xl border border-border bg-card/60 p-4 hover:border-primary/50">
              <span className="flex items-center gap-3"><FolderOpen className="size-5 text-primary" />{local.name}</span>
              <Badge variant="secondary">{local.rooms.length} rooms · autosaved</Badge>
            </Link>
          </section>
        )}
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Cloud {email && <span className="normal-case tracking-normal">· {email}</span>}</h2>
          {rows === null ? <Loader2 className="animate-spin text-muted-foreground" />
            : !email ? <p className="text-sm text-muted-foreground">Sign in to save projects to the cloud.</p>
            : !rows.length ? <p className="text-sm text-muted-foreground">No cloud projects yet. Use “Save” in the Studio.</p>
            : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {rows.map((r) => (
                  <li key={r.id} className="flex items-center justify-between rounded-xl border border-border bg-card/60 p-4">
                    <Link href={`/studio?project=${r.id}`} className="min-w-0 flex-1">
                      <p className="truncate font-medium">{r.name}</p>
                      <p className="text-xs text-muted-foreground">{r.plan?.rooms?.length ?? 0} rooms · {new Date(r.updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
                    </Link>
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => del(r.id)}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </main>
    </div>
  );
}

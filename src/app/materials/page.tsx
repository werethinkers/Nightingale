"use client";
// Materials library: 200+ swatches with search and filters, the India library, 40 rugs in 3 sizes,
// colour detection from a photo, and sample orders delivered by suppliers.
import * as React from "react";
import Link from "next/link";
import { Check, Package } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MATERIALS, CATEGORY_LABEL, RUGS, searchMaterials, type MaterialCategory } from "@/lib/library";
import { Swatch, RugPicker, ColourDetect } from "@/components/studio/material-picker";
import { cloudConfigured, CLOUD_UNAVAILABLE, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export default function MaterialsPage() {
  const [q, setQ] = React.useState("");
  const [cat, setCat] = React.useState<MaterialCategory | "all">("all");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [form, setForm] = React.useState({ name: "", phone: "", address: "", pincode: "" });
  const [msg, setMsg] = React.useState<string | null>(null);
  const list = searchMaterials(q, cat);
  const order = async () => {
    if (!cloudConfigured) { setMsg(CLOUD_UNAVAILABLE); return; }
    const { data: { user } } = await supabase().auth.getUser();
    if (!user) { location.href = "/login?next=/materials"; return; }
    if (!/^\d{6}$/.test(form.pincode) || form.phone.replace(/\D/g, "").length < 10 || form.name.length < 2 || form.address.length < 8) { setMsg("Please fill name, a 10-digit phone, full address and a 6-digit PIN code."); return; }
    const { error } = await supabase().from("ng_sample_requests").insert({ user_id: user.id, material_ids: picked, ...form, status: "requested" });
    setMsg(error ? error.message : `Sample request for ${picked.length} swatch${picked.length > 1 ? "es" : ""} sent. Suppliers ship within 3–5 days.`);
    if (!error) setPicked([]);
  };
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold"><Logo className="size-6" /> Nightingale</Link>
        <span className="text-sm text-muted-foreground">Materials · {MATERIALS.length} swatches · {RUGS.length} rugs</span>
        <Button size="sm" className="ml-auto" asChild><Link href="/studio">Open studio</Link></Button>
      </header>
      <main className="mx-auto grid max-w-7xl gap-6 p-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: teak, matte, athangudi, velvet, brass…" aria-label="Search materials" />
          <div className="flex flex-wrap gap-1">
            {(["all", ...Object.keys(CATEGORY_LABEL)] as (MaterialCategory | "all")[]).map((c) => <button key={c} onClick={() => setCat(c)} className={cn("rounded-full border px-3 py-1 text-xs", cat === c ? "border-pink-500 bg-pink-500/15" : "border-border text-muted-foreground")}>{c === "all" ? `All (${MATERIALS.length})` : `${CATEGORY_LABEL[c]} (${MATERIALS.filter((m) => m.category === c).length})`}</button>)}
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6" data-testid="material-grid">
            {list.map((m) => {
              const on = picked.includes(m.id);
              return (
                <li key={m.id} className={cn("overflow-hidden rounded-xl border bg-card/60", on ? "border-pink-500" : "border-border")}>
                  <Swatch m={m} className="aspect-square w-full rounded-none border-0" />
                  <div className="space-y-0.5 p-2 text-xs">
                    <p className="font-medium leading-tight">{m.name}</p>
                    <p className="text-muted-foreground">{m.brand} · ₹{m.pricePerSqm[0]}–{m.pricePerSqm[1]}/m²</p>
                    <button onClick={() => setPicked((p) => (on ? p.filter((x) => x !== m.id) : [...p, m.id].slice(0, 12)))} className={cn("mt-1 flex items-center gap-1 rounded-full border px-2 py-0.5", on ? "border-pink-500 text-pink-200" : "border-border text-muted-foreground")}>{on ? <Check className="size-3" /> : <Package className="size-3" />}{on ? "In sample box" : "Order sample"}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <h2 className="pt-6 text-lg font-semibold">Rugs</h2>
          <RugPicker onPick={() => {}} />
        </section>
        <aside className="space-y-5">
          <section className="space-y-2 rounded-xl border border-border p-3">
            <h2 className="text-sm font-semibold">Colours from a photo</h2>
            <ColourDetect onApply={(s) => setPicked((p) => [...new Set([...p, s.wall.id, s.accent.id, s.floor.id, s.fabric.id])].slice(0, 12))} />
          </section>
          <section className="space-y-2 rounded-xl border border-border p-3" data-testid="samples">
            <h2 className="text-sm font-semibold">Sample box ({picked.length}/12)</h2>
            <div className="flex flex-wrap gap-1">{picked.map((id) => { const m = MATERIALS.find((x) => x.id === id)!; return <span key={id} title={m.name}><Swatch m={m} className="size-7" /></span>; })}</div>
            {picked.length > 0 && <>
              <Input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input placeholder="Phone" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <Input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              <Input placeholder="PIN code" inputMode="numeric" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
              <Button className="w-full" onClick={order}>Request samples</Button>
            </>}
            {msg && <p className="text-xs">{msg}</p>}
          </section>
        </aside>
      </main>
    </div>
  );
}

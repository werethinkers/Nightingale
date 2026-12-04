"use client";
// Material library (200+ swatches) with search and category filter, the rug picker (40+ rugs in
// 3 sizes), colour detection from a photo (client-side k-means, 4–6 swatches) and three
// palette suggestions mapped to real library materials.
import * as React from "react";
import { Search, ImageUp } from "lucide-react";
import { MATERIALS, CATEGORY_LABEL, searchMaterials, RUGS, RUG_SIZES, type Material, type MaterialCategory } from "@/lib/library";
import { materialUrl, rugUrl } from "@/lib/textures";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function Swatch({ m, className }: { m: Material; className?: string }) {
  const [src, setSrc] = React.useState<string | null>(null);
  React.useEffect(() => { setSrc(materialUrl(m)); }, [m]);
  return <span className={cn("block shrink-0 rounded-sm border border-black/20 bg-cover", className)} style={{ background: src ? `url(${src}) center/cover` : m.hex }} />;
}

export function MaterialPicker({ value, categories, onPick, compact }: { value?: string; categories: (MaterialCategory | "all")[]; onPick: (m: Material) => void; compact?: boolean }) {
  const [q, setQ] = React.useState("");
  const [cat, setCat] = React.useState<MaterialCategory | "all">(categories[0]);
  const list = React.useMemo(() => {
    const base = searchMaterials(q, cat);
    return cat === "all" && categories[0] !== "all" ? base.filter((m) => categories.includes(m.category)) : base;
  }, [q, cat, categories]);
  const cur = MATERIALS.find((m) => m.id === value);
  return (
    <div className="space-y-2" data-testid="material-picker">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${list.length} materials…`} className="h-8 pl-8 text-xs" aria-label="Search materials" />
      </div>
      {categories.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {categories.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={cn("rounded-full border px-2 py-0.5 text-[11px]", cat === c ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{c === "all" ? "All" : CATEGORY_LABEL[c]}</button>
          ))}
        </div>
      )}
      <div className={cn("grid gap-1.5 overflow-y-auto pr-1", compact ? "max-h-40 grid-cols-6" : "max-h-64 grid-cols-5")}>
        {list.map((m) => (
          <button key={m.id} title={`${m.name}${m.brand ? " · " + m.brand : ""} · ₹${m.pricePerSqm[0]}–${m.pricePerSqm[1]}/m²`} aria-label={m.name} onClick={() => onPick(m)}
            className={cn("group relative aspect-square overflow-hidden rounded-md border-2 transition-transform hover:scale-105", value === m.id ? "border-pink-500 ring-2 ring-pink-500/40" : "border-transparent")}>
            <Swatch m={m} className="size-full rounded-none border-0" />
          </button>
        ))}
        {!list.length && <p className="col-span-full text-xs text-muted-foreground">No match. Try “teak”, “matte”, “athangudi”.</p>}
      </div>
      {cur && <p className="text-xs text-muted-foreground">{cur.name}{cur.brand ? ` · ${cur.brand}` : ""} · ₹{cur.pricePerSqm[0]}–{cur.pricePerSqm[1]}/m²</p>}
    </div>
  );
}

export function RugPicker({ value, size, onPick }: { value?: string; size?: string; onPick: (rugId: string, sizeId: string) => void }) {
  const [style, setStyle] = React.useState<string>("all");
  const [sz, setSz] = React.useState(size ?? RUG_SIZES[1].id);
  const styles = ["all", ...new Set(RUGS.map((r) => r.style))];
  const list = RUGS.filter((r) => style === "all" || r.style === style);
  return (
    <div className="space-y-2" data-testid="rug-picker">
      <div className="flex flex-wrap gap-1">
        {styles.map((s) => <button key={s} onClick={() => setStyle(s)} className={cn("rounded-full border px-2 py-0.5 text-[11px] capitalize", style === s ? "border-primary bg-primary/15" : "border-border text-muted-foreground")}>{s}</button>)}
      </div>
      <div className="flex gap-1">
        {RUG_SIZES.map((s) => <button key={s.id} onClick={() => { setSz(s.id); if (value) onPick(value, s.id); }} className={cn("flex-1 rounded-md border px-2 py-1 text-[11px]", sz === s.id ? "border-pink-500 bg-pink-500/10" : "border-border")}>{s.label}</button>)}
      </div>
      <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto pr-1">
        {list.map((r) => <RugThumb key={r.id} id={r.id} name={r.name} active={value === r.id} onClick={() => onPick(r.id, sz)} />)}
      </div>
      <p className="text-[11px] text-muted-foreground">{RUGS.length} rugs · {RUG_SIZES.length} sizes</p>
    </div>
  );
}
function RugThumb({ id, name, active, onClick }: { id: string; name: string; active: boolean; onClick: () => void }) {
  const [src, setSrc] = React.useState<string | null>(null);
  React.useEffect(() => setSrc(rugUrl(id)), [id]);
  return (
    <button title={name} aria-label={name} onClick={onClick} className={cn("aspect-[2/3] overflow-hidden rounded-md border-2", active ? "border-pink-500" : "border-transparent")}>
      {src && <img src={src} alt="" className="size-full object-cover" />}
    </button>
  );
}

// ------------------------------------------------------------------ colour detection
const hex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const toRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** k-means on a downsampled image. Returns 4–6 dominant colours, largest cluster first. */
export function kmeans(pixels: number[][], k = 6, iters = 12): { color: number[]; share: number }[] {
  if (!pixels.length) return [];
  // k-means++ style seeding, deterministic
  const cents: number[][] = [pixels[Math.floor(pixels.length / 2)]];
  while (cents.length < k) {
    let far = pixels[0], fd = -1;
    for (const p of pixels) { const d = Math.min(...cents.map((c) => (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2)); if (d > fd) { fd = d; far = p; } }
    cents.push([...far]);
  }
  let assign = new Array(pixels.length).fill(0);
  for (let it = 0; it < iters; it++) {
    assign = pixels.map((p) => { let b = 0, bd = Infinity; cents.forEach((c, i) => { const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2; if (d < bd) { bd = d; b = i; } }); return b; });
    cents.forEach((c, i) => {
      const mem = pixels.filter((_, j) => assign[j] === i);
      if (mem.length) for (let ch = 0; ch < 3; ch++) c[ch] = mem.reduce((s, p) => s + p[ch], 0) / mem.length;
    });
  }
  const out = cents.map((c, i) => ({ color: c, share: assign.filter((a) => a === i).length / pixels.length }));
  // merge near-duplicates (ΔRGB < 24) so the result is 4–6 distinct swatches
  const merged: typeof out = [];
  for (const o of out.sort((a, b) => b.share - a.share)) {
    const m = merged.find((x) => Math.hypot(x.color[0] - o.color[0], x.color[1] - o.color[1], x.color[2] - o.color[2]) < 24);
    if (m) m.share += o.share; else merged.push(o);
  }
  return merged.slice(0, 6);
}

export function nearestMaterial(rgb: number[], cats: MaterialCategory[]) {
  let best = MATERIALS[0], bd = Infinity;
  for (const m of MATERIALS) {
    if (!cats.includes(m.category)) continue;
    const c = toRgb(m.hex); const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

export type Suggestion = { name: string; wall: Material; accent: Material; floor: Material; fabric: Material };
/** Three palettes from the detected colours: tonal, contrast and light-and-airy. Library materials only. */
export function suggestPalettes(colors: number[][]): Suggestion[] {
  if (!colors.length) return [];
  const byL = [...colors].sort((a, b) => lum(b) - lum(a));
  const light = byL[0], dark = byL[byL.length - 1], mid = byL[Math.floor(byL.length / 2)];
  const sat = [...colors].sort((a, b) => (Math.max(...b) - Math.min(...b)) - (Math.max(...a) - Math.min(...a)))[0];
  const paint: MaterialCategory[] = ["paint"], floor: MaterialCategory[] = ["floor", "stone"], fab: MaterialCategory[] = ["fabric"];
  return [
    { name: "Tonal", wall: nearestMaterial(light, paint), accent: nearestMaterial(mid, paint), floor: nearestMaterial(mid, floor), fabric: nearestMaterial(sat, fab) },
    { name: "Contrast", wall: nearestMaterial(light, paint), accent: nearestMaterial(sat, paint), floor: nearestMaterial(dark, floor), fabric: nearestMaterial(dark, fab) },
    { name: "Light & airy", wall: nearestMaterial([Math.min(255, light[0] + 20), Math.min(255, light[1] + 20), Math.min(255, light[2] + 20)], paint), accent: nearestMaterial(light, paint), floor: nearestMaterial(light, floor), fabric: nearestMaterial(mid, fab) },
  ];
}

export function ColourDetect({ onApply }: { onApply: (s: Suggestion) => void }) {
  const [img, setImg] = React.useState<string | null>(null);
  const [colors, setColors] = React.useState<{ color: number[]; share: number }[]>([]);
  const file = (f: File) => {
    const url = URL.createObjectURL(f);
    setImg(url);
    const im = new Image();
    im.onload = () => {
      const s = 64, c = document.createElement("canvas"); c.width = s; c.height = s;
      const g = c.getContext("2d")!; g.drawImage(im, 0, 0, s, s);
      const d = g.getImageData(0, 0, s, s).data; const px: number[][] = [];
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) px.push([d[i], d[i + 1], d[i + 2]]);
      setColors(kmeans(px, 6));
    };
    im.src = url;
  };
  const sugg = suggestPalettes(colors.map((c) => c.color));
  return (
    <div className="space-y-2" data-testid="colour-detect">
      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border p-2 text-xs text-muted-foreground hover:border-pink-500/50">
        <ImageUp className="size-4" /> {img ? "Choose another photo" : "Upload a room or mood photo to detect colours"}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && file(e.target.files[0])} data-testid="colour-file" />
      </label>
      {img && <img src={img} alt="Uploaded reference" className="max-h-28 w-full rounded-md object-cover" />}
      {!!colors.length && (
        <div className="flex h-8 overflow-hidden rounded-md" data-testid="detected-colours">
          {colors.map((c, i) => <span key={i} title={`${hex(c.color)} · ${Math.round(c.share * 100)}%`} style={{ background: hex(c.color), flex: Math.max(c.share, 0.08) }} />)}
        </div>
      )}
      {sugg.map((s) => (
        <button key={s.name} onClick={() => onApply(s)} className="flex w-full items-center gap-2 rounded-lg border border-border p-2 text-left text-xs hover:border-pink-500/50" data-testid="palette-suggestion">
          <span className="flex gap-0.5">{[s.wall, s.accent, s.floor, s.fabric].map((m) => <Swatch key={m.id} m={m} className="size-5" />)}</span>
          <span><b>{s.name}</b><span className="block text-muted-foreground">{s.wall.name} · {s.accent.name} · {s.floor.name}</span></span>
        </button>
      ))}
    </div>
  );
}

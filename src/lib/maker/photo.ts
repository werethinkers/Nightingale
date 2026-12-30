// Reads the photo on this device: shrinks it for the project and picks out the product's main colour.
// A photo has no scale, so it is never used to guess a size.
import { PALETTE, WOODS } from "./model";

export type Photo = { url: string; w: number; h: number; color: string; wood: string; /** Exact fabric colour, and a strong second colour such as piping, if there is one. */ fabric?: string; accent?: string | null; darkWood?: boolean };
type Lab = [number, number, number];
export function lab(r: number, g: number, b: number): Lab {
  const f = (v: number) => { const q = v / 255; return q > 0.04045 ? ((q + 0.055) / 1.055) ** 2.4 : q / 12.92; }, R = f(r), G = f(g), B = f(b), k = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = k((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = k(R * 0.2126 + G * 0.7152 + B * 0.0722), z = k((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const hexLab = (h: string) => lab(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)), dist = (a: Lab, b: Lab) => Math.hypot((a[0] - b[0]) * 0.6, a[1] - b[1], a[2] - b[2]);

/** Main colour of the middle of the picture, ignoring anything that looks like the background at its edges. */
export function mainColour(px: Uint8ClampedArray, n: number): { color: string; wood: string } {
  const at = (x: number, y: number) => { const i = (y * n + x) * 4; return lab(px[i], px[i + 1], px[i + 2]); }, edge: Lab[] = [];
  for (let i = 0; i < n; i += 2) edge.push(at(i, 0), at(0, i), at(n - 1, i));
  const pick = (set: { v: string; hex: string }[]) => {
    const L = set.map((s) => hexLab(s.hex)), score = set.map(() => 0);
    for (let y = Math.floor(n * 0.25); y < n * 0.85; y++) for (let x = Math.floor(n * 0.2); x < n * 0.8; x++) { const c = at(x, y), bg = edge.filter((e) => dist(e, c) < 9).length / edge.length; let b = 0; L.forEach((q, i) => { if (dist(q, c) < dist(L[b], c)) b = i; }); score[b] += (1 - bg) ** 2 * (1 + Math.hypot(c[1], c[2]) / 40); }
    return set[score.indexOf(Math.max(...score))].v;
  };
  return { color: pick(PALETTE as { v: string; hex: string }[]), wood: pick(WOODS as { v: string; hex: string }[]) };
}

const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
/** The fabric's own colour, a contrasting trim colour and whether the base is dark wood, from an n by n copy of the photo. */
export function finishes(px: Uint8ClampedArray, n: number): { fabric: string; accent: string | null; darkWood: boolean } {
  type P = { rgb: number[]; l: Lab; x: number; y: number }; const all: P[] = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, rgb = [px[i], px[i + 1], px[i + 2]]; all.push({ rgb, l: lab(rgb[0], rgb[1], rgb[2]), x: x / n, y: y / n }); }
  const chroma = (p: P) => Math.hypot(p.l[1], p.l[2]), mid = all.filter((p) => p.x > 0.18 && p.x < 0.82 && p.y > 0.28 && p.y < 0.75), edge = all.filter((p) => p.x < 0.03 || p.x > 0.97 || p.y < 0.03).filter((_, i) => i % 5 === 0);
  // the biggest group of similar colours in the middle that is not the wall behind
  const bins = new Map<string, { n: number; p: P[] }>(); for (const p of mid) { const far = 1 - edge.filter((e) => dist(e.l, p.l) < 5).length / Math.max(1, edge.length), k = `${Math.round(p.l[1] / 9)},${Math.round(p.l[2] / 9)}`, b = bins.get(k) ?? { n: 0, p: [] }; if (p.l[0] > 12) { b.n += 0.25 + far; b.p.push(p); } bins.set(k, b); }
  const main = [...bins.values()].sort((a, b) => b.n - a.n)[0].p.sort((a, b) => a.l[0] - b.l[0]), lit = main.slice(Math.floor(main.length * 0.55), Math.max(1, Math.ceil(main.length * 0.85))), mean = (s: P[]) => [0, 1, 2].map((i) => s.reduce((q, p) => q + p.rgb[i], 0) / Math.max(1, s.length)), base = mean(lit.length ? lit : main), bl = lab(base[0], base[1], base[2]);
  const strong = all.filter((p) => p.y > 0.12 && p.y < 0.9 && p.x > 0.05 && p.x < 0.95 && chroma(p) > 30 && Math.hypot(p.l[1] - bl[1], p.l[2] - bl[2]) > 32), hue = (p: P) => Math.atan2(p.l[2], p.l[1]), bucket = new Map<number, P[]>(); for (const p of strong) { const k = Math.round(hue(p) / 0.5); bucket.set(k, [...(bucket.get(k) ?? []), p]); }
  const top = [...bucket.values()].sort((a, b) => b.length - a.length)[0] ?? [], share = top.length / all.length, best = top.sort((a, b) => chroma(b) - chroma(a)).slice(0, Math.max(1, Math.ceil(top.length * 0.4)));
  const low = all.filter((p) => p.y > 0.5 && p.y < 0.92 && p.x > 0.05 && p.x < 0.95), dark = low.filter((p) => p.l[0] < 26 && chroma(p) < 22).length / Math.max(1, low.length);
  return { fabric: hex(base), accent: share > 0.004 && share < 0.16 ? hex(mean(best)) : null, darkWood: dark > 0.008 };
}

export async function readPhoto(file: Blob): Promise<Photo> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file isn't a picture. Choose a JPG, PNG or WebP photo.");
  const img = await createImageBitmap(file).catch(() => { throw new Error("This picture type can't be opened here. Save it as a JPG and try again."); });
  if (Math.min(img.width, img.height) < 200) throw new Error("This picture is too small to work from. Use one at least 200 pixels wide.");
  const k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const s = document.createElement("canvas"); s.width = s.height = 56; const q = s.getContext("2d", { willReadFrequently: true })!; q.drawImage(c, 0, 0, 56, 56);
  const m = document.createElement("canvas"); m.width = m.height = 180; const big = m.getContext("2d", { willReadFrequently: true })!; big.drawImage(c, 0, 0, 180, 180);
  return { url: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height, ...mainColour(q.getImageData(0, 0, 56, 56).data, 56), ...finishes(big.getImageData(0, 0, 180, 180).data, 180) };
}

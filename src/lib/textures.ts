"use client";
// Procedural textures drawn on canvas: every library material and all 40 rugs, no image downloads.
// The same canvases feed three.js (CanvasTexture) and the 2D plan (data URLs), so they match.
import type { Material } from "./library";
import { rugById, type Rug } from "./library";

const canvasCache = new Map<string, HTMLCanvasElement>();
const urlCache = new Map<string, string>();

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

export function materialCanvas(m: Material, size = 256): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${m.id}:${size}`;
  if (canvasCache.has(key)) return canvasCache.get(key)!;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = rng(m.id.length * 97 + m.id.charCodeAt(0));
  const S = size;
  g.fillStyle = m.hex; g.fillRect(0, 0, S, S);
  switch (m.pattern) {
    case "wood": case "herringbone": {
      if (m.pattern === "herringbone") {
        const w = S / 8, l = S / 2;
        for (let y = -l; y < S + l; y += w) for (let x = -l; x < S + l; x += l) {
          g.save(); g.translate(x + ((y / w) % 2 ? l / 2 : 0), y); g.rotate(Math.PI / 4);
          g.fillStyle = shade(m.hex, 0.85 + r() * 0.3); g.fillRect(0, 0, l, w - 1); g.restore();
        }
      } else {
        const rows = 8;
        for (let i = 0; i < rows; i++) {
          g.fillStyle = shade(m.hex, 0.86 + r() * 0.26); g.fillRect(0, (i * S) / rows, S, S / rows - 1);
          for (let k = 0; k < 6; k++) { g.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.06})`; g.beginPath(); const y = (i + r()) * (S / rows); g.moveTo(0, y); g.bezierCurveTo(S / 3, y + r() * 4 - 2, (2 * S) / 3, y + r() * 4 - 2, S, y); g.stroke(); }
          g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(((i * 0.37 + r() * 0.3) % 1) * S, (i * S) / rows, 1, S / rows);
        }
      }
      break;
    }
    case "tile": case "clay-tile": {
      const n = m.pattern === "clay-tile" ? 4 : 2;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = shade(m.hex, 0.93 + r() * 0.14); g.fillRect((i * S) / n, (j * S) / n, S / n, S / n); }
      g.strokeStyle = "rgba(0,0,0,0.22)"; g.lineWidth = 2;
      for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo((i * S) / n, 0); g.lineTo((i * S) / n, S); g.moveTo(0, (i * S) / n); g.lineTo(S, (i * S) / n); g.stroke(); }
      break;
    }
    case "stone": case "terrazzo": {
      if (m.pattern === "terrazzo") for (let i = 0; i < 260; i++) { g.fillStyle = shade(["#ffffff", "#7a7a7a", "#c9a46a", "#3c3e42"][i % 4], 0.9 + r() * 0.2); g.beginPath(); g.ellipse(r() * S, r() * S, 1 + r() * 4, 1 + r() * 3, r() * 3, 0, 7); g.fill(); }
      else for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(${r() > 0.5 ? "255,255,255" : "60,60,60"},${0.12 + r() * 0.15})`; g.lineWidth = 0.5 + r() * 1.5; g.beginPath(); g.moveTo(r() * S, 0); g.bezierCurveTo(r() * S, r() * S, r() * S, r() * S, r() * S, S); g.stroke(); }
      g.strokeStyle = "rgba(0,0,0,0.12)"; g.strokeRect(0.5, 0.5, S - 1, S - 1);
      break;
    }
    case "grass": for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${30 + r() * 40},${90 + r() * 60},${30 + r() * 30},0.6)`; g.fillRect(r() * S, r() * S, 1.5, 4); } break;
    case "fabric": case "block-print": {
      for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + (y % 4 ? 0 : 0.04)})`; g.fillRect(0, y, S, 1); }
      for (let x = 0; x < S; x += 2) { g.fillStyle = "rgba(255,255,255,0.03)"; g.fillRect(x, 0, 1, S); }
      if (m.pattern === "block-print") for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = shade(m.hex, 0.55); const cx = (i + 0.5) * (S / 4), cy = (j + 0.5) * (S / 4); for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(cx + Math.cos(k) * 10, cy + Math.sin(k) * 10, 7, 3, k, 0, 7); g.fill(); } g.fillStyle = "#EFE0C2"; g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill(); }
      break;
    }
    case "metal": { const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, shade(m.hex, 1.25)); gr.addColorStop(0.5, m.hex); gr.addColorStop(1, shade(m.hex, 0.75)); g.fillStyle = gr; g.fillRect(0, 0, S, S); for (let y = 0; y < S; y++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(0, y, S, 1); } break; }
    case "blue-pottery": {
      g.fillStyle = "#F3EEE3"; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const cx = (i + 0.5) * (S / 2), cy = (j + 0.5) * (S / 2);
        g.strokeStyle = m.hex; g.lineWidth = 3; g.strokeRect(i * (S / 2) + 4, j * (S / 2) + 4, S / 2 - 8, S / 2 - 8);
        for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? m.hex : "#4FA3C7"; g.beginPath(); g.ellipse(cx + Math.cos((k * Math.PI) / 4) * 22, cy + Math.sin((k * Math.PI) / 4) * 22, 14, 6, (k * Math.PI) / 4, 0, 7); g.fill(); }
        g.fillStyle = "#1F3F73"; g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
      }
      break;
    }
    case "madhubani": {
      g.fillStyle = "#F1E5C6"; g.fillRect(0, 0, S, S);
      g.strokeStyle = "#1a1a1a"; g.lineWidth = 2; g.strokeRect(6, 6, S - 12, S - 12); g.strokeRect(14, 14, S - 28, S - 28);
      for (let k = 0; k < 3; k++) { const y = S * (0.3 + k * 0.2); g.fillStyle = [m.hex, "#2E6B4F", "#D9A93E"][k]; g.beginPath(); g.ellipse(S / 2, y, S * 0.25, S * 0.07, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(S / 2 + S * 0.25, y); g.lineTo(S / 2 + S * 0.33, y - 12); g.lineTo(S / 2 + S * 0.33, y + 12); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#111"; g.beginPath(); g.arc(S / 2 - S * 0.16, y - 3, 3, 0, 7); g.fill(); }
      break;
    }
    default: for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.03})`; g.fillRect(r() * S, r() * S, 2, 2); }
  }
  canvasCache.set(key, c);
  return c;
}

export function rugCanvas(rug: Rug, size = 512): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${rug.id}:${size}`;
  if (canvasCache.has(key)) return canvasCache.get(key)!;
  const c = document.createElement("canvas"); c.width = size; c.height = Math.round(size * 1.5);
  const g = c.getContext("2d")!;
  const W = c.width, H = c.height, [a, b, d] = rug.colors, r = rng(rug.seed + 11);
  g.fillStyle = a; g.fillRect(0, 0, W, H);
  switch (rug.style) {
    case "geometric": {
      const n = 4 + (rug.seed % 3), cw = W / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < Math.ceil(H / cw); j++) {
        g.fillStyle = (i + j) % 2 ? b : d; const x = i * cw, y = j * cw;
        switch (rug.seed % 4) {
          case 0: g.beginPath(); g.moveTo(x + cw / 2, y); g.lineTo(x + cw, y + cw / 2); g.lineTo(x + cw / 2, y + cw); g.lineTo(x, y + cw / 2); g.fill(); break;
          case 1: g.beginPath(); g.arc(x + cw / 2, y + cw / 2, cw / 3, 0, 7); g.fill(); break;
          case 2: g.beginPath(); g.moveTo(x, y + cw); g.lineTo(x + cw / 2, y); g.lineTo(x + cw, y + cw); g.fill(); break;
          default: g.fillRect(x + cw / 6, y + cw / 6, (cw * 2) / 3, (cw * 2) / 3);
        }
      }
      break;
    }
    case "persian": {
      g.fillStyle = b; g.fillRect(0, 0, W, H); g.fillStyle = a; g.fillRect(W * 0.1, H * 0.07, W * 0.8, H * 0.86);
      g.strokeStyle = d; g.lineWidth = 6; g.strokeRect(W * 0.06, H * 0.04, W * 0.88, H * 0.92); g.strokeRect(W * 0.13, H * 0.09, W * 0.74, H * 0.82);
      g.fillStyle = b; g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.22, H * 0.2, 0, 0, 7); g.fill();
      g.fillStyle = d; g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.1, H * 0.09, 0, 0, 7); g.fill();
      for (let i = 0; i < 70; i++) { g.fillStyle = [b, d][i % 2]; g.beginPath(); g.ellipse(W * (0.16 + r() * 0.68), H * (0.12 + r() * 0.76), 6, 3, r() * 3, 0, 7); g.fill(); }
      for (const [cx, cy] of [[0.2, 0.15], [0.8, 0.15], [0.2, 0.85], [0.8, 0.85]]) { g.fillStyle = d; g.beginPath(); g.arc(W * cx, H * cy, W * 0.06, 0, 7); g.fill(); }
      break;
    }
    case "moroccan": {
      g.strokeStyle = b; g.lineWidth = 5; const s = W / 4;
      for (let x = -s; x < W + s; x += s) for (let y = -s; y < H + s; y += s * 1.4) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + s / 2, y + s * 0.7); g.lineTo(x, y + s * 1.4); g.lineTo(x - s / 2, y + s * 0.7); g.closePath(); g.stroke(); }
      for (let i = 0; i < 12; i++) { g.fillStyle = d; g.fillRect(r() * W, r() * H, 10, 10); }
      break;
    }
    case "dhurrie": {
      const n = 10 + (rug.seed % 6);
      for (let i = 0; i < n; i++) { g.fillStyle = [a, b, d][i % 3]; g.fillRect(0, (i * H) / n, W, H / n); if (i % 3 === 1) for (let x = 0; x < W; x += 24) { g.fillStyle = a; g.beginPath(); g.moveTo(x, (i * H) / n + 4); g.lineTo(x + 12, ((i + 0.5) * H) / n); g.lineTo(x, ((i + 1) * H) / n - 4); g.fill(); } }
      break;
    }
    case "plain": for (let i = 0; i < 6000; i++) { g.fillStyle = [b, d][i % 2]; g.globalAlpha = 0.35; g.fillRect(r() * W, r() * H, 3, 2); } g.globalAlpha = 1; break;
    case "botanical": {
      for (let i = 0; i < 26; i++) {
        const x = r() * W, y = r() * H, rot = r() * 6;
        g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = i % 3 ? b : d;
        g.beginPath(); g.ellipse(0, 0, 34, 12, 0, 0, 7); g.fill(); g.strokeStyle = a; g.lineWidth = 2; g.beginPath(); g.moveTo(-34, 0); g.lineTo(34, 0); g.stroke(); g.restore();
      }
      break;
    }
  }
  // fringe
  g.fillStyle = "rgba(255,255,255,0.7)"; for (let x = 0; x < W; x += 8) { g.fillRect(x, 0, 2, 10); g.fillRect(x, H - 10, 2, 10); }
  canvasCache.set(key, c);
  return c;
}

export function rugUrl(id?: string) {
  const rug = rugById(id);
  if (urlCache.has(rug.id)) return urlCache.get(rug.id)!;
  const c = rugCanvas(rug, 192);
  const u = c?.toDataURL("image/png") ?? "";
  if (u) urlCache.set(rug.id, u);
  return u;
}
export function materialUrl(m: Material) {
  if (urlCache.has(m.id)) return urlCache.get(m.id)!;
  const c = materialCanvas(m, 96);
  const u = c?.toDataURL("image/png") ?? "";
  if (u) urlCache.set(m.id, u);
  return u;
}

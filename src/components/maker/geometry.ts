// Shapes, cloth and pictures for the 3D view and for the exploded picture on the design sheet.
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Finish } from "@/lib/maker/spec";
import { hexOf, type Design, type Part, type V3 } from "@/lib/maker/model";
import { spreadOf, type Shot, type Views } from "@/lib/maker/sheets";
import { VIEW, type ViewName } from "@/lib/maker/lines";

const rng = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function canvas(size: number, paint: (g: CanvasRenderingContext2D, r: () => number) => void, seed = 7) { const c = document.createElement("canvas"); c.width = c.height = size; paint(c.getContext("2d")!, rng(seed)); return c; }
const kept = new Map<string, THREE.Texture>();
function texture(key: string, make: () => HTMLCanvasElement, colour = true) { let t = kept.get(key); if (!t) { t = new THREE.CanvasTexture(make()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; kept.set(key, t); if (kept.size > 30) { const k = kept.keys().next().value!; kept.delete(k); } } return t; }

/** A quiet wood grain, tinted by each wood's colour. */
const woodGrain = () => texture("wood", () => canvas(256, (g, r) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { const y = r() * 256; g.strokeStyle = `rgba(60,30,10,${0.05 + r() * 0.13})`; g.lineWidth = 0.5 + r() * 2; g.beginPath(); for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x / 40 + i) * 3); g.stroke(); } }));
/** Height map for each fabric: loops for bouclé, threads for weaves, a soft grain for leather. */
const relief = (cloth: string) => texture(`relief-${cloth}`, () => canvas(512, (g, r) => {
  g.fillStyle = "#808080"; g.fillRect(0, 0, 512, 512);
  if (cloth === "boucle") for (let i = 0; i < 9000; i++) { const x = r() * 512, y = r() * 512, a = 2 + r() * 4.5, v = Math.floor(90 + r() * 150); g.strokeStyle = `rgba(${v},${v},${v},.55)`; g.lineWidth = 1 + r() * 1.6; g.beginPath(); g.arc(x, y, a, r() * 6, r() * 6 + 2.5); g.stroke(); }
  else if (cloth === "leather") for (let i = 0; i < 5000; i++) { const v = Math.floor(100 + r() * 60); g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.ellipse(r() * 512, r() * 512, 2 + r() * 5, 1 + r() * 3, r() * 3, 0, 7); g.fill(); }
  else if (cloth === "velvet") for (let i = 0; i < 16000; i++) { const v = Math.floor(105 + r() * 50); g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(r() * 512, r() * 512, 1.5, 3); }
  else { const s = cloth === "linen" ? 6 : 4; for (let y = 0; y < 512; y += s) for (let x = 0; x < 512; x += s) { const up = (x / s + y / s) % 2 === 0, v = Math.floor((up ? 165 : 95) + r() * 40); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, s - 0.8, s - 0.8); } }
}, 11), false);
/** Loose brush marks in the accent colour on the main fabric. */
const strokes = (base: string, ink: string) => texture(`print-${base}-${ink}`, () => canvas(1024, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26; i++) { const x = ((i % 5) + 0.2 + r() * 0.6) * 205, y = (Math.floor(i / 5) + 0.2 + r() * 0.6) * 180, a = -0.9 + r() * 1.5, len = 190 + r() * 190, w = 44 + r() * 60; for (const [dx, dy] of [[0, 0], [1024, 0], [-1024, 0], [0, 1024], [0, -1024]]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); const q = rng(97 + i * 131); for (let k = 0; k < 80; k++) { const v = (k / 79 - 0.5) * w, s = -len / 2 + q() * 34, e = len / 2 - q() * 60; g.strokeStyle = ink; g.globalAlpha = 0.55 + q() * 0.45; g.lineWidth = 0.8 + q() * 2.6; g.beginPath(); g.moveTo(s, v + Math.sin(s / 60) * 9); g.quadraticCurveTo(0, v + (q() - 0.5) * 12 - 10, e, v + Math.sin(e / 50) * 12); g.stroke(); } g.restore(); } }
}, 23));

type Ink = [string, string];
/** Surfaces a photo can show: striped and veined stone, embossed skins, cane, brushed metal. `size` is one repeat in metres. */
const SURFACE: Partial<Record<Finish["look"], { size: number; paint?: (g: CanvasRenderingContext2D, r: () => number, ink: Ink) => void; bump?: (g: CanvasRenderingContext2D, r: () => number) => void; depth?: number }>> = {
  stripes: { size: 0.5, paint: (g, r, [a, b]) => { g.fillStyle = a; g.fillRect(0, 0, 512, 512); g.fillStyle = b; for (const [x, y, w, h, n] of [[0, 0, 256, 512, 9], [256, 0, 256, 256, 7], [256, 256, 256, 256, 7]]) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w / 2, y + h / 2); g.rotate(x ? (y ? 0.55 : -0.75) : 1.05); for (let i = -n; i <= n; i++) { const t = 9 + r() * 12; g.fillRect(-500, i * 40 + r() * 9, 1000, t); } g.restore(); } } },
  veins: { size: 0.8, paint: (g, r, [a, b]) => { g.fillStyle = a; g.fillRect(0, 0, 512, 512); g.strokeStyle = b; for (let i = 0; i < 16; i++) { g.globalAlpha = 0.12 + r() * 0.5; g.lineWidth = 0.6 + r() * 3; let x = r() * 512, y = r() * 512; const t = 0.5 + r() * 0.7; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { x += Math.cos(t + (r() - 0.5) * 1.5) * 32; y += Math.sin(t + (r() - 0.5) * 1.5) * 32; g.lineTo(x, y); } g.stroke(); } g.globalAlpha = 1; } },
  speckle: { size: 0.4, paint: (g, r, [a, b]) => { g.fillStyle = a; g.fillRect(0, 0, 512, 512); g.fillStyle = b; for (let i = 0; i < 420; i++) { g.globalAlpha = 0.35 + r() * 0.65; g.beginPath(); g.ellipse(r() * 512, r() * 512, 1.5 + r() * 7, 1 + r() * 4, r() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; } },
  cane: { size: 0.06, paint: (g, _r, [a, b]) => { g.fillStyle = b; g.fillRect(0, 0, 512, 512); g.strokeStyle = a; g.lineWidth = 34; for (let i = 0; i <= 4; i++) { const k = i * 128; for (const l of [[k, 0, k, 512], [0, k, 512, k]]) { g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); g.stroke(); } } g.lineWidth = 20; for (let i = -4; i <= 8; i++) { g.beginPath(); g.moveTo(i * 128 + 64, 0); g.lineTo(i * 128 + 576, 512); g.moveTo(i * 128 + 64, 0); g.lineTo(i * 128 - 448, 512); g.stroke(); } } },
  crocodile: { size: 0.36, depth: 3, paint: (g, r, [a, b]) => scales(g, r, b, a), bump: (g, r) => scales(g, r, "#101010", "#d8d8d8") },
  shagreen: { size: 0.09, depth: 2.5, bump: (g, r) => { g.fillStyle = "#606060"; g.fillRect(0, 0, 512, 512); for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) { const v = 150 + r() * 90; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc((i + (j % 2) / 2) * 21.33 + 10, j * 21.33 + 10, 6 + r() * 4, 0, 7); g.fill(); } } },
  brushed: { size: 0.25, depth: 0.6, bump: (g, r) => { g.fillStyle = "#808080"; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 2600; i++) { const v = 90 + r() * 90; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(r() * 512 - 80, r() * 512, 90 + r() * 240, 1); } } },
};
/** Rows of uneven scales, the way an embossed skin looks. */
function scales(g: CanvasRenderingContext2D, r: () => number, gap: string, face: string) {
  g.fillStyle = gap; g.fillRect(0, 0, 512, 512); const cols = 7, w = 512 / cols;
  for (let i = 0; i < cols; i++) { const cuts = [0]; while (cuts[cuts.length - 1] < 440) cuts.push(cuts[cuts.length - 1] + 46 + r() * 58); cuts.push(512); const lean = (r() - 0.5) * 16;
    for (let j = 1; j < cuts.length; j++) { const y0 = cuts[j - 1] + 3, y1 = cuts[j] - 3, x0 = i * w + 2 + r() * 5, x1 = (i + 1) * w - 2 - r() * 5, m = (x0 + x1) / 2, q = g.createRadialGradient(m, (y0 + y1) / 2, 4, m, (y0 + y1) / 2, w * 0.75); q.addColorStop(0, face); q.addColorStop(0.7, face); q.addColorStop(1, gap); g.fillStyle = q; g.beginPath(); g.moveTo(x0 + 6, y0); g.quadraticCurveTo(m, y0 - 3 + lean / 4, x1 - 6, y0 + lean / 3); g.quadraticCurveTo(x1 + 3, (y0 + y1) / 2, x1 - 6, y1 + lean / 3); g.quadraticCurveTo(m, y1 + 3, x0 + 6, y1); g.quadraticCurveTo(x0 - 3, (y0 + y1) / 2, x0 + 6, y0); g.fill(); } }
}
/** Lay a pattern round a turned part, flat across its ends, at true scale. */
function wrapRound(g: THREE.BufferGeometry, size: number) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2); let R = 0; for (let i = 0; i < p.count; i++) R = Math.max(R, Math.hypot(p.getX(i), p.getZ(i)));
  for (let i = 0; i < p.count; i += 3) { const flat = Math.abs(n.getY(i)) + Math.abs(n.getY(i + 1)) + Math.abs(n.getY(i + 2)) > 2.4; let a0 = 0; for (let k = 0; k < 3; k++) { const j = i + k, x = p.getX(j), y = p.getY(j), z = p.getZ(j); if (flat) { uv[j * 2] = x / size; uv[j * 2 + 1] = z / size; continue; } let a = Math.atan2(z, x); if (k) { while (a - a0 > Math.PI) a -= 2 * Math.PI; while (a0 - a > Math.PI) a += 2 * Math.PI; } else a0 = a; uv[j * 2] = (a * R) / size; uv[j * 2 + 1] = y / size; } }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}
function lookOf(d: Design, p: Part, f: Finish, picked: boolean) {
  const cloth = ["weave", "boucle", "velvet", "linen", "leather"].includes(f.look), s = SURFACE[f.look], metal = f.look === "brushed" || ["metal", "brass", "stainless", "aluminium"].includes(p.mat) && f.look === "plain" && f.shine !== "matt", see = f.look === "glass", ink: Ink = [f.colour, f.colour2];
  const m = new THREE.MeshPhysicalMaterial({ color: s?.paint || f.look === "print" ? "#ffffff" : f.colour, metalness: metal ? 0.72 : 0, envMapIntensity: metal ? 2.4 : 1, roughness: cloth && f.look !== "leather" ? 0.95 : { matt: 0.85, satin: metal ? 0.36 : 0.5, gloss: 0.2, mirror: 0.08 }[f.shine], clearcoat: !metal && !cloth && f.shine === "mirror" ? 1 : !metal && !cloth && f.shine === "gloss" ? 0.6 : 0, clearcoatRoughness: 0.12, side: p.wall || see ? THREE.DoubleSide : THREE.FrontSide, transparent: see, opacity: see ? 0.32 : 1, emissive: picked ? "#B4492D" : "#000000", emissiveIntensity: picked ? 0.35 : 0,
    map: s?.paint ? texture(`s-${f.look}-${ink.join()}`, () => canvas(512, (g, r) => s.paint!(g, r, ink))) : f.look === "wood" ? woodGrain() : f.look === "print" ? strokes(f.colour, f.colour2) : null });
  if (cloth) { m.bumpMap = relief(f.look); m.bumpScale = { boucle: 4.5, linen: 2.5, leather: 0.8, velvet: 0.7 }[f.look as string] ?? 1; if (f.look === "velvet") { m.sheen = 1; m.sheenRoughness = 0.4; m.sheenColor = new THREE.Color(f.colour); } }
  else if (s?.bump) { m.bumpMap = texture(`b-${f.look}`, () => canvas(512, s.bump!), false); m.bumpScale = s.depth ?? 1; }
  return m;
}
/** Lay the cloth on from whichever side each face looks at, at true scale: one repeat is `size` metres. */
function wrapCloth(g: THREE.BufferGeometry, size: number) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) { let nx = 0, ny = 0, nz = 0; for (let k = 0; k < 3; k++) { nx += Math.abs(n.getX(i + k)); ny += Math.abs(n.getY(i + k)); nz += Math.abs(n.getZ(i + k)); } for (let k = 0; k < 3; k++) { const j = i + k, x = p.getX(j), y = p.getY(j), z = p.getZ(j), [u, v] = nx > ny && nx > nz ? [z, y] : ny > nz ? [x, z] : [x, y]; uv[j * 2] = u / size; uv[j * 2 + 1] = v / size; } }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}
/** The part as a mesh, in metres, centred on its own middle. */
export function geometryOf(p: Part): THREE.BufferGeometry {
  if (!p.look) return bare(p); const f = p.look.look, size = f === "print" ? 0.9 : SURFACE[f]?.size ?? 0.3; let g = bare(p); if (g.index) g = g.toNonIndexed();
  const tube = p.shape === "round" && p.axis !== "x" || (p.mesh && Math.abs(p.size[0] - p.size[2]) < 1 && ["crocodile", "shagreen", "cane", "leather"].includes(f) && !p.copies); return tube ? wrapRound(g, size) : wrapCloth(g, size);
}
function bare(p: Part): THREE.BufferGeometry {
  const [w, h, d] = p.size.map((v) => v / 1000) as V3; let g: THREE.BufferGeometry;
  if (p.mesh) { const v: number[] = []; for (const f of p.mesh.f) for (let i = 2; i < f.length; i++) for (const k of [f[0], f[i - 1], f[i]]) v.push(...p.mesh.v[k].map((q) => q / 1000)); g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3)); g = toCreasedNormals(g, p.mat === "cushion" || p.mat === "cover" ? 1.15 : 0.6); }
  else if (p.shape === "soft") g = new RoundedBoxGeometry(w, h, d, 4, Math.min(0.035, Math.min(w, h, d) * 0.3)).toNonIndexed();
  else if (p.shape === "round" && p.profile) { g = new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...p.profile.map(([r, y]) => new THREE.Vector2(r / 1000, y / 1000)), new THREE.Vector2(0, p.profile[p.profile.length - 1][1] / 1000)], 48); const len = p.profile[p.profile.length - 1][1] / 1000; g.translate(0, -len / 2, 0); if (p.axis === "x") g.rotateZ(-Math.PI / 2); return g; }
  else if (p.shape === "taper") { g = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * (p.tip ?? 1), 1, 4, 1, false, Math.PI / 4); g.scale(w, h, d); return g; }
  else return new THREE.BoxGeometry(w, h, d);
  return p.mat === "cushion" || p.mat === "cover" || p.role === "wood" || p.role === "frame" ? wrapCloth(g, p.role === "print" ? 0.9 : 0.3) : g;
}
export function materialOf(d: Design, p: Part, picked = false): THREE.MeshStandardMaterial {
  if (p.look) return lookOf(d, p, p.look, picked);
  const color = hexOf(d, p.role), soft = p.mat === "cover" || p.mat === "cushion", cloth = String(d.params.cloth ?? "weave"), print = p.role === "print" && d.params.print === "brush", m = new THREE.MeshPhysicalMaterial({
    color: print ? "#ffffff" : color, roughness: soft ? (cloth === "leather" ? 0.5 : 0.95) : p.role === "metal" ? 0.3 : p.role === "stone" ? 0.22 : p.id === "base" && p.role === "color" ? 0.18 : 0.6, metalness: p.role === "metal" ? 0.85 : 0,
    map: print ? strokes(color, hexOf(d, "accent")) : p.role === "wood" || p.role === "frame" ? woodGrain() : null, side: p.wall ? THREE.DoubleSide : THREE.FrontSide, emissive: picked ? "#B4492D" : "#000000", emissiveIntensity: picked ? 0.35 : 0 });
  if (soft) { m.bumpMap = relief(cloth); m.bumpScale = { boucle: 4.5, linen: 2.5, leather: 0.8, velvet: 0.7 }[cloth] ?? 1; if (cloth === "velvet") { m.sheen = 1; m.sheenRoughness = 0.4; m.sheenColor = new THREE.Color(color); } }
  return m;
}

let studio: { gl: THREE.WebGLRenderer; env: THREE.Texture } | null = null;
/** The exploded picture and the four studio views, for the sheets. */
export const photographs = (d: Design): { shot?: Shot; views: Views } => ({ shot: shoot(d), views: Object.fromEntries((["front", "rear", "side", "top"] as const).flatMap((v) => { const s = shoot(d, 0, false, v); return s ? [[v, s]] : []; })) });
/** A clean picture of the opened-up piece, seen exactly as the line drawing sees it, so labels land on the right parts. */
export function shoot(d: Design, open = 1, paper = false, view: ViewName = "iso"): Shot | undefined {
  try {
    if (!studio) { const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.toneMapping = THREE.NeutralToneMapping; const pm = new THREE.PMREMGenerator(gl); studio = { gl, env: pm.fromScene(new RoomEnvironment(), 0.04).texture }; pm.dispose(); }
    const { gl, env } = studio, scene = new THREE.Scene(), k = spreadOf(d) * open, box = new THREE.Box3(), junk: { dispose: () => void }[] = []; scene.environment = env; scene.environmentIntensity = 0.38;
    for (const p of d.parts.filter((q) => !q.loose && (open > 0 || !q.inner))) { const g = geometryOf(p), m = materialOf(d, p); junk.push(g, m); for (const at of p.at) { const o = new THREE.Mesh(g, m); o.position.set((at[0] + p.explode[0] * k * (at[0] < -1 && p.explode[0] ? -1 : 1)) / 1000, (at[1] + p.explode[1] * k) / 1000, (at[2] + p.explode[2] * k) / 1000); o.castShadow = o.receiveShadow = true; scene.add(o); box.expandByObject(o); } }
    const [u, v, w] = [VIEW[view].u, VIEW[view].v, VIEW[view].w].map((q) => new THREE.Vector3(...q)), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length(), b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }, q = new THREE.Vector3();
    scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { q.fromBufferAttribute(a, i).add(m.position); const x = q.dot(u), y = q.dot(v); b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); } });
    const pad = 0.03; b.x0 -= pad; b.x1 += pad; b.y0 -= pad; b.y1 += pad;
    const cam = new THREE.OrthographicCamera(b.x0 - c.dot(u), b.x1 - c.dot(u), b.y1 - c.dot(v), b.y0 - c.dot(v), 0.01, size * 4); cam.up.copy(v); cam.position.copy(c).addScaledVector(w, size * 1.6); cam.lookAt(c);
    const sun = new THREE.DirectionalLight("#fff6ea", 1.5); sun.position.copy(c).add(new THREE.Vector3(...(view === "rear" ? [0.35, 1.5, -1.1] : view === "side" ? [1.1, 1.5, 0.35] : [-0.35, 1.5, 1.1]) as [number, number, number]).multiplyScalar(size)); sun.target.position.copy(c); if (view !== "iso") { const fill = new THREE.DirectionalLight("#ffffff", view === "rear" || view === "side" ? 1.5 : 0.5); fill.position.copy(c).addScaledVector(w, size); fill.target.position.copy(c); scene.add(fill, fill.target); } sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.1, far: size * 5 }); scene.add(sun, sun.target, new THREE.HemisphereLight("#ffffff", "#c9b69c", 0.35));
    const W = b.x1 - b.x0, H = b.y1 - b.y0, px = 1500 / Math.max(W, H); gl.setPixelRatio(1); gl.setSize(Math.round(W * px), Math.round(H * px), false); gl.setClearColor("#ffffff", paper ? 1 : 0); gl.render(scene, cam);
    const src = paper ? gl.domElement.toDataURL("image/jpeg", 0.9) : gl.domElement.toDataURL("image/png"); junk.forEach((j) => j.dispose()); sun.shadow.map?.dispose();
    return { src, box: { x0: b.x0 * 1000, x1: b.x1 * 1000, y0: b.y0 * 1000, y1: b.y1 * 1000 } };
  } catch { return undefined; }
}

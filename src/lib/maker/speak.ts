// Turns spoken or typed words into changes. English, Hindi and Hinglish. It runs on this device in well under a
// millisecond, so it can be applied to every partial word while the person is still talking.
import { normalize } from "../voice";
import { parseLength } from "../units";
import { check } from "./checks";
import { alter, faceArea, finishKey, freeTemplate, specOf, CUSTOM } from "./free";
import { meshArea } from "./mesh";
import type { Finish, Piece } from "./spec";
import { WOODS, colourName, make, validate, fmt, type EnumDef, type NumDef, type Params, type Template } from "./model";

export type Action = "undo" | "redo" | "reset" | "next" | "back" | "explode" | "assemble" | "front" | "side" | "top" | "turn";
export type Heard = { params: Params; changes: { key: string; text: string }[]; problems: string[]; action?: Action; pieces?: number };

const HINDI: Record<string, string> = {
  "चौड़ाई": "width", "चौड़ा": "wider", "चौड़ी": "wider", "लंबाई": "length", "लम्बाई": "length", "लंबा": "longer", "लंबी": "longer", "ऊंचाई": "height", "ऊँचाई": "height", "ऊंचा": "taller", "ऊँचा": "taller", "ऊंची": "taller", "गहराई": "depth", "गहरा": "deeper",
  "बड़ा": "bigger", "बड़ी": "bigger", "छोटा": "smaller", "छोटी": "smaller", "मोटा": "thicker", "मोटी": "thicker", "पतला": "thinner", "पतली": "thinner", "पतले": "thinner", "कम": "less", "ज्यादा": "more", "ज़्यादा": "more", "बढ़ाओ": "increase", "बढ़ा": "increase", "घटाओ": "decrease", "घटा": "decrease",
  "दरवाजे": "doors", "दरवाज़े": "doors", "दरवाजा": "door", "दराज": "drawers", "ड्रॉअर": "drawer", "सीट": "seat", "सीटर": "seater", "पैर": "legs", "रंग": "colour", "हरा": "green", "हरी": "green", "नीला": "blue", "नीली": "blue", "लाल": "red", "सफेद": "white", "सफ़ेद": "white", "पीला": "yellow", "गुलाबी": "pink", "काला": "black", "भूरा": "brown", "ग्रे": "grey",
  "सागवान": "teak", "शीशम": "sheesham", "अखरोट": "walnut", "संगमरमर": "marble", "फुट": "feet", "फीट": "feet", "इंच": "inches", "मीटर": "metre", "और": "and", "वापस": "undo", "आगे": "next", "एक": "1", "दो": "2", "तीन": "3", "चार": "4", "पांच": "5", "पाँच": "5", "छह": "6", "सात": "7", "आठ": "8", "नौ": "9", "दस": "10", "करो": "", "कर": "", "दो।": "", "को": "", "का": "", "की": "", "के": "", "में": "",
  "वाइड": "wide", "हाइट": "height", "डोर": "door", "डोर्स": "doors", "ग्रीन": "green", "ब्लू": "blue", "आर्म": "arm", "कुशन": "cushion", "सोफा": "sofa", "टीक": "teak", "स्लाइडिंग": "sliding",
};
const ROMAN: Record<string, string> = { chauda: "wider", chaudi: "wider", chaura: "wider", lamba: "longer", lambi: "longer", ooncha: "taller", uncha: "taller", unchi: "taller", gehra: "deeper", gehrai: "depth", mota: "thicker", moti: "thicker", patla: "thinner", patli: "thinner", patle: "thinner", zyada: "more", jyada: "more", kam: "less", badhao: "increase", badha: "increase", ghatao: "decrease", ghata: "decrease", daraz: "drawers", daraaz: "drawers", darwaze: "doors", sangmarmar: "marble", pair: "legs", paon: "legs", aage: "next", bhura: "brown", neeli: "blue", hari: "green", safeed: "white" };

const HUES = /^(green|blue|red|brown|grey|gray|white|yellow|pink|black|orange|cream)$/i;
const COUNT = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function clean(text: string): string {
  const roman = text.normalize("NFC").replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).split(/\s+/).map((w) => { const k = w.replace(/[।,.?!]+$/u, ""); return HINDI[k] ?? HINDI[k.normalize("NFD")] ?? w; }).join(" ");
  const joined = roman.replace(/(\d),(\d{3})\b/g, "$1$2").replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+) and (?:a )?half\b/gi, (_, n: string) => `${COUNT.indexOf(n.toLowerCase()) + 1 || n}.5`).replace(/[;,]| then | phir /gi, " and ").replace(/millimetres?|millimeters?|\bmms?\b/gi, "mm").replace(/centimetres?|centimeters?/gi, "cm").replace(/\bto\b/gi, " ");
  const local = roman !== text.normalize("NFC") || joined.toLowerCase().split(/\s+/).some((w) => ROMAN[w] || /^(karo|kar|kardo|isko|chahiye|banao)$/.test(w));
  const s = ` ${normalize(joined).split(" ").map((w) => ROMAN[w] ?? w).join(" ")} `;
  // "6 feet chauda" means six feet wide; "2 inch aur chauda" means two inches wider
  return local ? s.replace(/ and (wider|longer|taller|deeper|bigger|smaller|thicker|thinner|more|less) /, " more $1 ").replace(/ (wider|longer|taller|deeper) /, (m, w, i, all) => (/ (more|increase|decrease|less) /.test(all) ? m : ` ${w} be `)) : s;
}

const MORE: Record<string, [string, 1 | -1]> = { wider: ["width", 1], broader: ["width", 1], longer: ["width", 1], narrower: ["width", -1], slimmer: ["", -1], taller: ["height", 1], higher: ["height", 1], lower: ["height", -1], shorter: ["height", -1], deeper: ["depth", 1], shallower: ["depth", -1], thicker: ["", 1], fatter: ["", 1], thinner: ["", -1], bigger: ["", 1], larger: ["", 1], smaller: ["", -1], more: ["", 1], less: ["", -1], fewer: ["", -1], increase: ["", 1], raise: ["", 1], extend: ["", 1], decrease: ["", -1], reduce: ["", -1], cut: ["", -1], add: ["", 1], remove: ["", -1], up: ["", 1], down: ["", -1], softer: ["cushion", 1], firmer: ["cushion", -1], extra: ["", 1] };
const has = (t: string, w: string) => t.includes(` ${w} `);
const DIMS: Record<string, string> = { width: "width", wide: "width", height: "height", high: "height", tall: "height", depth: "depth", deep: "depth" };

/** Which setting the words name. The longest name wins, so "seat height" is not read as "height". */
function named(t: string, defs: Template["params"]): { d: Template["params"][number]; w: string } | null {
  let best: { d: Template["params"][number]; w: string } | null = null;
  for (const d of defs) for (const w of d.words) if (has(t, w) && (!best || w.length > best.w.length)) best = { d, w };
  // "arms", "legs", "seats" with a height or width word point at that size of the part
  const part = has(t, "arm") || has(t, "arms") ? "arm" : has(t, "leg") || has(t, "legs") ? "leg" : has(t, "seat") ? "seat" : has(t, "base") ? "base" : has(t, "top") ? "top" : "", size = Object.keys(DIMS).find((w) => has(t, w)), tall = has(t, "taller") || has(t, "higher") || has(t, "lower") || has(t, "shorter") || has(t, "up") || has(t, "down") || (part === "leg" && has(t, "longer"));
  if (part) { const key = `${part}${size ? DIMS[size][0].toUpperCase() + DIMS[size].slice(1) : tall ? "Height" : ""}`, d = defs.find((q) => q.key === key); if (d && (size || tall)) return { d, w: size ?? part }; }
  return best;
}

const STUFFS: [RegExp, Piece["material"], Omit<Finish, "id">][] = [
  [/ (marble|stone|granite) /, "stone", { name: "White marble", look: "veins", colour: "#ECE8E0", colour2: "#8F8A82", shine: "gloss" }], [/ terrazzo /, "stone", { name: "Terrazzo", look: "speckle", colour: "#E8E2D6", colour2: "#9A6B52", shine: "gloss" }], [/ glass /, "glass", { name: "Clear glass", look: "glass", colour: "#BFD8D2", colour2: "#BFD8D2", shine: "mirror" }],
  [/ (brass|gold|golden) /, "brass", { name: "Brushed brass", look: "brushed", colour: "#B4975A", colour2: "#B4975A", shine: "satin" }], [/ (stainless|chrome|silver) /, "stainless", { name: "Stainless steel", look: "brushed", colour: "#B9BCBE", colour2: "#B9BCBE", shine: "gloss" }], [/ (steel|iron|metal) /, "steel", { name: "Black steel", look: "plain", colour: "#2B2A29", colour2: "#2B2A29", shine: "matt" }],
  ...(["leather", "velvet", "boucle", "linen"] as const).map((l): [RegExp, Piece["material"], Omit<Finish, "id">] => [new RegExp(` ${l} `), "upholstery", { name: l[0].toUpperCase() + l.slice(1), look: l, colour: "", colour2: "", shine: "matt" }]),
];
/** Spoken changes to a described piece without the AI: sizes, colours, materials and taking parts away. */
export function hearFree(t: Template, from: Params, text: string): Heard {
  const first = hear({ ...t, id: "plain", params: t.params.filter((p) => p.kind === "num") }, from, text); if (first.action || first.pieces) return first;
  const out: Heard = { params: { ...from }, changes: [], problems: [] }, stem = (w: string) => w.replace(/s$/, "");
  for (const raw of clean(text).split(/ and | but /)) {
    const c = ` ${raw.trim()} `, said = c.trim().split(" ").map(stem), s = specOf(out.params), now = freeTemplate(out.params); if (!c.trim() || !s || !now) continue;
    const hit = s.parts.filter((p) => !p.hidden).map((p) => ({ p, n: p.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && w !== "table" && said.includes(stem(w))).length })).filter((q) => q.n), best = Math.max(0, ...hit.map((q) => q.n)), parts = hit.filter((q) => q.n === best).map((q) => q.p);
    const apply = (a: ReturnType<typeof alter>, what: string) => { if (a.changed) { out.params = a.params; out.changes.push({ key: "spec", text: what }); } else out.problems.push(a.why ?? "That is already so."); };
    // a new part, or a size word that describes a part ("a lower shelf"), is not about the size of the whole piece
    if ((/ (add|put|attach|include|insert|replace|swap|another|extra|jodo|lagao|laga) /.test(c) && !/\d/.test(c)) || (/ (lower|upper|small|smaller|big|bigger|tall|taller|wide|wider|thin|thick|long|longer|short|shorter|low|high|higher|deeper|narrower) /.test(c) && / (shelf|shelves|drawer|drawers|door|doors|rack|rail|ring|bar|leg|legs|cushion|handle|panel|rim|edge|foot|feet) /.test(c))) { out.problems.push("Adding or reshaping a part needs the AI to be connected."); continue; }
    if (/ (remove|delete|without|hatao|hata|no) /.test(c)) { if (parts.length) apply(alter(out.params, { remove: parts.map((p) => p.id) }), `${parts.map((p) => p.name).join(", ")} removed`); else out.problems.push("Which part should go? Tap Show parts to see their names."); continue; }
    const wood = WOODS.find((w) => w.words.some((x) => c.includes(` ${x} `))), stuff = STUFFS.find(([re]) => re.test(c));
    if ((wood || stuff) && parts.length) {
      const old = s.finishes.find((f) => f.id === parts[0].finish)!, fin: Omit<Finish, "id"> = wood ? { name: wood.label, look: "wood", colour: wood.hex.toUpperCase(), colour2: wood.hex.toUpperCase(), shine: "satin" } : { ...stuff![2], colour: stuff![2].colour || String(out.params[finishKey(old.id)] ?? old.colour), colour2: stuff![2].colour2 || old.colour2 }, id = `said-${fin.name.toLowerCase().replace(/[^a-z]+/g, "-")}`, material = wood ? "hardwood" as const : stuff![1];
      apply(alter(out.params, { finishes: [{ id, ...fin }], put: parts.map((p) => ({ ...p, finish: id, material: material === "upholstery" && ["cushion", "cladding"].includes(p.material) ? p.material : material })) }), `${parts.map((p) => p.name).join(", ")} in ${fin.name.toLowerCase()}`); continue;
    }
    if (parts.length && / (thick|thicker|thin|thinner|wider|taller|longer|shorter|bigger|smaller|deeper|narrower) /.test(c)) { out.problems.push(`Changing the ${parts[0].name.toLowerCase()} by itself needs the AI to be connected.`); continue; }
    const areas = new Map<string, number>(); for (const p of make(now, out.params).parts) if (p.look && !p.inner) areas.set(p.look.id, (areas.get(p.look.id) ?? 0) + (p.mesh ? meshArea(p.mesh) / 1e6 : faceArea(p))); const main = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0], fid = parts[0]?.finish ?? s.finishes.find((f) => f.name.toLowerCase().split(" ").some((w) => w.length > 3 && said.includes(stem(w))))?.id ?? main, def = now.params.find((p) => p.key === finishKey(fid ?? ""));
    const h = hear({ ...now, id: "plain", params: [...now.params.filter((p) => p.kind === "num"), ...(def ? [def] : [])] }, out.params, c); out.params = h.params; out.changes.push(...h.changes); out.problems.push(...h.problems);
  }
  return out;
}

export function hear(t: Template, from: Params, text: string): Heard {
  if (t.id === CUSTOM) return hearFree(t, from, text);
  const out: Heard = { params: { ...from }, changes: [], problems: [] }, all = clean(text); if (!all.trim()) return out;
  const act: [RegExp, Action][] = [[/ (undo|go back one|take that back) /, "undo"], [/ redo /, "redo"], [/ (start over|reset|start again) /, "reset"], [/ (next|continue|looks good|done|cad drawing) /, "next"], [/ (explode|exploded|show parts|open up) /, "explode"], [/ (assemble|close up|together) /, "assemble"], [/ front view /, "front"], [/ side view /, "side"], [/ top view /, "top"], [/ (turn around|rotate|spin) /, "turn"]];
  for (const [re, a] of act) if (re.test(all) && !/\d/.test(all) && all.trim().split(" ").length <= 5) { out.action = a; return out; }
  const pcs = all.match(/ (\d+) (pieces?|nos|numbers|copies|sets|units) /); if (pcs) { out.pieces = Number(pcs[1]); return out; }

  let last: NumDef | null = null; const sofa = t.id === "sofa", ready = sofa && !/ (thick|thicker|thinner|softer|firmer|high|height|seat|back|loose|scatter|throw) /.test(all) ? all.replace(/ cushions /g, " loose cushions ") : all;
  for (const raw of ready.split(/ and | but | with /)) {
    const c = ` ${raw.trim()} `; if (!c.trim()) continue; const before = out.changes.length;
    const set = (key: string, v: number | string) => { const r = validate(t, key, v), d = t.params.find((p) => p.key === key)!; if (!r.ok) { out.problems.push(r.reason); return; } if (out.params[key] === r.value) { out.changes.push({ key, text: `${d.label} is already ${say(d, r.value)}` }); return; } out.params[key] = r.value; out.changes.push({ key, text: `${d.label} ${say(d, r.value)}` }); };

    // 1. named choices: colours, woods, styles
    const taken = new Set<string>(); let ch = c;
    const picks = t.params.filter((p): p is EnumDef => p.kind === "enum").flatMap((d) => d.options.flatMap((o) => o.words.map((w) => ({ d, o, w })))).sort((a, b) => Number(HUES.test(a.w)) - Number(HUES.test(b.w)) || b.w.length - a.w.length); // "sage green" is sage, not green
    const trimmed = / (piping|accent|border|pattern|print|stripe|stripes) /.test(c) && t.params.some((p) => p.key === "accent"), used = (key: string) => (key === "color" ? !trimmed : key === "accent" ? trimmed : true);
    for (const { d, o, w } of picks) { if (!used(d.key)) continue; const k = normalize(w); if (!k || taken.has(d.key) || !has(ch, k)) continue; taken.add(d.key); ch = ch.replace(` ${k} `, " "); set(d.key, o.v); }

    // 2. sizes and counts
    const nums = t.params.filter((p): p is NumDef => p.kind === "num"), hit = named(ch, nums), moves = ch.trim().split(" ").map((w) => MORE[w]).filter(Boolean), cmp = moves.find((m) => m[0]) ?? moves[0], len = parseLength(ch), bare = ch.match(/ (\d+(?:\.\d+)?) /), num = bare ? Number(bare[1]) : null;
    let d = (hit?.d as NumDef | undefined) ?? null;
    if (cmp?.[0]) { const own = nums.find((p) => p.key === cmp[0]); if (own && (!d || cmp[0] === "cushion" || (d.size && d.key !== own.key))) d = own; }
    if (!d && !taken.size && num !== null && last) d = last;
    // "2400 by 900 by 850"
    const by = ch.match(/ (\d+(?:\.\d+)?)(?: (mm|cm|feet|inches))? by (\d+(?:\.\d+)?)(?: (mm|cm|feet|inches))?(?: by (\d+(?:\.\d+)?)(?: (mm|cm|feet|inches))?)? /);
    if (by) { const unit = by[2] ?? by[4] ?? by[6]; ["width", "depth", "height"].forEach((key, i) => { const v = by[1 + i * 2]; if (v && nums.some((p) => p.key === key)) { const mm = parseLength(`${v} ${by[2 + i * 2] ?? unit ?? "mm"}`); if (mm) set(key, mm); } }); continue; }
    if (d) {
      last = d; const cur = Number(out.params[d.key]), rel = !!cmp && !/ (set|make it exactly) /.test(ch);
      if (d.unit === "count") {
        const n = num ?? (rel ? 1 : null);
        if (n !== null) { const more = rel && / (add|more|extra|remove|less|fewer|increase|decrease|reduce) /.test(ch), step = more && (num === null || cur + cmp![1] * n <= d.max || n > d.max); if (/ remove /.test(ch) && num === null && /s $/.test(` ${hit?.w ?? ""} `) && d.min === 0) set(d.key, 0); else set(d.key, step ? cur + cmp![1] * n : n); }
      } else {
        let mm = d.unit === "mm" ? len : num; if (mm === null && num !== null) mm = num >= 60 || (rel && num >= 10) ? num : null;
        const exact = / (at|exactly|be) /.test(ch) || (mm !== null && !rel) || (mm !== null && rel && mm >= d.min && / (increase|decrease|reduce|raise|extend|cut) /.test(ch) && !/ by /.test(c) && mm > cur * 0.6 && mm < cur * 1.6 && mm > 300);
        if (mm !== null) set(d.key, rel && !exact ? cur + cmp![1] * mm : mm);
        else if (num !== null) out.problems.push(`${num} what? Say feet, inches, cm or mm.`);
        else if (rel) { const amt = / (little|slightly|bit|thoda|thodi) /.test(ch) ? 0.05 : / (much|lot|very|bahut) /.test(ch) ? 0.2 : 0.1, to = cur * (1 + cmp![1] * amt), v = Math.max(d.min, Math.min(d.max, Math.round(to / d.step) * d.step || cur)); if (v === cur) out.problems.push(`${d.label} is already at its ${cmp![1] > 0 ? "largest" : "smallest"}, ${fmt(cur)} mm.`); else set(d.key, v === cur ? cur + cmp![1] * d.step : v); }
      }
    } else if (cmp && !taken.size && / (bigger|larger|smaller|increase|decrease) /.test(ch)) {
      for (const p of nums.filter((q) => q.size)) { const cur = Number(out.params[p.key]), v = Math.max(p.min, Math.min(p.max, Math.round((cur * (1 + cmp[1] * 0.1)) / p.step) * p.step)); if (v !== cur) set(p.key, v); }
    }
    if (out.changes.length === before && !out.problems.length && !d && !taken.size) {
      const dim = Object.keys(DIMS).find((w) => has(ch, w)) ?? cmp?.[0], hue = ch.match(/ (purple|violet|orange|pink|red|black|white|yellow|gold|silver|cyan|magenta|lavender|peach|turquoise|navy|cream|beige|maroon|blue|green|brown|grey|gray) /)?.[1], pal = t.params.find((p): p is EnumDef => p.key === "color");
      if (hue) out.problems.push(pal ? `There is no ${hue} yet. Try ${pal.options.slice(0, 5).map((o) => o.label.toLowerCase()).join(", ")} or another colour from the list.` : `${t.name} has no colour setting. You can change the wood.`);
      else if (dim && !nums.some((p) => p.key === (DIMS[dim] ?? dim))) out.problems.push(t.id === "bed" ? "The bed’s width and length follow the mattress. Say single, queen or king." : `${t.name} has no separate ${DIMS[dim] ?? dim} setting.`);
    }
    if (out.changes.length === before && !out.problems.length && num !== null && !d) out.problems.push(`Which size is ${bare![1]}? Say width, depth or height.`);
  }
  // some choices only show once another is made, so make that one too
  const need = (key: string, v: string, also: string) => { if (out.params[key] === v || !t.params.some((p) => p.key === key)) return; out.params[key] = v; out.changes.push({ key, text: also }); }, did = (...k: string[]) => out.changes.some((c) => k.includes(c.key) && out.params[c.key] !== from[c.key]);
  if (sofa && did("split", "side") && out.params.shape !== "angled") need("shape", "angled", "Shape Angled"); if (sofa && did("bend") && !["angled", "curved"].includes(String(out.params.shape))) need("shape", "angled", "Shape Angled");
  if (sofa && did("accent") && / piping /.test(all) && !did("piping")) need("piping", "yes", "Piping added");
  if (sofa && did("print") && out.params.print === "brush" && !Number(out.params.scatter)) { out.params.scatter = 3; out.changes.push({ key: "scatter", text: "Loose cushions 3" }); }
  return out;
}
export const say = (d: Template["params"][number], v: number | string) => (d.kind === "enum" ? d.options.find((o) => o.v === v)?.label ?? (colourName(v) || String(v)) : `${fmt(Number(v))}${d.unit === "mm" ? " mm" : d.unit === "deg" ? "°" : d.unit === "%" ? "%" : ""}`);

/** Accept a set of values only if the piece can still be made. */
export function settle(t: Template, next: Params): { ok: true } | { ok: false; why: string } {
  const bad = check(make(t, next)).find((c) => c.state === "fail");
  return bad ? { ok: false, why: bad.id === "fit" ? `That won't work: ${bad.detail}.` : `That can't be built as asked: ${bad.detail}.` } : { ok: true };
}

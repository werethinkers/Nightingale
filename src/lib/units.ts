// All plan geometry is stored in millimetres. These helpers convert and format.
export const MM_PER_IN = 25.4;
export const MM_PER_FT = 304.8;
export const SQFT_PER_SQM = 10.7639;

/** 4267.2 -> 14'-0"  (nearest inch, never shows 12") */
export function formatFtIn(mm: number): string {
  const totalIn = Math.round(Math.abs(mm) / MM_PER_IN);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn % 12;
  return `${mm < 0 ? "-" : ""}${ft}'-${inch}"`;
}

export function formatM(mm: number, digits = 2): string {
  return `${(mm / 1000).toFixed(digits)} m`;
}

export function sqm(wMm: number, hMm: number): number {
  return (wMm * hMm) / 1e6;
}
export function sqft(wMm: number, hMm: number): number {
  return sqm(wMm, hMm) * SQFT_PER_SQM;
}

export function formatINR(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  half: 0.5,
  // Hindi
  ek: 1, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9,
  das: 10, gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16,
  satrah: 17, atharah: 18, unnis: 19, bees: 20,
};

/** Replace spelled-out numbers with digits: "fifteen feet six" -> "15 feet 6" */
export function wordsToDigits(text: string): string {
  return text.replace(/\b([a-z]+)\b/g, (w) => (w in NUMBER_WORDS ? String(NUMBER_WORDS[w]) : w));
}

/**
 * Parse a spoken/typed length into millimetres.
 * Accepts: 15 ft, 15 feet 6 inches, 15'6", 15' 6, 4.5 m, 4.5 metres, 450 cm, 4500 mm, 15 fut.
 * Returns null when there is no unit we can be sure of (precision first: never guess units).
 */
export function parseLength(input: string): number | null {
  const t = wordsToDigits(input.toLowerCase()).replace(/\s+/g, " ").trim();
  let m: RegExpMatchArray | null;

  // feet + inches: 15'6" / 15' 6 / 15 ft 6 in / 15 feet 6 inches / 15 feet 6
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:'|ft\b|feet\b|foot\b|fut\b|fit\b)\s*(?:and\s*)?(\d+(?:\.\d+)?)\s*(?:"|in\b|inch\b|inches\b|inchi\b)?/);
  if (m && m[2] !== undefined) {
    const after = t.slice((m.index ?? 0) + m[0].length);
    // guard against "15 feet 6 wide" being fine, but "15 feet 600 mm" nonsense
    if (Number(m[2]) < 12 && !/^\s*(m|mm|cm)\b/.test(after)) {
      return Number(m[1]) * MM_PER_FT + Number(m[2]) * MM_PER_IN;
    }
  }
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:'|ft\b|feet\b|foot\b|fut\b|fit\b)/);
  if (m) return Number(m[1]) * MM_PER_FT;
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\b|inch\b|inches\b)/);
  if (m) return Number(m[1]) * MM_PER_IN;
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:mm\b|millimet(?:er|re)s?\b)/);
  if (m) return Number(m[1]);
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:cm\b|centimet(?:er|re)s?\b)/);
  if (m) return Number(m[1]) * 10;
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:m\b|met(?:er|re)s?\b|meter\b|mitar\b)/);
  if (m) return Number(m[1]) * 1000;
  return null;
}

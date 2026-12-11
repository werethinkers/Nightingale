// A log of what went wrong on this device: Gemini calls that failed (with the reason Google gave), designs the
// engine could not draw, cloud saves that were refused and errors the page hit. Kept in this browser only, newest
// last, so the family or the team can read it or download it when something looks off.
export type ErrorEntry = { at: string; source: "gemini" | "design" | "save" | "page"; message: string; detail?: string };

const KEY = "ng-error-log";
const MAX = 300;
const listeners = new Set<() => void>();

/** Anything that looks like a key or token is cut out before it is kept. */
const clean = (s: string) => s
  .replace(/key=[^&\s"']+/gi, "key=…")
  .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, "…")
  .replace(/\b(eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]+\.[0-9A-Za-z_-]+)/g, "…")
  .replace(/(bearer\s+)[^\s"']+/gi, "$1…")
  .slice(0, 1000);

export function readErrors(): ErrorEntry[] {
  if (typeof localStorage === "undefined") return [];
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? (v as ErrorEntry[]) : []; } catch { return []; }
}

export function logError(source: ErrorEntry["source"], message: string, detail?: string) {
  const e: ErrorEntry = { at: new Date().toISOString(), source, message: clean(message), ...(detail ? { detail: clean(detail) } : {}) };
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(KEY, JSON.stringify([...readErrors(), e].slice(-MAX))); } catch { /* the browser is out of space: the log is best effort */ }
  }
  listeners.forEach((f) => f());
  return e;
}

export function clearErrors() {
  if (typeof localStorage !== "undefined") localStorage.removeItem(KEY);
  listeners.forEach((f) => f());
}

export function onErrorsChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

/** The log as plain text, one entry a line, for downloading. */
export function errorsText(list: ErrorEntry[] = readErrors()) {
  return list.map((e) => `${e.at}  [${e.source}]  ${e.message}${e.detail ? `\n    ${e.detail}` : ""}`).join("\n") || "No errors recorded.";
}

/** Page errors and failed promises go into the log too. Returns the cleanup. */
export function watchPageErrors() {
  if (typeof window === "undefined") return () => {};
  const err = (ev: ErrorEvent) => logError("page", ev.message || "Page error", ev.filename ? `${ev.filename}:${ev.lineno}` : undefined);
  const rej = (ev: PromiseRejectionEvent) => logError("page", String((ev.reason as Error)?.message ?? ev.reason ?? "A promise failed"));
  window.addEventListener("error", err);
  window.addEventListener("unhandledrejection", rej);
  return () => { window.removeEventListener("error", err); window.removeEventListener("unhandledrejection", rej); };
}

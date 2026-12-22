// Only allow unambiguous same-origin paths, including after browser URL normalization.
export function safeAuthPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(value) || value.startsWith("//")) return "/projects";
  const base = "https://nightingale.invalid";
  try {
    const url = new URL(value, base);
    return url.origin === base && !url.pathname.startsWith("//") ? url.pathname + url.search + url.hash : "/projects";
  } catch { return "/projects"; }
}

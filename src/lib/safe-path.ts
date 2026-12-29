/**
 * A path on this site from an address bar or a form ("next=/dashboard/milk"),
 * or null. Browsers read "//evil.com" and "/\evil.com" as another site, and
 * drop tabs and line breaks, so none of those count as a path.
 */
export function sitePath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  for (const ch of value) if (ch === "\\" || ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127) return null;
  return value;
}

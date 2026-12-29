// CSV building for exports. A UTF-8 BOM makes Excel read Bangla correctly.

export type Cell = string | number | boolean | null | undefined;

function escape(value: Cell) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // Spreadsheet formula injection: a cell that starts with = + - @ would run as a formula.
  if (/^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text))) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: Cell[][]) {
  return "﻿" + [header, ...rows].map((r) => r.map(escape).join(",")).join("\r\n") + "\r\n";
}

/**
 * The header that names a downloaded file. A header can only carry plain letters, so a
 * Bangla name goes in `filename*` (every current browser reads it), with a plain fallback.
 */
export function attachment(name: string) {
  const plain = name.replace(/[^\x20-\x7e]+/g, "").replace(/["\\]/g, "").replace(/-{2,}/g, "-");
  const encoded = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

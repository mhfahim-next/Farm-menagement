// Converts blog Markdown to the visual editor's document (Tiptap / ProseMirror
// JSON) and back. It handles only what components/markdown.tsx can show:
// ## / ### headings, paragraphs, - and 1. lists, > quotes, --- rules,
// | tables |, **bold**, *italic*, `code`, [links](url) and images on their
// own line. Anything else pasted into the editor is turned into one of these,
// so what the writer sees is what the article page shows.

export type Mark = { type: "bold" | "italic" | "code" } | { type: "link"; attrs: { href: string } };
export type Inline = { type: "text"; text: string; marks?: Mark[] } | { type: "hardBreak" };
export type Block = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: (Block | Inline)[];
};
export type Doc = { type: "doc"; content: Block[] };

// The same patterns the article page uses (components/markdown.tsx).
const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/;
const isTableRow = (l: string) => l.trim().startsWith("|") && l.trim().endsWith("|");
const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes("-");
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** Put in front of a paragraph that would otherwise read as a list, heading… */
const GUARD = "​";
const LOOKS_LIKE_BLOCK = /^(#{1,3}\s|\s*>|\s*[-*+]\s|\s*\d+[.)]\s|\s*(-{3,}|\*{3,})\s*$|\s*!\[|\s*\|)/;

// ---------------------------------------------------------------------------
// Markdown → document
// ---------------------------------------------------------------------------

function parseInline(text: string, marks: Mark[] = []): Inline[] {
  const out: Inline[] = [];
  const push = (t: string, m: Mark[]) => {
    if (!t) return;
    const node: Inline = m.length ? { type: "text", text: t, marks: m } : { type: "text", text: t };
    out.push(node);
  };
  for (const part of text.split(INLINE)) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      out.push(...parseInline(part.slice(2, -2), [...marks, { type: "bold" }]));
    } else if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      push(part.slice(1, -1), [...marks, { type: "code" }]);
    } else if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      out.push(...parseInline(part.slice(1, -1), [...marks, { type: "italic" }]));
    } else {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      if (link) push(link[1], [...marks, { type: "link", attrs: { href: link[2] } }]);
      else push(part, marks);
    }
  }
  return out;
}

const para = (text: string): Block => {
  const content = parseInline(text.replace(new RegExp(`^${GUARD}`), ""));
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
};

export function markdownToDoc(source: string): Doc {
  const lines = (source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const img = IMAGE_LINE.exec(line);
    if (img) {
      out.push({ type: "image", attrs: { src: img[2], alt: img[1] || null, title: img[3] || null } });
      i++;
      continue;
    }

    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      // The page shows # and ## the same, so both become a heading.
      const content = parseInline(h[2]);
      out.push({ type: "heading", attrs: { level: h[1].length === 3 ? 3 : 2 }, ...(content.length ? { content } : {}) });
      i++;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push({ type: "horizontalRule" });
      i++;
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      const width = Math.max(head.length, ...rows.map((r) => r.length));
      const row = (r: string[], cell: string): Block => ({
        type: "tableRow",
        content: Array.from({ length: width }, (_, c) => ({ type: cell, content: [para(r[c] ?? "")] })),
      });
      out.push({ type: "table", content: [row(head, "tableHeader"), ...rows.map((r) => row(r, "tableCell"))] });
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push({ type: "blockquote", content: [para(quote.join(" "))] });
      continue;
    }

    const ul = /^\s*[-*]\s+/.test(line);
    const ol = /^\s*\d+[.)]\s+/.test(line);
    if (ul || ol) {
      const re = ul ? /^\s*[-*]\s+(.*)$/ : /^\s*\d+[.)]\s+(.*)$/;
      const items: Block[] = [];
      while (i < lines.length && re.test(lines[i])) items.push({ type: "listItem", content: [para(re.exec(lines[i++])![1])] });
      out.push(ul ? { type: "bulletList", content: items } : { type: "orderedList", attrs: { start: 1 }, content: items });
      continue;
    }

    const text: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s|\s*>|\s*[-*]\s+|\s*\d+[.)]\s+|\s*-{3,}\s*$)/.test(lines[i]) &&
      !IMAGE_LINE.test(lines[i]) &&
      !(isTableRow(lines[i]) && i + 1 < lines.length && isTableSep(lines[i + 1]))
    ) {
      text.push(lines[i++]);
    }
    out.push(para(text.join(" ")));
  }

  return { type: "doc", content: out.length ? out : [{ type: "paragraph" }] };
}

// ---------------------------------------------------------------------------
// Document → Markdown
// ---------------------------------------------------------------------------

const has = (marks: Mark[] | undefined, type: Mark["type"]) => !!marks?.some((m) => m.type === type);

/** Keeps spaces outside the ** / * markers, where the page expects them. */
function wrap(text: string, marker: string) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  if (!m[2]) return text;
  return `${m[1]}${marker}${m[2]}${marker}${m[3]}`;
}

function inlineToMarkdown(nodes: (Block | Inline)[] | undefined): string {
  // Join neighbouring pieces with the same formatting, so "**ab**" is not "**a****b**".
  const runs: { text: string; key: string; marks?: Mark[] }[] = [];
  for (const n of nodes ?? []) {
    if (n.type === "hardBreak") {
      runs.push({ text: " ", key: "" });
      continue;
    }
    if (n.type !== "text") {
      runs.push({ text: inlineToMarkdown((n as Block).content), key: "" });
      continue;
    }
    const t = n as Extract<Inline, { type: "text" }>;
    const key = (t.marks ?? []).map((m) => (m.type === "link" ? `link:${m.attrs.href}` : m.type)).sort().join(",");
    const last = runs[runs.length - 1];
    if (last && last.key === key && key) last.text += t.text;
    else runs.push({ text: t.text.replace(/\n/g, " "), key, marks: t.marks });
  }

  return runs
    .map(({ text, marks }) => {
      const link = marks?.find((m): m is Extract<Mark, { type: "link" }> => m.type === "link");
      const href = link?.attrs.href?.replace(/[\s()]/g, "");
      if (href) return `[${text.replace(/[[\]]/g, "").trim() || href}](${href})`;
      if (has(marks, "code")) return text.trim() ? `\`${text.replace(/`/g, "'")}\`` : text;
      // The page can't show bold and italic together; bold wins.
      if (has(marks, "bold")) return wrap(text.replace(/\*/g, ""), "**");
      if (has(marks, "italic")) return wrap(text.replace(/\*/g, ""), "*");
      return text;
    })
    .join("");
}

/** All paragraphs and headings inside a node, in order (to flatten nested lists and quotes). */
function textBlocks(node: Block): Block[] {
  if (node.type === "paragraph" || node.type === "heading") return [node];
  return (node.content ?? []).flatMap((c) => (c.type === "text" ? [] : textBlocks(c as Block)));
}

const lineText = (blocks: Block[]) => blocks.map((b) => inlineToMarkdown(b.content).trim()).filter(Boolean).join(" ");

function blockToMarkdown(node: Block): string {
  switch (node.type) {
    case "heading": {
      const text = inlineToMarkdown(node.content).trim();
      return text ? `${node.attrs?.level === 3 ? "###" : "##"} ${text}` : "";
    }
    case "paragraph": {
      const text = inlineToMarkdown(node.content).trim();
      return text && LOOKS_LIKE_BLOCK.test(text) ? GUARD + text : text;
    }
    case "bulletList":
    case "orderedList": {
      const items = (node.content ?? []).flatMap((item) => textBlocks(item as Block).map((b) => inlineToMarkdown(b.content).trim())).filter(Boolean);
      return items.map((t, n) => `${node.type === "bulletList" ? "-" : `${n + 1}.`} ${t}`).join("\n");
    }
    case "blockquote": {
      const text = lineText(textBlocks(node));
      return text ? `> ${text}` : "";
    }
    case "horizontalRule":
      return "---";
    case "image": {
      const src = String(node.attrs?.src ?? "").replace(/[\s()]/g, "");
      if (!src) return "";
      const alt = String(node.attrs?.alt ?? "").replace(/[[\]\n]/g, "");
      const title = String(node.attrs?.title ?? "").replace(/["\n]/g, "");
      return `![${alt}](${src}${title ? ` "${title}"` : ""})`;
    }
    case "table": {
      const rows = (node.content ?? []).map((r) =>
        ((r as Block).content ?? []).map((c) => lineText(textBlocks(c as Block)).replace(/\|/g, "/") || " "),
      );
      if (!rows.length) return "";
      const width = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: width }, (_, c) => r[c] ?? " ").join(" | ")} |`;
      return [line(rows[0]), `| ${Array(width).fill("---").join(" | ")} |`, ...rows.slice(1).map(line)].join("\n");
    }
    default:
      // Anything else (a code block pasted from somewhere…) becomes plain paragraphs.
      return textBlocks(node).map((b) => blockToMarkdown(b)).filter(Boolean).join("\n\n");
  }
}

export function docToMarkdown(doc: Doc | Block): string {
  return (doc.content ?? [])
    .map((b) => blockToMarkdown(b as Block))
    .filter((s) => s.trim())
    .join("\n\n");
}

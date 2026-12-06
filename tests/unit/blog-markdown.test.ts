import { test } from "node:test";
import assert from "node:assert/strict";
import { docToMarkdown, markdownToDoc, type Doc } from "../../src/lib/blog-markdown.ts";

const round = (md: string) => docToMarkdown(markdownToDoc(md));

test("everything the article page shows survives a round trip", () => {
  const md = [
    "## Mastitis in dairy cows",
    "Watch the udder **every day** and *wash your hands*. Use `CMT` kits; see [the guide](/en/tools/cmt).",
    "### Signs",
    "- Hot, swollen quarter\n- Clots in the milk",
    "1. Strip the quarter\n2. Call the vet",
    "> Never sell milk during treatment.",
    "---",
    "![A cow being milked](https://x.supabase.co/storage/v1/object/public/blog/cow.webp \"Morning milking\")",
    "| Drug | Withdrawal |\n| --- | --- |\n| Oxytetracycline | 7 days |",
  ].join("\n\n");
  assert.equal(round(md), md);
});

test("# becomes ## (the page shows them the same) and lines of a paragraph join", () => {
  assert.equal(round("# Title\n\nline one\nline two"), "## Title\n\nline one line two");
});

test("neighbouring pieces with the same formatting are joined", () => {
  const doc: Doc = {
    type: "doc",
    content: [{ type: "paragraph", content: [
      { type: "text", text: "Give ", marks: [] },
      { type: "text", text: "10 ml", marks: [{ type: "bold" }] },
      { type: "text", text: " twice", marks: [{ type: "bold" }] },
      { type: "text", text: " a day." },
    ] }],
  };
  assert.equal(docToMarkdown(doc), "Give **10 ml twice** a day.");
});

test("spaces stay outside bold markers; bold+italic keeps bold", () => {
  const doc: Doc = {
    type: "doc",
    content: [{ type: "paragraph", content: [
      { type: "text", text: "a" },
      { type: "text", text: " b ", marks: [{ type: "bold" }, { type: "italic" }] },
      { type: "text", text: "c" },
    ] }],
  };
  assert.equal(docToMarkdown(doc), "a **b** c");
});

test("a paragraph that looks like a list or heading stays a paragraph", () => {
  const doc: Doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "1. Not a list" }] }] };
  const md = docToMarkdown(doc);
  assert.notEqual(md, "1. Not a list");
  assert.equal(markdownToDoc(md).content[0].type, "paragraph");
  assert.equal(round(md), md);
});

test("nested lists and pasted extras are flattened into what the page can show", () => {
  const doc: Doc = {
    type: "doc",
    content: [
      { type: "bulletList", content: [
        { type: "listItem", content: [
          { type: "paragraph", content: [{ type: "text", text: "Feed" }] },
          { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Hay" }] }] }] },
        ] },
      ] },
      { type: "codeBlock", content: [{ type: "text", text: "some code" }] },
      { type: "paragraph", content: [{ type: "text", text: "one" }, { type: "hardBreak" }, { type: "text", text: "two" }] },
    ],
  };
  assert.equal(docToMarkdown(doc), "- Feed\n- Hay\n\none two");
});

test("links keep their address; table cells with | don't break the table", () => {
  const doc: Doc = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "FAO", marks: [{ type: "link", attrs: { href: "https://fao.org" } }] }] },
      { type: "table", content: [
        { type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "a|b" }] }] }] },
        { type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph" }] }] },
      ] },
    ],
  };
  assert.equal(docToMarkdown(doc), "[FAO](https://fao.org)\n\n| a/b |\n| --- |\n|   |");
});

test("empty text gives an empty document with one paragraph", () => {
  assert.deepEqual(markdownToDoc(""), { type: "doc", content: [{ type: "paragraph" }] });
  assert.equal(docToMarkdown(markdownToDoc("")), "");
});

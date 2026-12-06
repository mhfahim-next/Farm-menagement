"use client";

import { useImperativeHandle, useState, type ReactNode, type Ref } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { docToMarkdown, markdownToDoc, type Doc } from "@/lib/blog-markdown";
import { imageUrl, pickLang, type BlogImage } from "@/lib/blog";
import { BlogThumb } from "./blog-media";
import { useI18n } from "./i18n-provider";

export type BlogEditorHandle = { insertImage: (img: BlogImage) => void };

/**
 * A word-processor style editor for an article's text. Writers use buttons
 * (heading, bold, list, photo…) and never see Markdown; the text is still
 * saved as Markdown in a hidden field, so the article page is unchanged.
 * "Markdown" switches to the plain text for anyone who prefers it.
 */
export function BlogEditor({
  name,
  defaultValue,
  lang,
  images,
  ref,
}: {
  name: string;
  defaultValue: string;
  lang: "en" | "bn";
  images: BlogImage[];
  ref?: Ref<BlogEditorHandle>;
}) {
  const { t } = useI18n();
  // Untouched posts keep their text exactly as it was saved.
  const [markdown, setMarkdown] = useState(defaultValue);
  const [mode, setMode] = useState<"visual" | "markdown">("visual");
  const [picking, setPicking] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Image.configure({ inline: false, allowBase64: false }),
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: t("admin.blog.editorPlaceholder") }),
    ],
    content: markdownToDoc(defaultValue),
    editorProps: {
      attributes: { class: "blog-editor-content", "aria-label": t("admin.blog.fieldBody") },
      // The article page only shows photos from the image library, so pasted ones are dropped.
      transformPastedHTML: (html) => html.replace(/<img\b[^>]*>/gi, ""),
    },
    onUpdate: ({ editor: e }) => setMarkdown(docToMarkdown(e.getJSON() as Doc)),
  });

  const insertImage = (img: BlogImage) => {
    if (!editor) return;
    const alt = pickLang(img, "alt", lang).replace(/[[\]]/g, "") || null;
    if (mode === "markdown") {
      setMarkdown((md) => `${md.trimEnd()}${md.trim() ? "\n\n" : ""}![${alt ?? ""}](${imageUrl(img.path)})\n`);
      return;
    }
    editor.chain().focus().setImage({ src: imageUrl(img.path), alt: alt ?? undefined }).run();
    setPicking(false);
  };
  useImperativeHandle(ref, () => ({ insertImage }));

  const switchMode = () => {
    if (mode === "markdown") editor?.commands.setContent(markdownToDoc(markdown), { emitUpdate: false });
    setMode(mode === "visual" ? "markdown" : "visual");
    setPicking(false);
  };

  return (
    <div className="min-w-0 rounded-lg border border-stone-300 bg-white focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
      <input type="hidden" name={name} value={markdown} />
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 rounded-t-lg border-b border-stone-200 bg-stone-50 p-1.5">
        {mode === "visual" && editor ? <Toolbar editor={editor} onPhoto={() => setPicking((v) => !v)} picking={picking} /> : null}
        <button
          type="button"
          onClick={switchMode}
          className="ml-auto rounded-md px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-200"
          aria-pressed={mode === "markdown"}
        >
          {mode === "visual" ? t("admin.blog.editorMarkdown") : t("admin.blog.editorVisual")}
        </button>
      </div>

      {picking && mode === "visual" && (
        <div className="border-b border-stone-200 p-2">
          {images.length ? (
            <ul className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
              {images.map((img) => (
                <li key={img.id}>
                  <button type="button" onClick={() => insertImage(img)} className="block w-full rounded-md p-1 text-left hover:bg-emerald-50" title={img.path}>
                    <BlogThumb image={img} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-2 text-sm text-stone-500">{t("admin.blog.editorNoPhotos")}</p>
          )}
        </div>
      )}

      {mode === "visual" ? (
        <EditorContent editor={editor} />
      ) : (
        <textarea
          value={markdown}
          onChange={(e) => setMarkdown(e.target.value)}
          rows={18}
          className="block w-full rounded-b-lg border-0 bg-white p-3 font-mono text-sm focus:outline-none"
          aria-label={t("admin.blog.fieldBody")}
        />
      )}
    </div>
  );
}

function Toolbar({ editor, onPhoto, picking }: { editor: Editor; onPhoto: () => void; picking: boolean }) {
  const { t } = useI18n();
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      table: e.isActive("table"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();

  const setLink = () => {
    const prev = (editor.getAttributes("link").href as string | undefined) ?? "";
    const href = window.prompt(t("admin.blog.editorLinkPrompt"), prev || "https://");
    if (href === null) return;
    if (!href.trim() || href.trim() === "https://") c().extendMarkRange("link").unsetLink().run();
    else c().extendMarkRange("link").setLink({ href: href.trim() }).run();
  };

  return (
    <>
      <Btn label={t("admin.blog.editorH2")} active={s.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}>H2</Btn>
      <Btn label={t("admin.blog.editorH3")} active={s.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}>H3</Btn>
      <Sep />
      <Btn label={t("admin.blog.editorBold")} active={s.bold} onClick={() => c().toggleBold().run()}><b>B</b></Btn>
      <Btn label={t("admin.blog.editorItalic")} active={s.italic} onClick={() => c().toggleItalic().run()}><i className="font-serif">I</i></Btn>
      <Btn label={t("admin.blog.editorLink")} active={s.link} onClick={setLink}><Icon d="M3.9,12C3.9,10.29 5.29,8.9 7,8.9H11V7H7A5,5 0 0,0 2,12A5,5 0 0,0 7,17H11V15.1H7C5.29,15.1 3.9,13.71 3.9,12M8,13H16V11H8V13M17,7H13V8.9H17C18.71,8.9 20.1,10.29 20.1,12C20.1,13.71 18.71,15.1 17,15.1H13V17H17A5,5 0 0,0 22,12A5,5 0 0,0 17,7Z" /></Btn>
      <Sep />
      <Btn label={t("admin.blog.editorBullets")} active={s.bullet} onClick={() => c().toggleBulletList().run()}><Icon d="M7,5H21V7H7V5M7,13V11H21V13H7M4,4.5A1.5,1.5 0 0,1 5.5,6A1.5,1.5 0 0,1 4,7.5A1.5,1.5 0 0,1 2.5,6A1.5,1.5 0 0,1 4,4.5M4,10.5A1.5,1.5 0 0,1 5.5,12A1.5,1.5 0 0,1 4,13.5A1.5,1.5 0 0,1 2.5,12A1.5,1.5 0 0,1 4,10.5M7,19V17H21V19H7M4,16.5A1.5,1.5 0 0,1 5.5,18A1.5,1.5 0 0,1 4,19.5A1.5,1.5 0 0,1 2.5,18A1.5,1.5 0 0,1 4,16.5Z" /></Btn>
      <Btn label={t("admin.blog.editorNumbers")} active={s.ordered} onClick={() => c().toggleOrderedList().run()}><Icon d="M7,13V11H21V13H7M7,19V17H21V19H7M7,7V5H21V7H7M3,8V5H2V4H4V8H3M2,17V16H5V20H2V19H4V18.5H3V17.5H4V17H2M4.25,10A0.75,0.75 0 0,1 5,10.75C5,10.95 4.92,11.14 4.79,11.27L3.12,13H5V14H2V13.08L4,11H2V10H4.25Z" /></Btn>
      <Btn label={t("admin.blog.editorQuote")} active={s.quote} onClick={() => c().toggleBlockquote().run()}><Icon d="M14,17H17L19,13V7H13V13H16M6,17H9L11,13V7H5V13H8L6,17Z" /></Btn>
      <Sep />
      <Btn label={t("admin.blog.editorPhoto")} active={picking} onClick={onPhoto}><Icon d="M21,17H7V3H21M21,1H7A2,2 0 0,0 5,3V17A2,2 0 0,0 7,19H21A2,2 0 0,0 23,17V3A2,2 0 0,0 21,1M3,5H1V21A2,2 0 0,0 3,23H19V21H3M15.96,10.29L13.21,13.83L11.25,11.47L8.5,15H19.5L15.96,10.29Z" /></Btn>
      <Btn
        label={s.table ? t("admin.blog.editorTableRow") : t("admin.blog.editorTable")}
        onClick={() => (s.table ? c().addRowAfter().run() : c().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run())}
      >
        <Icon d="M5,4H19A2,2 0 0,1 21,6V18A2,2 0 0,1 19,20H5A2,2 0 0,1 3,18V6A2,2 0 0,1 5,4M5,8V12H11V8H5M13,8V12H19V8H13M5,14V18H11V14H5M13,14V18H19V14H13Z" />
        {s.table && <span className="ml-0.5 text-xs">+</span>}
      </Btn>
      {s.table && (
        <>
          <Btn label={t("admin.blog.editorTableCol")} onClick={() => c().addColumnAfter().run()}><span className="text-xs">+|</span></Btn>
          <Btn label={t("admin.blog.editorTableDelete")} onClick={() => c().deleteTable().run()}><span className="text-xs text-red-700">✕</span></Btn>
        </>
      )}
      <Btn label={t("admin.blog.editorLine")} onClick={() => c().setHorizontalRule().run()}><span aria-hidden>—</span></Btn>
      <Sep />
      <Btn label={t("admin.blog.editorUndo")} disabled={!s.undo} onClick={() => c().undo().run()}><Icon d="M12.5,8C9.85,8 7.45,9 5.6,10.6L2,7V16H11L7.38,12.38C8.77,11.22 10.54,10.5 12.5,10.5C16.04,10.5 19.05,12.81 20.1,16L22.47,15.22C21.08,11.03 17.15,8 12.5,8Z" /></Btn>
      <Btn label={t("admin.blog.editorRedo")} disabled={!s.redo} onClick={() => c().redo().run()}><Icon d="M18.4,10.6C16.55,9 14.15,8 11.5,8C6.85,8 2.92,11.03 1.54,15.22L3.9,16C4.95,12.81 7.95,10.5 11.5,10.5C13.45,10.5 15.23,11.22 16.62,12.38L13,16H22V7L18.4,10.6Z" /></Btn>
    </>
  );
}

function Btn({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the text selection when a button is clicked.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-sm text-stone-700 hover:bg-stone-200 disabled:opacity-40 ${active ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200" : ""}`}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="mx-0.5 h-5 w-px bg-stone-300" aria-hidden />;

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
    <path d={d} />
  </svg>
);

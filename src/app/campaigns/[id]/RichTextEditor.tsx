"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import { useEffect, useState } from "react";

const VARIABLES = [
  { label: "First name", token: "{{firstName}}" },
  { label: "Last name", token: "{{lastName}}" },
  { label: "Company", token: "{{company}}" },
  { label: "Title", token: "{{title}}" },
  { label: "Website", token: "{{website}}" },
  { label: "Email", token: "{{email}}" },
];

const FONTS = ["Default", "Arial", "Georgia", "Times New Roman", "Courier New", "Verdana"];

const COLORS = ["#111111", "#555555", "#1d4ed8", "#b91c1c", "#15803d", "#a16207"];

/** Rich-text body editor for sequence steps: bold/italic, link insertion,
 * font family, text color, and a personalization-token picker. The
 * unsubscribe footer is NOT editable here — it's injected automatically on
 * every send (see server/sending/tracking.ts), so adding one manually would
 * just duplicate it. */
export function RichTextEditor({
  value,
  onChange,
  extraTokens = [],
}: {
  value: string;
  onChange: (html: string) => void;
  extraTokens?: string[];
}) {
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit, Link.configure({ openOnClick: false }), TextStyle, Color, FontFamily],
    content: value,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: {
        class: "min-h-[140px] rounded-b border border-t-0 border-zinc-700 bg-zinc-800 p-2 text-sm focus:outline-none",
      },
    },
  });

  // Keep the editor in sync when the parent resets `value` (e.g. after save).
  useEffect(() => {
    if (editor && value !== editor.getHTML() && value === "") editor.commands.setContent("");
  }, [value, editor]);

  if (!editor) return null;

  function insertVariable(token: string) {
    editor!.chain().focus().insertContent(token).run();
  }

  function applyLink() {
    if (linkUrl.trim()) {
      editor!.chain().focus().extendMarkRange("link").setLink({ href: linkUrl.trim() }).run();
    }
    setLinkUrl("");
    setLinkPromptOpen(false);
  }

  const allTokens = [...VARIABLES, ...extraTokens.map((t) => ({ label: t, token: `{{${t}}}` }))];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1 rounded-t border border-zinc-700 bg-zinc-900 p-1.5">
        <ToolbarButton active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold">
          <b>B</b>
        </ToolbarButton>
        <ToolbarButton active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic">
          <i>I</i>
        </ToolbarButton>
        <ToolbarButton active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough">
          <s>S</s>
        </ToolbarButton>

        <div className="mx-1 h-5 w-px bg-zinc-700" />

        <ToolbarButton
          active={editor.isActive("link")}
          onClick={() => {
            setLinkUrl(editor.getAttributes("link").href ?? "");
            setLinkPromptOpen((v) => !v);
          }}
          title="Insert link"
        >
          🔗
        </ToolbarButton>
        {editor.isActive("link") && (
          <ToolbarButton onClick={() => editor.chain().focus().unsetLink().run()} title="Remove link">
            ✕🔗
          </ToolbarButton>
        )}

        <div className="mx-1 h-5 w-px bg-zinc-700" />

        <select
          onChange={(e) => {
            const font = e.target.value;
            if (font === "Default") editor.chain().focus().unsetFontFamily().run();
            else editor.chain().focus().setFontFamily(font).run();
          }}
          className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-xs"
          defaultValue="Default"
          title="Font family"
        >
          {FONTS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-0.5" title="Text color">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => editor.chain().focus().setColor(c).run()}
              className="h-5 w-5 rounded-full border border-zinc-600"
              style={{ backgroundColor: c }}
            />
          ))}
          <button
            type="button"
            onClick={() => editor.chain().focus().unsetColor().run()}
            className="ml-1 rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-200"
          >
            reset
          </button>
        </div>

        <div className="mx-1 h-5 w-px bg-zinc-700" />

        <select
          onChange={(e) => {
            if (e.target.value) insertVariable(e.target.value);
            e.target.value = "";
          }}
          className="rounded border border-indigo-700 bg-indigo-950 px-1.5 py-0.5 text-xs text-indigo-200"
          defaultValue=""
          title="Insert personalization variable"
        >
          <option value="" disabled>
            + Insert variable
          </option>
          {allTokens.map((v) => (
            <option key={v.token} value={v.token}>
              {v.label}
            </option>
          ))}
        </select>
      </div>

      {linkPromptOpen && (
        <div className="flex items-center gap-2 border-x border-zinc-700 bg-zinc-900 p-2">
          <input
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyLink()}
            placeholder="https://example.com"
            className="flex-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs"
          />
          <button onClick={applyLink} className="rounded bg-indigo-600 px-2 py-1 text-xs hover:bg-indigo-500">
            Apply
          </button>
          <button onClick={() => setLinkPromptOpen(false)} className="rounded bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700">
            Cancel
          </button>
        </div>
      )}

      <EditorContent editor={editor} />

      <p className="mt-1 text-[11px] text-zinc-500">
        An unsubscribe link is added automatically at the bottom of every email you send — you don't need to add one here.
      </p>
    </div>
  );
}

function ToolbarButton({
  children,
  onClick,
  active,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  title: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`rounded px-2 py-1 text-xs ${
        active ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
      }`}
    >
      {children}
    </button>
  );
}

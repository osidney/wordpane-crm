"use client";

import { useImperativeHandle, type Ref } from "react";
import { Bold, Code2, Heading3, Italic, List, ListOrdered, Quote, Strikethrough, Underline } from "lucide-react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extension-placeholder";
import { StarterKit } from "@tiptap/starter-kit";
import styles from "./task-rich-editor.module.css";

const extensions = StarterKit.configure({
  heading: { levels: [3, 4] },
  horizontalRule: false,
  link: { openOnClick: false, defaultProtocol: "https" },
});

const tools = [
  { label: "Negrito", icon: Bold, active: (e: Editor) => e.isActive("bold"), run: (e: Editor) => e.chain().focus().toggleBold().run() },
  { label: "Itálico", icon: Italic, active: (e: Editor) => e.isActive("italic"), run: (e: Editor) => e.chain().focus().toggleItalic().run() },
  { label: "Sublinhado", icon: Underline, active: (e: Editor) => e.isActive("underline"), run: (e: Editor) => e.chain().focus().toggleUnderline().run() },
  { label: "Tachado", icon: Strikethrough, active: (e: Editor) => e.isActive("strike"), run: (e: Editor) => e.chain().focus().toggleStrike().run() },
  { label: "Título de seção", icon: Heading3, active: (e: Editor) => e.isActive("heading", { level: 3 }), run: (e: Editor) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { label: "Lista com marcadores", icon: List, active: (e: Editor) => e.isActive("bulletList"), run: (e: Editor) => e.chain().focus().toggleBulletList().run() },
  { label: "Lista numerada", icon: ListOrdered, active: (e: Editor) => e.isActive("orderedList"), run: (e: Editor) => e.chain().focus().toggleOrderedList().run() },
  { label: "Citação", icon: Quote, active: (e: Editor) => e.isActive("blockquote"), run: (e: Editor) => e.chain().focus().toggleBlockquote().run() },
  { label: "Código", icon: Code2, active: (e: Editor) => e.isActive("code"), run: (e: Editor) => e.chain().focus().toggleCode().run() },
];

function mentionFragment(editor: Editor) {
  const { $from } = editor.state.selection;
  const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\n");
  return before.match(/(?:^|\s)@([^@\n]{0,45})$/u)?.[1] ?? null;
}

export type TaskEditorValue = { text: string; html: string | null };
export type TaskEditorHandle = { clear: () => void; replaceMention: (name: string) => void };

type Props = {
  label: string;
  placeholder: string;
  initialText?: string;
  initialHtml?: string | null;
  compact?: boolean;
  onChange: (value: TaskEditorValue) => void;
  onMentionInput?: (fragment: string | null) => void;
  editorRef?: Ref<TaskEditorHandle>;
};

export function TaskRichEditor({
  label, placeholder, initialText = "", initialHtml, compact, onChange, onMentionInput, editorRef,
}: Props) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [extensions, Placeholder.configure({ placeholder })],
    content: initialHtml ?? {
      type: "doc",
      content: initialText.split("\n").map((line) => ({
        type: "paragraph",
        ...(line ? { content: [{ type: "text", text: line }] } : {}),
      })),
    },
    editorProps: {
      attributes: { class: styles.content!, role: "textbox", "aria-label": label, "aria-multiline": "true" },
    },
    onUpdate: ({ editor }) => {
      onChange({ text: editor.getText({ blockSeparator: "\n" }), html: editor.isEmpty ? null : editor.getHTML() });
      onMentionInput?.(mentionFragment(editor));
    },
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) => editor ? tools.map((tool) => tool.active(editor)) : [],
  });
  useImperativeHandle(editorRef, () => ({
    clear: () => { editor?.commands.clearContent(); },
    replaceMention: (name) => {
      if (!editor) return;
      const fragment = mentionFragment(editor);
      if (fragment == null) return;
      const { from, to } = editor.state.selection;
      editor.chain().focus().insertContentAt(
        { from: from - fragment.length - 1, to },
        { type: "text", text: "@" + name + " " },
      ).run();
    },
  }), [editor]);

  return (
    <div className={styles.editor} data-compact={compact ? "" : undefined}>
      <div className={styles.toolbar} role="group" aria-label={"Formatação de " + label.toLocaleLowerCase("pt-BR")}>
        {tools.map(({ label, icon: Icon, run }, index) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            aria-pressed={active?.[index] ?? false}
            disabled={!editor}
            title={label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { if (editor) run(editor); }}
          >
            <Icon size={16} aria-hidden />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} className={styles.richText} />
    </div>
  );
}

export function TaskRichText({ html, text }: { html?: string | null; text: string }) {
  // Only HTML sanitized by the task service is returned in the rich text fields.
  return html
    ? <div className={styles.richText} dangerouslySetInnerHTML={{ __html: html }} />
    : <div className={styles.richText} style={{ whiteSpace: "pre-wrap" }}>{text}</div>;
}

"use client";

import { MessageVariables, type MessageOptions } from "./message-variables";
import { useId, useRef, useState, type ComponentProps, type RefObject } from "react";
import { Bold, Braces, Code, Italic, List, ListOrdered, Quote, Strikethrough } from "lucide-react";
import { formatWhatsAppSelection, type WhatsAppFormat } from "@/lib/whatsapp-format";
import { cn } from "@/lib/utils";

const tools = [
  { format: "bold", label: "Negrito", Icon: Bold },
  { format: "italic", label: "Itálico", Icon: Italic },
  { format: "strike", label: "Tachado", Icon: Strikethrough },
  { format: "monospace", label: "Monoespaçado", Icon: Braces },
  { format: "code", label: "Código em linha", Icon: Code },
  { format: "bullet", label: "Lista com marcadores", Icon: List },
  { format: "number", label: "Lista numerada", Icon: ListOrdered },
  { format: "quote", label: "Citação", Icon: Quote },
] as const;

export function WhatsAppFormatToolbar({ editor, onChange, disabled, id, maxCharacters }: {
  editor: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  maxCharacters?: number;
}) {
  const [limitReached, setLimitReached] = useState(false);

  function apply(format: WhatsAppFormat) {
    const field = editor.current;
    if (!field || field.disabled || field.readOnly) return;
    const next = formatWhatsAppSelection(field.value, field.selectionStart, field.selectionEnd, format);
    if ((field.maxLength >= 0 && next.value.length > field.maxLength) || (maxCharacters !== undefined && [...next.value].length > maxCharacters)) {
      setLimitReached(true);
      return;
    }
    setLimitReached(false);
    onChange(next.value);
    requestAnimationFrame(() => {
      if (editor.current !== field) return;
      field.focus();
      field.setSelectionRange(next.start, next.end);
    });
  }

  return (
    <div id={id} className="min-w-0">
      <div role="group" aria-label="Formatação do WhatsApp" className="flex flex-wrap items-center gap-0.5">
        {tools.map(({ format, label, Icon }) => (
          <button
            key={format}
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-secondary hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            onMouseDown={event => event.preventDefault()}
            onClick={() => apply(format)}
          >
            <Icon aria-hidden="true" size={16} />
          </button>
        ))}
      </div>
      {limitReached && <p role="status" className="text-xs text-danger-text">A formatação excede o limite de caracteres.</p>}
    </div>
  );
}

export function WhatsAppTextarea({
  variables, label, value, defaultValue = "", onValueChange, className, fieldClassName, format = true, formatLimit, ...props
}: Omit<ComponentProps<"textarea">, "ref" | "value" | "defaultValue" | "onChange"> & {
  variables?: MessageOptions;
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  fieldClassName?: string;
  format?: boolean;
  formatLimit?: number;
}) {
  const generatedId = useId();
  const id = props.id ?? generatedId;
  const editor = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(defaultValue);

  function update(next: string) {
    if (value === undefined) setDraft(next);
    onValueChange?.(next);
  }

  return (
    <div className={cn("min-w-0 space-y-1", fieldClassName)}>
      {variables ? <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-text-2">{label}</label>
        <MessageVariables options={variables} editor={editor} change={update} label={label}/>
      </div> : <label htmlFor={id} className="block text-sm font-medium text-text-2">{label}</label>}
      {format && !props.readOnly && <WhatsAppFormatToolbar editor={editor} onChange={update} disabled={props.disabled} maxCharacters={formatLimit} />}
      <textarea
        {...props}
        id={id}
        ref={editor}
        value={value ?? draft}
        onChange={event => update(event.currentTarget.value)}
        className={cn("block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-brand focus:ring-1 focus:ring-ring", className)}
      />
    </div>
  );
}

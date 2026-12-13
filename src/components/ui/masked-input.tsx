"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

export type Mask = "phone" | "international" | "cpf" | "cnpj" | "document";

function phone(value: string, international: boolean) {
  const digits = value.replace(/\D/g, "");
  const explicit = value.trimStart().startsWith("+");
  if (!digits) return explicit ? "+" : "";
  const brazil = digits.startsWith("55") && (explicit || international || digits.length > 11);
  if ((!brazil && (explicit || international || digits.length > 11)) || digits.length > 13)
    return (explicit ? "+" : "") + digits;
  const local = brazil ? digits.slice(2) : digits;
  const prefix = brazil ? "+55" : "";
  if (!local) return prefix;
  const area = (prefix ? prefix + " " : "") + "(" + local.slice(0, 2);
  if (local.length <= 2) return area;
  const split = local.length > 10 ? 7 : 6;
  return area + ") " + local.slice(2, split) + (local.length > split ? "-" + local.slice(split) : "");
}

export function formatInput(value: string, mask: Mask) {
  if (mask === "phone" || mask === "international") return phone(value, mask === "international");
  const code = value.toUpperCase().replace(mask === "cpf" ? /\D/g : /[^A-Z0-9]/g, "");
  const company = mask === "cnpj" || (mask === "document" && (code.length > 11 || /[A-Z]/.test(code)));
  const separators: Record<number, string> = company
    ? { 2: ".", 5: ".", 8: "/", 12: "-" }
    : { 3: ".", 6: ".", 9: "-" };
  return Array.from(code, (char, index) => (separators[index] ?? "") + char).join("");
}

type Props = Omit<ComponentProps<"input">, "ref"> & { mask?: Mask };

export function MaskedInput({ mask, ...props }: Props) {
  const kind = mask ?? (props.type === "tel" ? "phone" : undefined);
  return kind ? <Formatted {...props} mask={kind} /> : <input {...props} />;
}

function Formatted({ mask, defaultValue, value, onChange, ...props }: Props & { mask: Mask }) {
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(String(defaultValue ?? ""));
  const isPhone = mask === "phone" || mask === "international";
  useEffect(() => {
    const input = ref.current;
    const form = input?.form;
    if (!form || !input) return;
    // FormData also backs server actions. Keep display separators out of the payload.
    const normalize = (event: FormDataEvent) => {
      const name = input.name;
      if (!name || input.disabled || event.formData.getAll(name).length !== 1) return;
      const raw = input.value.replace(isPhone ? /[() -]/g : /[.\/-]/g, "");
      event.formData.set(name, raw);
    };
    form.addEventListener("formdata", normalize);
    const reset = () => setDraft(String(defaultValue ?? ""));
    form.addEventListener("reset", reset);
    return () => {
      form.removeEventListener("formdata", normalize);
      form.removeEventListener("reset", reset);
    };
  }, [defaultValue, isPhone]);
  return <input ref={ref} type={isPhone ? "tel" : "text"} autoCapitalize={isPhone ? "off" : "characters"}
    inputMode={isPhone ? "tel" : mask === "cpf" ? "numeric" : "text"}
    placeholder={mask === "cpf" ? "000.000.000-00" : mask === "cnpj" ? "00.000.000/0000-00" : undefined}
    {...props} value={formatInput(String(value ?? draft), mask)}
    onChange={event => {
      const input = event.currentTarget;
      const before = input.value.slice(0, input.selectionStart ?? input.value.length);
      const formatted = formatInput(input.value, mask);
      // Keep the caret beside the same digit when editing the middle of a number.
      let count = before.replace(/[^a-z0-9+]/gi, "").length;
      if (!before.startsWith("+") && formatted.startsWith("+")) count++;
      let cursor = 0;
      while (count && cursor < formatted.length) {
        if (/[a-z0-9+]/i.test(formatted.charAt(cursor))) count--;
        cursor++;
      }
      input.value = formatted;
      input.setSelectionRange(cursor, cursor);
      if (value === undefined) setDraft(formatted);
      onChange?.(event);
    }} />;
}

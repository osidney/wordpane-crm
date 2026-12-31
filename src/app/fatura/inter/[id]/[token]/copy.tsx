"use client";
import { useState, useRef } from "react";
import { Copy, Check } from "lucide-react";
import s from "./invoice.module.css";
export function CopyCode({ text, label }: { text: string; label: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  return (
    <div className={s.code}>
      <input ref={field} aria-label={label} value={text} onFocus={(e) => e.target.select()} readOnly />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setStatus("Copiado");
          } catch {
            field.current?.select();
            setStatus("Selecione e copie o código acima.");
          }
        }}
      >
        {status === "Copiado" ? <Check size={16} /> : <Copy size={16} />}Copiar {label}
      </button>
      <span role="status">{status}</span>
    </div>
  );
}

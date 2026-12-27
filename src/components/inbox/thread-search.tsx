"use client";

import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { MessageDto } from "@/lib/types";
import { matchesQuery } from "@/lib/search";
import { chatTool } from "./chat-layout";
import view from "./inbox-layout.module.css";

/** Reutiliza o salto do histórico virtualizado, inclusive para mensagens fora da tela. */
export function ThreadSearch({ messages, onJump, onClose }: {
  messages: MessageDto[];
  onJump: (message: MessageDto) => void;
  onClose: () => void;
}) {
  const [query,setQuery] = useState("");
  const [selected,setSelected] = useState<string | null>(null);
  const matches = useMemo(() => query.trim()
    ? messages.filter(m => matchesQuery(query, {text:[m.text,m.media?.caption,m.media?.fileName]}))
    : [], [messages,query]);
  const index = matches.findIndex(m => m.id === selected);
  function step(direction: 1 | -1) {
    if (!matches.length) return;
    const next = index < 0 ? matches.length - 1 : (index + direction + matches.length) % matches.length;
    const message = matches[next]!;
    setSelected(message.id);
    onJump(message);
  }
  return <div role="search" aria-label="Busca na conversa" className={view.find}
    onKeyDown={e => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
    }}>
    <Search size={15} aria-hidden />
    <input aria-label="Buscar nesta conversa" autoFocus placeholder="Buscar nesta conversa"
      value={query} onChange={e => { setQuery(e.target.value); setSelected(null); }}
      onKeyDown={e => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          step(e.shiftKey ? 1 : -1);
        }
      }} />
    <span role="status">{query.trim() ? index < 0 ? matches.length : `${index + 1}/${matches.length}` : ""}</span>
    <button type="button" className={chatTool} aria-label="Resultado anterior" title="Anterior (Enter)"
      disabled={!matches.length} onClick={() => step(-1)}><ChevronUp size={17}/></button>
    <button type="button" className={chatTool} aria-label="Próximo resultado" title="Próximo (Shift + Enter)"
      disabled={!matches.length} onClick={() => step(1)}><ChevronDown size={17}/></button>
    <button type="button" className={chatTool} aria-label="Fechar busca" onClick={onClose}><X size={16}/></button>
  </div>;
}

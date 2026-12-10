"use client";

import { Bell, BellOff } from "lucide-react";
import { silenciarConversa, useConversaSilenciada } from "@/components/avisos-de-mensajes";

export function ConversationSoundButton({ id }: { id: string }) {
  const muted = useConversaSilenciada(id);
  const label = muted ? "Retirar silêncio desta conversa" : "Silenciar esta conversa";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={muted}
      title={label}
      onClick={() => silenciarConversa(id, !muted)}
      className="crm-band-button flex shrink-0 items-center rounded-full px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {muted ? <BellOff size={15} aria-hidden /> : <Bell size={15} aria-hidden />}
    </button>
  );
}

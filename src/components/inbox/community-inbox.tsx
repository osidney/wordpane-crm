"use client";
import { useState } from "react";
import { MessagesSquare, AtSign, Star, PhoneCall } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import dynamic from "next/dynamic";
const Community = dynamic(() =>
  import("@/components/marketing/community").then((m) => m.Community),
);
const VoiceCenter = dynamic(() =>
  import("@/components/voice-center").then((m) => m.VoiceCenter),
);
import s from "@/components/marketing/marketing.module.css";
const sections = [
  ["comments", "Comentários", MessagesSquare],
  ["reviews", "Avaliações", Star],
  ["mentions", "Menções", AtSign],
  ["calls", "Ligações", PhoneCall],
] as const;
export function CommunityInbox() {
  const [active, set] = useState<(typeof sections)[number] | null>(null);
  return (
    <>
      <details className="mb-2 rounded-lg border bg-card text-xs">
        <summary className="cursor-pointer px-3 py-2 font-semibold text-brand-text">
          Redes, avaliações e ligações
        </summary>
        <div className="grid grid-cols-2 gap-1 p-1">
          {sections.map((item) => {
            const [key, label, Icon] = item;
            return (
              <button
                key={key}
                type="button"
                className="flex min-h-9 items-center gap-1 rounded-lg px-1 font-medium hover:bg-subtle"
                onClick={() => set(item)}
              >
                <Icon size={15} aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </details>
      {active && (
        <CrmDialog
          wide
          stable
          icon={active[2]}
          title={active[1]}
          onClose={() => set(null)}
        >
          <div className={s.content}>
            {active[0] === "calls" ? (
              <VoiceCenter />
            ) : (
              <Community section={active[0]} />
            )}
          </div>
        </CrmDialog>
      )}
    </>
  );
}

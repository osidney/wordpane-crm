"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Copy, ExternalLink, Phone, Reply } from "lucide-react";
import type { InteractivePreview } from "@/lib/uazapi-interactive";
import { LinkedText } from "./linked-text";

const actions = {
  URL: { icon: ExternalLink, label: "Abrir link" },
  COPY: { icon: Copy, label: "Copiar" },
  CALL: { icon: Phone, label: "Ligar" },
  REPLY: { icon: Reply, label: "Responder" },
};

function ButtonRows({ buttons }: { buttons: NonNullable<InteractivePreview["buttons"]> }) {
  const [notice, setNotice] = useState("");
  return <><ul className="mt-2 border-t border-current/15">{buttons.map((button, index) => {
    const { icon: Icon, label } = actions[button.type];
    const content = <><Icon aria-hidden size={15} className="shrink-0" /><span className="min-w-0 break-words"><span className="sr-only">{label}: </span>{button.text}</span></>;
    const style = "flex w-full items-center justify-center gap-2 rounded px-2 py-2 text-center font-semibold text-brand-ink hover:bg-brand-soft focus-visible:outline";
    const value = button.id;
    let action;
    if (button.type === "URL" && value && /^https:\/\//i.test(value)) {
      action = <a href={value} target="_blank" rel="noopener noreferrer" title={label} className={style}>{content}</a>;
    } else if (button.type === "CALL" && value && /^\+?\d{7,15}$/.test(value)) {
      action = <a href={"tel:" + value} title={label} className={style}>{content}</a>;
    } else if (button.type === "COPY" && value) {
      action = <button type="button" title={label} className={style} onClick={async () => {
        try { await navigator.clipboard.writeText(value); setNotice("Copiado."); }
        catch { setNotice("Não foi possível copiar."); }
      }}>{content}</button>;
    } else if (button.type === "REPLY" && value) {
      action = <details><summary className={style + " cursor-pointer"} title="Ver resposta configurada">{content}</summary>
        <p className="break-all px-2 pb-2 text-xs">Resposta configurada: {value}</p></details>;
    } else {
      action = <span className={style} title="Destino indisponível no histórico">{content}</span>;
    }
    return <li key={index} className="border-b border-current/15 last:border-b-0">{action}</li>;
  })}</ul><span className="text-xs" role="status">{notice}</span></>;
}

export function InteractiveHistory({ preview }: { preview: InteractivePreview }) {
  const [position, setPosition] = useState(0);
  const card = preview.cards?.[position];
  return <section aria-label={preview.type === "buttons" ? "Mensagem com botões" : "Carrossel"} className={preview.type === "carousel" ? "w-64 max-w-full" : "max-w-full"}>
    <p className="whitespace-pre-wrap break-words"><LinkedText text={preview.text} whatsapp /></p>
    {preview.type === "buttons" ? <ButtonRows buttons={preview.buttons} /> : card && <div className="mt-2 overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between bg-secondary px-2 py-1 text-xs">
        <span aria-live="polite">Carrossel · {position + 1} de {preview.cards.length}</span>
        <div className="flex gap-1">{([-1, 1] as const).map(step => {
          const Icon = step === -1 ? ChevronLeft : ChevronRight;
          return <button type="button" key={step} aria-label={step === -1 ? "Cartão anterior" : "Próximo cartão"}
            disabled={!preview.cards[position + step]} onClick={() => setPosition(position + step)}
            className="rounded p-1 hover:bg-background disabled:opacity-30"><Icon size={16} /></button>;
        })}</div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-video w-full bg-secondary object-contain" />
      <p className="whitespace-pre-wrap break-words px-2 pt-2"><LinkedText text={card.text} whatsapp /></p>
      <ButtonRows buttons={card.buttons} />
    </div>}
  </section>;
}

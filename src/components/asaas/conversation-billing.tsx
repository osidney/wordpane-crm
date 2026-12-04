"use client";
import panel from "@/components/customer-panel.module.css";
import { chatTool } from "@/components/inbox/chat-layout";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ReceiptText } from "lucide-react";
import { createPortal } from "react-dom";
import type { BillingView } from "@/server/asaas/charges";
import { BillingPanel } from "./billing-panel";

export function ConversationBilling({contactId, conversationId, onSent, detailsLead}: {
  contactId: string; conversationId: string; onSent?: () => void; detailsLead?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [lead, setLead] = useState("");
  const [data, setData] = useState<BillingView | null>(null);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function findOffer() {
      let id = detailsLead;
      if (!id) {
        const res = await fetch("/api/contacts/" + encodeURIComponent(contactId), {signal});
        if (!res.ok) return;
        id = (await res.json()).lead?.id;
      }
      if (!id) return;
      const access = await fetch("/api/asaas/leads/" + encodeURIComponent(id), {method:"HEAD", signal});
      if (access.ok && !signal.aborted) setLead(id);
    }
    void findOffer().catch(() => {});
    return () => {controller.abort(); request.current?.abort();};
  }, [contactId, detailsLead]);
  async function open() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setData(null); setError(false); dialog.current?.showModal();
    try {
      const res = await fetch("/api/asaas/leads/"+encodeURIComponent(lead), {signal:controller.signal,cache:"no-store"});
      if (!res.ok) throw Error();
      const result: BillingView = await res.json();
      if (result.lead.conversationId !== conversationId) throw Error();
      if (!controller.signal.aborted) setData(result);
    } catch { if (!controller.signal.aborted) setError(true); }
  }
  if (!lead) return null;
  return <>
    {detailsLead ? <button type="button" className={panel.offerAction} aria-haspopup="dialog" onClick={() => void open()}><ReceiptText aria-hidden />Ver cobranças</button> : <button
      type="button"
      aria-label="Cobrar"
      title="Cobrar"
      aria-haspopup="dialog"
      onClick={() => void open()}
      className={chatTool}
    >
      <ReceiptText className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
    </button>}
    {createPortal(<dialog ref={dialog} aria-label="Cobrar na conversa" onClose={() => {request.current?.abort();setData(null);}}
      className="max-h-[88vh] w-[min(96vw,40rem)] overflow-auto rounded-xl border bg-background p-3 text-foreground backdrop:bg-black/40">
      <button type="button" onClick={() => dialog.current?.close()} className="rounded px-3 py-2 text-sm text-brand-text">Voltar à conversa</button>
      {error ? <p role="alert">Não foi possível abrir a oferta desta conversa.</p> : data ? <BillingPanel leadId={lead} initial={data} inConversation onUpdated={onSent}/> : <p role="status">Carregando oferta…</p>}
    </dialog>, document.body)}
  </>;
}

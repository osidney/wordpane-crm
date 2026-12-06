"use client";
import panel from "@/components/customer-panel.module.css";
import { chatTool } from "@/components/inbox/chat-layout";
import { useEffect, useRef, useState } from "react";
import { ReceiptText } from "lucide-react";
import { createPortal } from "react-dom";
import type { BillingView } from "@/server/asaas/charges";
import { ConversationDialog } from "@/components/inbox/conversation-dialog";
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
    {createPortal(
      <ConversationDialog
        ref={dialog}
        title="Cobranças da oferta"
        subtitle={data ? [data.lead.name, data.lead.phone].filter(Boolean).join(" · ") : undefined}
        icon={ReceiptText}
        size="wide"
        onClose={() => {
          request.current?.abort();
          setData(null);
        }}
      >
        {error ? (
          <p role="alert" className="px-4 py-3 text-sm text-danger-text">Não foi possível abrir a oferta desta conversa.</p>
        ) : data ? (
          <BillingPanel leadId={lead} initial={data} inConversation onUpdated={onSent} />
        ) : (
          <p role="status" className="px-4 py-3 text-sm text-text-2">Carregando oferta…</p>
        )}
      </ConversationDialog>,
      document.body,
    )}
  </>;
}

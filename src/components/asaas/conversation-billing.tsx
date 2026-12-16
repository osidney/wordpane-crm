"use client";
import { Button } from "@/components/ui/button";
import panel from "@/components/customer-panel.module.css";
import { chatTool } from "@/components/inbox/chat-layout";
import { useEffect, useRef, useState } from "react";
import { ReceiptText } from "lucide-react";
import { createPortal } from "react-dom";
import type { BillingView } from "@/server/asaas/charges";
import { ConversationDialog } from "@/components/inbox/conversation-dialog";
import { BillingPanel } from "./billing-panel";

export function ConversationBilling({contactId, conversationId, onSent, details}: {
  contactId: string; conversationId: string; onSent?: () => void; details?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [lead, setLead] = useState<string | null>(null);
  const [canCreate, setCanCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const endpoint = "/api/asaas/conversations/" + encodeURIComponent(conversationId);
  const [data, setData] = useState<BillingView | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLead(null);
    async function findOffer() {
      const res = await fetch(endpoint, { signal, cache: "no-store" });
      if (!res.ok) return;
      const result = await res.json();
      if (signal.aborted || result.contactId !== contactId) return;
      setCanCreate(result.canCreate);
      setLead(result.leadId ?? "");
    }
    void findOffer().catch(() => {});
    return () => {controller.abort(); request.current?.abort();};
  }, [contactId, endpoint]);
  async function open(create = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setData(null); setError("");
    if (!dialog.current?.open) dialog.current?.showModal();
    setCreating(!lead);
    try {
      let id = lead;
      if (!id) {
        const response = await fetch(endpoint, { method: create ? "POST" : "GET", cache: "no-store", signal: controller.signal });
        const payload = await response.json();
        if (!response.ok || (create && !payload.leadId) || payload.contactId !== contactId) {
          if (!controller.signal.aborted) setError(payload.error?.message || "Não foi possível criar a negociação.");
          return;
        }
        if (controller.signal.aborted) return;
        setCanCreate(payload.canCreate);
        if (!payload.leadId) return;
        id = payload.leadId;
        setLead(payload.leadId);
      }
      if (!id) return;
      const res = await fetch("/api/asaas/leads/"+encodeURIComponent(id), {signal:controller.signal,cache:"no-store"});
      if (!res.ok) throw Error();
      const result: BillingView = await res.json();
      if (result.lead.conversationId !== conversationId) throw Error();
      if (!controller.signal.aborted) setData(result);
    } catch { if (!controller.signal.aborted) setError("Não foi possível abrir as cobranças desta conversa."); }
    finally { if (!controller.signal.aborted) setCreating(false); }
  }
  if (lead === null) return null;
  return <>
    {details ? <button type="button" className={panel.offerAction} aria-haspopup="dialog" onClick={() => void open()}><ReceiptText aria-hidden />Ver cobranças</button> : <button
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
        title="Cobranças da conversa"
        subtitle={data ? [data.lead.name, data.lead.phone].filter(Boolean).join(" · ") : undefined}
        icon={ReceiptText}
        size="wide"
        onClose={() => {
          request.current?.abort();
          setCreating(false);
          setData(null);
        }}
      >
        {!lead && !creating ? (
          <div className="grid justify-items-start gap-3 p-5 text-sm">
            <p>Este contato ainda não tem uma negociação.</p>
            {canCreate ? <>
              <p>A negociação entrará na primeira etapa aberta do funil padrão. Você poderá revisar os dados antes de emitir a cobrança.</p>
              {error && <p role="alert" className="text-danger-text">{error}</p>}
              <Button onClick={() => void open(true)}>
                Criar negociação e continuar
              </Button>
            </> : <p>Solicite a criação da negociação a alguém com acesso ao funil de vendas e ao financeiro.</p>}
          </div>
        ) : error ? (
          <p role="alert" className="px-4 py-3 text-sm text-danger-text">{error}</p>
        ) : data ? (
          <BillingPanel leadId={lead} initial={data} inConversation onUpdated={onSent} />
        ) : (
          <p role="status" className="px-4 py-3 text-sm text-text-2">Carregando dados…</p>
        )}
      </ConversationDialog>,
      document.body,
    )}
  </>;
}

"use client";
import { Button } from "@/components/ui/button";
import panel from "@/components/customer-panel.module.css";
import { chatTool } from "@/components/inbox/chat-layout";
import { useCallback, useEffect, useRef, useState } from "react";
import { ReceiptText } from "lucide-react";
import { createPortal } from "react-dom";
import type { BillingView } from "@/server/asaas/charges";
import { ConversationDialog } from "@/components/inbox/conversation-dialog";
import { BillingPanel } from "./billing-panel";

type BillingChoice = { id: string; title: string | null; removed: boolean; cycle: "once" | "monthly" };

export function ConversationBilling({contactId, conversationId, leadId, onSent, details, deferLookup, onShortcutReady}: {
  leadId?: string | null;
  contactId: string; conversationId: string; onSent?: () => void; details?: boolean;
  deferLookup?: boolean;
  onShortcutReady?: (target: HTMLElement, open: () => void) => () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [lead, setLead] = useState<string | null>(null);
  const [canCreate, setCanCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const endpoint = "/api/asaas/conversations/" + encodeURIComponent(conversationId)
    + (leadId ? "?leadId=" + encodeURIComponent(leadId) : "");
  const [choices, setChoices] = useState<BillingChoice[]>([]);
  const [data, setData] = useState<BillingView | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLead(null);
    setChoices([]);
    setData(null);
    setError("");
    async function findOffer() {
      const res = await fetch(endpoint, { signal, cache: "no-store" });
      if (!res.ok) return;
      const result = await res.json();
      if (signal.aborted || result.contactId !== contactId) return;
      setChoices(result.choices ?? []);
      setCanCreate(result.canCreate);
      setLead(result.leadId ?? "");
    }
    // No painel Comercial o acesso já foi conferido pelo servidor da caixa de
    // entrada. Consultar a negociação só ao abrir, com a validação da conversa.
    if (!deferLookup) void findOffer().catch(() => {});
    return () => {controller.abort(); request.current?.abort();};
  }, [contactId, endpoint, deferLookup]);
  const open = useCallback(async (create = false, chosen?: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setData(null); setError("");
    if (!dialog.current?.open) dialog.current?.showModal();
    setCreating(true);
    try {
      let id = chosen;
      if (!id) {
        setCanCreate(false);
        const response = await fetch(endpoint, { method: create ? "POST" : "GET", cache: "no-store", signal: controller.signal });
        const payload = await response.json();
        if (!response.ok || (create && !payload.leadId) || payload.contactId !== contactId) {
          if (!controller.signal.aborted) setError(payload.error?.message || "Não foi possível localizar a negociação desta conversa.");
          return;
        }
        if (controller.signal.aborted) return;
        setCanCreate(payload.canCreate);
        setChoices(payload.choices ?? []);
        setLead(payload.leadId ?? "");
        if (!payload.leadId) return;
        id = payload.leadId;
      }
      if (!id) return;
      setLead(id);
      const res = await fetch("/api/asaas/leads/"+encodeURIComponent(id), {signal:controller.signal,cache:"no-store"});
      if (!res.ok) throw Error();
      const result: BillingView = await res.json();
      if (result.lead.conversationId !== conversationId || result.lead.contactId !== contactId) throw Error();
      if (!controller.signal.aborted) setData(result);
    } catch { if (!controller.signal.aborted) setError("Não foi possível abrir as cobranças desta conversa."); }
    finally { if (!controller.signal.aborted) setCreating(false); }
  }, [contactId, conversationId, endpoint]);
  const visible = deferLookup || lead !== null;
  useEffect(() => {
    if (visible && trigger.current && onShortcutReady) {
      return onShortcutReady(trigger.current, () => void open());
    }
  }, [visible, onShortcutReady, open]);
  if (!visible) return null;
  return <>
    {details ? <button ref={trigger} type="button" className={panel.offerAction} aria-haspopup="dialog" onClick={() => void open()}><ReceiptText aria-hidden />Ver cobranças</button> : <button
      type="button"
      aria-label="Cobrar"
      title="Cobrar"
      aria-haspopup="dialog"
      onClick={() => void open()}
      className={chatTool}
    >
      <ReceiptText className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
    </button>}
    {typeof document !== "undefined" && createPortal(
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
        {choices.length > 0 && <div className="grid gap-1 border-b border-border px-5 py-3 text-sm">
          <label className="grid gap-1 font-medium">Negociação
            <select className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
              disabled={creating || !!leadId || choices.length === 1} value={lead ?? ""}
              onChange={event => void open(false, event.target.value)}>
              {!lead && <option value="">Escolha a negociação para ver as cobranças</option>}
              {choices.map(item => <option key={item.id} value={item.id}>
                {item.title || "Negociação"} · #{item.id.slice(-6).toUpperCase()} · {item.cycle === "monthly" ? "Mensal" : "Pontual"}
                {item.removed ? " · Fora do funil" : ""}
              </option>)}
            </select>
          </label>
        </div>}
        {error ? (
          <p role="alert" className="px-4 py-3 text-sm text-danger-text">{error}</p>
        ) : !lead && !creating && !choices.length ? (
          <div className="grid justify-items-start gap-3 p-5 text-sm">
            <p>Este contato ainda não tem uma negociação.</p>
            {canCreate ? <>
              <p>A negociação entrará na primeira etapa aberta do funil padrão. Você poderá revisar os dados antes de emitir a cobrança.</p>
              <Button onClick={() => void open(true)}>
                Criar negociação e continuar
              </Button>
            </> : <p>Solicite a criação da negociação a alguém com acesso ao funil de vendas e ao financeiro.</p>}
          </div>
        ) : !lead && !creating ? null : data && lead ? (
          <BillingPanel key={lead} leadId={lead} initial={data} inConversation onUpdated={onSent} />
        ) : (
          <p role="status" className="px-4 py-3 text-sm text-text-2">Carregando dados…</p>
        )}
      </ConversationDialog>,
      document.body,
    )}
  </>;
}

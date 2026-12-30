"use client";
import css from "@/components/customer-panel.module.css";
import { SalesTools } from "@/components/pipeline/sales-tools";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { brl, statuses } from "@/lib/proposals";
import { Button } from "@/components/ui/button";
import { ProposalWhatsAppMessage } from "./whatsapp-message";
import { useProposalsEnabled } from "./module-context";

type Row = {
  id: string;
  title: string;
  leadId?: string | null;
  dealTitle?: string | null;
  totalCents: number;
  status: keyof typeof statuses;
  sentAt: string | null;
  delivery: string | null;
  paymentStatus: string | null;
  environment: string | null;
  billingError: string | null;
};
type Result = { proposals: Row[]; canManage: boolean };

type Props = {
  contactId: string;
  leadId?: string;
  context?: { lead:string; stage:string; conversation:string; whatsapp: boolean };
  onShortcutReady?: (target: HTMLElement, open: () => void) => () => void;
};
export function ConversationProposals(props: Props) {
  const enabled = useProposalsEnabled();
  return enabled ? <Panel key={JSON.stringify([props.contactId, props.leadId])} {...props} /> : null;
}

function Panel({ contactId, leadId, context, onShortcutReady }: Props) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = details.current;
    if (panel && summary.current && onShortcutReady) {
      return onShortcutReady(summary.current, () => { panel.open = true; });
    }
  }, [onShortcutReady]);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState("");
  const [confirmSend, setConfirmSend] = useState<Row | null>(null);
  const [feedback, setFeedback] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const res = await fetch(
        "/api/contacts/" + encodeURIComponent(contactId) + "/proposals" + (leadId ? "?leadId=" + encodeURIComponent(leadId) : ""),
        { signal, cache: "no-store" },
      );
      if (!res.ok) throw new Error("Não foi possível consultar as propostas.");
      setResult(await res.json());
    },
    [contactId, leadId],
  );
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    void load(abort.signal).catch(() => {
      if (!abort.signal.aborted)
        setFeedback("Não foi possível consultar as propostas.");
    });
    return () => abort.abort();
  }, [open, load]);
  async function send(
    id: string,
    action: "send" | "billing" | "resendPayment",
    message?: string,
  ) {
    if (busy) return;
    setBusy(id);
    setFeedback("");
    try {
      const response = await fetch("/api/proposals/" + id + "/delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, requestId: crypto.randomUUID(), message: message || undefined }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error?.message || "Não foi possível confirmar o envio.",
        );
      setFeedback(
        action === "send"
          ? "Proposta enviada pelo WhatsApp."
          : data.delivery === "sent"
            ? "Cobrança enviada pelo WhatsApp."
            : "Situação da cobrança atualizada.",
      );
    } catch (e) {
      if (action === "send") throw e;
      setFeedback(e instanceof Error ? e.message : "Falha ao enviar.");
    } finally {
      setBusy("");
      await load().catch(() => {});
    }
  }
  return (
    <details
      ref={details}
      className="min-w-0"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary ref={summary} className={css.offerAction + " cursor-pointer"}>
        <FileText
          size={15}
          aria-hidden
          className="mr-2 inline-block"
        />
        Propostas
        {result && <span className="rounded-full bg-subtle px-2 text-xs">{result.proposals.length}</span>}
      </summary>
      <div className="mt-3 space-y-3">
        <Link
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text"
          href={"/propostas?nova=1&contactId=" + encodeURIComponent(contactId) + (leadId ? "&leadId=" + encodeURIComponent(leadId) : "")}
        >
          <Plus size={14} />
          Nova proposta
        </Link>
        {result?.proposals.map((p) => (
          <article
            key={p.id}
            className="space-y-2 rounded-xl border bg-surface p-3"
          >
            <Link
              href={"/propostas?id=" + p.id}
              className="block break-words text-sm font-semibold hover:underline"
            >
              {p.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              {p.dealTitle && <span className="block break-words font-medium text-brand-text">{p.dealTitle}</span>}
              {brl(p.totalCents)} · {statuses[p.status]}
            </p>
            {context && context.lead === p.leadId && p.status === "published" && <SalesTools fixed="follow" proposal={p} {...context} />}
            {p.billingError && (
              <p className="text-xs text-muted-foreground">{p.billingError}</p>
            )}
            {result.canManage && p.status !== "draft" && (
              <div className="flex flex-wrap gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => setConfirmSend(p)}
                >
                  {p.sentAt ? "Reenviar proposta" : "Enviar proposta"}
                </Button>
                {p.status === "accepted" &&
                  (p.delivery === "sent" &&
                  ["PENDING", "OVERDUE"].includes(p.paymentStatus || "") ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => void send(p.id, "resendPayment")}
                    >
                      Reenviar cobrança
                    </Button>
                  ) : (
                    p.delivery !== "sent" &&
                    p.environment !== "sandbox" &&
                    p.paymentStatus !== "DELETED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!!busy}
                        onClick={() => void send(p.id, "billing")}
                      >
                        Consultar cobrança
                      </Button>
                    )
                  ))}
              </div>
            )}
          </article>
        ))}
        {confirmSend && (
          <ProposalWhatsAppMessage title={[confirmSend.title,confirmSend.dealTitle].filter(Boolean).join(" · ")} busy={!!busy} onClose={() => setConfirmSend(null)}
            onSend={message => send(confirmSend.id, "send", message)} />
        )}
        {result?.proposals.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {leadId ? "Nenhuma proposta vinculada a esta negociação." : "Nenhuma proposta vinculada a este contato."}
          </p>
        )}
        {!result && !feedback && (
          <p className="text-xs text-muted-foreground">Carregando propostas…</p>
        )}
        {feedback && (
          <p role="status" className="text-xs">
            {feedback}
          </p>
        )}
      </div>
    </details>
  );
}

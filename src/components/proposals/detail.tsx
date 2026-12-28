"use client";

import { DealLink } from "./proposal-deal";
import { ProposalActivity } from "./activity";
import { InternalComments } from "@/components/mentions/comments";
import {RegistrationLink} from "@/components/contacts/registration-link";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Download,
  FileText,
  MessageCircle,
  Pencil,
  Receipt,
  Send,
  Trash2,
} from "lucide-react";
import { useData } from "@/components/prospecting/common";
import {
  brl,
  fields,
  localDate,
  paymentMethods,
  type Document,
  type ProposalLink,
  type Field,
} from "@/lib/proposals";
import { ProposalWhatsAppMessage } from "./whatsapp-message";
import { PageHead, Status, write } from "./shared";
import s from "./proposals.module.css";
type Delivery = {
  environment: "sandbox" | "production" | null;
  billingComplete: boolean | null;
  chargeId: string | null;
  invoiceUrl: string | null;
  paymentStatus: string | null;
  createState: string | null;
  delivery: string | null;
  proposalSentAt: string | null;
  dispatchWarning: string | null;
  billingError: string | null;
};
export function ProposalDetail({
  proposal: p,
  links,
  canManage,
  canEdit = false,
  canCreateProject = false,
  today,
}: {
  proposal: Document & ProposalLink & { contactId: string; visibleFields: Field[] };
  links: { url: string; pdfUrl: string } | null;
  canManage: boolean;
  canEdit?: boolean;
  canCreateProject?: boolean;
  today: string;
}) {
  const router = useRouter(),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [confirmRemoval, setConfirmRemoval] = useState(false),
    [confirmSend, setConfirmSend] = useState(false);
  const delivery = useData<Delivery>(
    "/api/proposals/" + p.id + "/delivery",
    revision,
  );
  async function action(kind: "send" | "billing" | "resendPayment", outgoingMessage?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await write<Delivery>(
        "/api/proposals/" + p.id + "/delivery",
        "POST",
        { action: kind, requestId: crypto.randomUUID(), message: outgoingMessage || undefined },
      );
      if (kind === "send" && result.proposalSentAt)
        setMessage("Proposta enviada pelo WhatsApp.");
      if (kind !== "send")
        setMessage(result.billingError || "Situação da cobrança atualizada.");
    } catch (e) {
      if (kind === "send") throw e;
      setError((e as Error).message);
    } finally {
      setRevision((n) => n + 1);
      router.refresh();
      setBusy(false);
    }
  }
  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await write("/api/proposals/" + p.id, "DELETE");
      router.replace("/propostas");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const bill = delivery.data;
  const canResend =
    !!bill?.invoiceUrl &&
    bill.billingComplete &&
    bill.environment === "production" &&
    bill.delivery === "sent" &&
    ["PENDING", "OVERDUE"].includes(bill.paymentStatus || "");
  const deliveryLabel =
    bill?.delivery === "sent"
      ? "Enviada pelo WhatsApp"
      : bill?.environment === "sandbox"
        ? "Ambiente de testes"
        : bill?.delivery === "sending"
          ? "Envio em andamento"
          : "Envio pendente";
  return (
    <main className={s.workspace}>
      <Link className={s.back} href="/propostas">
        <ArrowLeft size={15} /> Propostas
      </Link>
      <PageHead title={p.title} subtitle={p.customer.name}>
        {canCreateProject && p.status==="accepted" && <Link className={s.secondary}
          href={"/projetos?"+new URLSearchParams({proposta:p.id})}>Criar ou abrir projeto</Link>}
        <Status status={p.status} expired={p.validUntil < today} />
        {canEdit && p.status === "draft" && (
          <Link
            href={"/propostas?id=" + p.id + "&editar=1"}
            className={s.secondary}
          >
            <Pencil size={15} /> Editar
          </Link>
        )}
        {canManage && p.status !== "accepted" && <button type="button" className={s.secondary} disabled={busy} onClick={() => { setError(""); setConfirmRemoval(true); }}><Trash2 size={15} /> Excluir proposta</button>}
      </PageHead>
      <div className={s.editor}>
        <div className={s.stack}>
          <section className={s.panel}>
            <h2>
              <FileText size={18} /> Proposta comercial
            </h2>
            <DealLink proposal={p} />
            <div className={s.documentMeta}>
              <div>
                <small>Validade</small>
                <strong>{localDate(p.validUntil)}</strong>
              </div>
              <div>
                <small>Vencimento</small>
                <strong>{localDate(p.dueDate)}</strong>
              </div>
              <div>
                <small>Forma de pagamento</small>
                <strong>{paymentMethods[p.billingType]}</strong>
              </div>
            </div>
            <h3>Cliente</h3>
            <strong>{p.customer.name}</strong>
            <Link className={s.back} href={"/propostas?" + new URLSearchParams({contactId:p.contactId, ver:p.id})}>
              Ver propostas deste contato <ArrowUpRight size={15} />
            </Link>
            <RegistrationLink key={p.contactId} id={p.contactId} phone={p.customer.phone}/>
            <dl className={s.customerFields}>
              {Object.entries(fields).map(([key, label]) => {
                const val = p.customer[key as Field];
                return val ? (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{val}</dd>
                  </div>
                ) : null;
              })}
            </dl>
            {p.description && (
              <>
                <h3>Escopo</h3>
                <p className={s.prose}>{p.description}</p>
              </>
            )}
          </section>
          <section className={s.panel}>
            <h2>Produtos e serviços</h2>
            {p.items.map((i, index) => (
              <div className={s.lineItem} key={index}>
                <div>
                  <strong>{i.name}</strong>
                  {i.description && <p>{i.description}</p>}
                  <small>
                    {i.quantity} × {brl(i.unitCents)}
                  </small>
                </div>
                <strong>{brl(i.unitCents * i.quantity)}</strong>
              </div>
            ))}
          </section>
          {(p.deliveryTerms || p.terms) && (
            <section className={s.panel}>
              {p.deliveryTerms && (
                <>
                  <h2>Prazos de entrega</h2>
                  <p className={s.prose}>{p.deliveryTerms}</p>
                </>
              )}
              {p.terms && (
                <>
                  <h2>Condições e observações</h2>
                  <p className={s.prose}>{p.terms}</p>
                </>
              )}
            </section>
          )}
          <ProposalActivity key={p.id+"-"+revision} id={p.id} canEdit={canEdit && p.status!=="accepted" && (p.status==="draft" || p.validUntil>=today)}/>
        </div>
        <aside className={s.side}>
          <section className={s.quoteSummary} aria-label="Valor da proposta">
            <div className={s.quoteSummaryIntro}>
              <small>Total da proposta</small>
              <strong>{brl(p.totalCents)}</strong>
            </div>
            <p>{p.items.length} {p.items.length === 1 ? "item" : "itens"} · {paymentMethods[p.billingType]}</p>
          </section>
          <section className={s.panel}>
            <h2>
              <MessageCircle size={18} /> Envio ao cliente
            </h2>
            {bill?.proposalSentAt && (
              <p className={s.muted}>
                <Check size={15} /> Enviada em{" "}
                {new Date(bill.proposalSentAt).toLocaleString("pt-BR")}
              </p>
            )}
            {canManage ? (
              <button
                className={s.primary}
                disabled={
                  busy || (p.status !== "accepted" && p.validUntil < today)
                }
                onClick={() => setConfirmSend(true)}
              >
                <Send size={15} />
                {busy
                  ? "Processando…"
                  : bill?.proposalSentAt
                    ? "Reenviar proposta"
                    : "Enviar pelo WhatsApp"}
              </button>
            ) : (
              <p className={s.muted}>
                Um administrador pode publicar e enviar este documento.
              </p>
            )}
            {confirmSend && (
              <ProposalWhatsAppMessage title={[p.title,p.dealTitle].filter(Boolean).join(" · ")} busy={busy} onClose={() => setConfirmSend(false)}
                onSend={message => action("send", message)} />
            )}
            {links && (
              <div className={s.actions}>
                <a
                  className={s.secondary}
                  target="_blank"
                  rel="noreferrer"
                  href={links.url}
                >
                  Abrir proposta <ArrowUpRight size={14} />
                </a>
                <a
                  className={s.secondary}
                  href={links.pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={14} /> PDF
                </a>
              </div>
            )}
            {p.status === "draft" && (
              <p className={s.muted}>
                O cliente recebe os links da proposta e do PDF. O conteúdo fica
                fixo após a publicação.
              </p>
            )}
          </section>
          {p.status === "accepted" && (
            <section className={s.panel}>
              <h2>
                <Receipt size={18} /> Cobrança
              </h2>
              <p className={s.muted}>
                {bill?.invoiceUrl
                  ? "Cobrança emitida."
                  : "Aguardando emissão da cobrança."}
              </p>
              {bill?.chargeId && <small>{deliveryLabel}</small>}
              {bill?.billingError && <p role="alert">{bill.billingError}</p>}
              {bill?.invoiceUrl && (
                <a
                  className={s.secondary}
                  href={bill.invoiceUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  Abrir cobrança <ArrowUpRight size={15} />
                </a>
              )}
              {canManage && (canResend || !bill?.billingComplete) && (
                <button
                  className={s.secondary}
                  disabled={busy}
                  onClick={() =>
                    action(canResend ? "resendPayment" : "billing")
                  }
                >
                  {canResend
                    ? "Reenviar cobrança"
                    : "Consultar e concluir envio"}
                </button>
              )}
            </section>
          )}
          {error && !confirmRemoval && (
            <p className={s.panel} role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className={s.panel} role="status">
              {message}
            </p>
          )}
          {bill?.dispatchWarning && <p className={s.panel} role="status">{bill.dispatchWarning}</p>}
          {delivery.error && <p role="alert">{delivery.error}</p>}
          <InternalComments key={p.id} kind="proposal" record={p.id} />
        </aside>
      </div>
      {confirmRemoval && (
        <CrmDialog confirmation="danger" title="Excluir proposta?" description={p.title} icon={Trash2} busy={busy}
          onClose={() => setConfirmRemoval(false)}
          footer={<>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmRemoval(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>{busy ? "Excluindo…" : "Excluir proposta"}</Button>
          </>}
        >
          <p className="text-sm text-text-2">Os links da proposta e do PDF deixarão de funcionar. Os retornos vinculados serão removidos.</p>
          {error && <p className="mt-3 text-sm text-danger-text" role="alert">{error}</p>}
        </CrmDialog>
      )}
    </main>
  );
}

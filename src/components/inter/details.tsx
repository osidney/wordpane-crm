import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Copy, ExternalLink, FileCheck2, Mail, MessageCircle, ReceiptText, RefreshCw,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { InterChargeView } from "@/lib/inter";
import { formatMoneyCents } from "@/lib/money";
import { Alert, ChargeStatus, dateLabel, environmentLabel, problem, request } from "./shared";
import s from "./inter.module.css";

function Share({ charge, link }: { charge: InterChargeView; link: string }) {
  const [result, setResult] = useState("");
  const digits = charge.phone?.replace(/\D/g, "") ?? "";
  const phone = /^\d{10,11}$/.test(digits) && !charge.phone?.startsWith("+") ? "55" + digits : digits;
  const email = charge.email?.trim();
  const subject = "Cobrança " + charge.reference;
  const message = "Olá! Segue a cobrança de " + formatMoneyCents(charge.amountCents, "BRL") +
    ", com vencimento em " + dateLabel(charge.dueDate) + ". Acesse a fatura em " + link;
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <Button type="button" variant="outline" onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setResult("Link copiado.");
          } catch {
            setResult("Selecione o endereço e copie o link manualmente.");
          }
        }}>
          <Copy size={16} aria-hidden />Copiar link
        </Button>
        {charge.environment === "production" && (
          <>
            {/^[1-9]\d{7,14}$/.test(phone) && (
              <a className={buttonVariants({ variant: "outline" })} target="_blank" rel="noopener noreferrer"
                href={"https://wa.me/" + phone + "?text=" + encodeURIComponent(message)}>
                <MessageCircle size={16} aria-hidden />WhatsApp
              </a>
            )}
            {email && /^[^\s@?&#%,;:]+@[^\s@?&#%,;:]+$/.test(email) && (
              <a className={buttonVariants({ variant: "outline" })}
                href={"mailto:" + encodeURIComponent(email).replace("%40", "@") +
                  "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message)}>
                <Mail size={16} aria-hidden />E-mail
              </a>
            )}
          </>
        )}
      </div>
      {result && <p role="status" className={s.muted}>{result}</p>}
      {result && result !== "Link copiado." && (
        <input className={s.muted} aria-label="Link da fatura" readOnly value={link} onFocus={(e) => e.target.select()} />
      )}
    </div>
  );
}

export function ChargeDetails({
  id, initial, local, fiscal, canWrite, onClose, onRefresh,
}: {
  id: string;
  initial?: InterChargeView;
  local: boolean;
  fiscal: boolean;
  canWrite: boolean;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [row, setRow] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [synced, setSynced] = useState(false);
  const url = "/api/inter/" + encodeURIComponent(id);
  const polling = row?.state;
  // Consulte apenas o CRM durante a emissão e nos primeiros minutos da fatura aberta.
  useEffect(() => {
    const followPayment = polling === "open" && !local;
    if (busy || (polling && polling !== "issuing" && !followPayment)) return;
    const delay = followPayment ? 20_000 : 10_000;
    const controller = new AbortController();
    let timer: number;
    let retries = 0;
    async function check() {
      try {
        const { charge } = await request<{ charge: InterChargeView }>(url, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setRow(charge);
        setError("");
        if (charge.state === polling && ++retries < 13) {
          timer = window.setTimeout(check, delay);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(problem(err));
      }
    }
    if (polling) timer = window.setTimeout(check, delay);
    else void check();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [busy, url, polling, local]);

  async function sync() {
    if (busy) return;
    setBusy(true);
    setError("");
    setSynced(false);
    try {
      const manual = row && canWrite && !local;
      const { charge } = await request<{ charge: InterChargeView }>(
        manual ? url + "/sync" : url, manual ? {} : undefined,
      );
      setRow(charge);
      setSynced(true);
      onRefresh();
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  const production = !local && row?.environment === "production";
  const paid = row?.state === "paid";
  const invoice = production && paid && fiscal && row;
  const link = row?.link && row.state === "open" ? row.link : null;
  return (
    <CrmDialog
      icon={ReceiptText}
      title="Detalhes da cobrança"
      description={row ? row.reference + " · " + environmentLabel(row.environment, local) : ""}
      busy={busy}
      onClose={() => { onClose(); if (row?.state !== initial?.state) onRefresh(); }}
      footer={<>
        <Button type="button" variant="outline" onClick={sync} disabled={busy}>
          <RefreshCw size={16} className={busy ? "animate-spin" : ""} aria-hidden />
          {busy ? "Atualizando…" : "Atualizar situação"}
        </Button>
        {invoice && (
          <Link className={buttonVariants()} href={invoice.invoiceId
            ? "/notas-fiscais?nota=" + encodeURIComponent(invoice.invoiceId) + "&environment=production"
            : "/notas-fiscais?inter=" + encodeURIComponent(invoice.id)}>
            <FileCheck2 size={16} aria-hidden />{invoice.invoiceId ? "Ver NFS-e" : "Preparar NFS-e"}
          </Link>
        )}
        {link && (
          <a className={buttonVariants()} href={link} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} aria-hidden />Abrir fatura
          </a>
        )}
      </>}
    >
      <div className={s.stack}>
        <Alert message={error} />
        {!row && !error && <p className={s.muted}>Carregando cobrança…</p>}
        {row && (
          <>
            <div className={s.summary}>
              <div>
                <span className={s.muted}>{row.payerName}</span>
                <strong className="block text-2xl tracking-tight">{formatMoneyCents(row.amountCents, "BRL")}</strong>
              </div>
              <ChargeStatus state={row.state} />
            </div>
            <dl className={s.facts}>
              <div><dt>Descrição</dt><dd>{row.description}</dd></div>
              <div><dt>Vencimento</dt><dd>{dateLabel(row.dueDate)}</dd></div>
              {paid && <div><dt>Pagamento</dt><dd>{row.method === "pix" ? "Pix" : row.method === "boleto" ? "Boleto" : "Confirmado"}</dd></div>}
              {row.paidAt && <div><dt>Recebida em</dt><dd>{dateLabel(row.paidAt)}</dd></div>}
              {row.state === "open" && !local && (
                <div><dt>Opções na fatura</dt><dd>{row.hasPix ? "Boleto e Pix" : "Boleto"}</dd></div>
              )}
            </dl>
            {row.state === "issuing" && <p role="status" className={s.notice}>
              O Inter está processando a emissão. A fatura aparecerá aqui quando estiver pronta.
            </p>}
            {row.issue && <p className={s.warning}>{row.issue}</p>}
            {link && canWrite && production && (
              <div className={s.stack}>
                <div><h3 className="font-semibold">Compartilhar fatura</h3>
                  <p className={s.muted}>Confira o destinatário e a mensagem antes de enviar pelo aplicativo escolhido.</p></div>
                <Share charge={row} link={link} />
              </div>
            )}
            {!production && <p className={s.warning}>Esta cobrança de teste não gera pagamento real nem NFS-e.</p>}
            {invoice && !invoice.invoiceId && <p className={s.notice}>Revise os dados do serviço no módulo de notas fiscais antes de emitir a NFS-e.</p>}
          </>
        )}
        {synced && <p role="status" className={s.muted}>Situação atualizada.</p>}
      </div>
    </CrmDialog>
  );
}

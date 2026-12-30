"use client";

import { useState, useSyncExternalStore } from "react";
import { Copy, MessageCircle, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { guardarBorrador, leerBorrador } from "@/lib/borradores";
import { CopyConsultation } from "./copy-consultation";
import { invoiceConversation } from "./invoice-share-target";
import styles from "./fiscal.module.css";

type Props = {
  environment: string;
  provider: string;
  state: string;
  number: string | null;
  accessKey: string | null;
  local: boolean;
  contactId?: string;
};

const subscribe = () => () => {};
const nativeShare = () => typeof navigator.share === "function";

export function openInvoiceDraft(id: string, message: string) {
  const existing = leerBorrador("responder", id);
  if (existing && existing !== message)
    return "Essa conversa já tem um rascunho. Copie a mensagem para preservar o texto anterior.";
  guardarBorrador("responder", id, message);
  if (leerBorrador("responder", id) !== message)
    return "Não foi possível salvar o rascunho neste navegador. Copie a mensagem.";
  window.location.assign("/inbox?conversation=" + encodeURIComponent(id));
  return "";
}

export function InvoiceShare({
  environment,
  provider,
  state,
  number,
  accessKey,
  local,
  contactId,
}: Props) {
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const canShare = useSyncExternalStore(subscribe, nativeShare, () => false);
  if (
    local ||
    environment !== "production" ||
    provider !== "nacional" ||
    state !== "issued" ||
    !number ||
    !/^\d{1,13}$/.test(number) ||
    !accessKey ||
    !/^\d{50}$/.test(accessKey)
  )
    return null;

  const url = "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=" + accessKey;
  const message =
    "Olá! Sua NFS-e nº " +
    number +
    " foi emitida. Consulte a nota no portal nacional pelo link abaixo.\n\n" +
    url;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setNotice("Mensagem copiada. Confira o destinatário antes de enviar.");
    } catch {
      setNotice("Selecione e copie a mensagem acima.");
    }
  }

  async function share() {
    setNotice("");
    try {
      await navigator.share({ text: message });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setNotice("Não foi possível abrir as opções de compartilhamento. Copie a mensagem.");
    }
  }

  async function prepare() {
    setNotice("");
    setLoading(true);
    try {
      const id = await invoiceConversation({ contactId, key: accessKey, number });
      if (!id) {
        setNotice("Conversa indisponível. Confira a situação da nota e o WhatsApp do contato.");
        return;
      }
      setNotice(openInvoiceDraft(id, message));
    } catch {
      setNotice("Não foi possível preparar o rascunho. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <details className={styles.technical}>
      <summary>Compartilhar com o cliente</summary>
      <div className={styles.stack}>
        <p className="select-text whitespace-pre-line break-words rounded-lg border border-border bg-background p-3">
          {message}
        </p>
        <div className={styles.row}>
          {contactId && (
            <Button type="button" disabled={loading} onClick={prepare}>
              <MessageCircle size={15} aria-hidden />
              {loading ? "Preparando…" : "Preparar no WhatsApp"}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={copy}>
            <Copy size={15} aria-hidden /> Copiar mensagem
          </Button>
          {canShare && (
            <Button type="button" variant="outline" onClick={share}>
              <Share2 size={15} aria-hidden /> Compartilhar
            </Button>
          )}
          <CopyConsultation url={url} />
        </div>
        <small role="status">
          {notice ||
            (contactId
              ? "O WhatsApp abre um rascunho na Caixa de entrada. Confira a conversa antes de enviar."
              : "Confira o destinatário antes de compartilhar o link da nota.")}
        </small>
      </div>
    </details>
  );
}

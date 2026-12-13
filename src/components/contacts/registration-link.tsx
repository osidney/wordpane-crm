"use client";
import { WhatsApp } from "@/components/channel-icons";
import { useId, useState } from "react";
import { ChevronDown, Link2, Copy } from "lucide-react";
import s from "@/components/proposals/proposals.module.css";
import panel from "@/components/customer-panel.module.css";
export function RegistrationLink({
  id,
  phone,
  actionClassName,
  onDraft,
  expandable = false,
}: {
  id: string;
  actionClassName?: string;
  phone?: string | null;
  onDraft?: (text: string) => void;
  expandable?: boolean;
}) {
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);
  const [link, setLink] = useState<{
      url: string;
      conversationId: string | null;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [sent, setSent] = useState(false);
  const message =
    "Olá! Para completar seu cadastro, preencha os dados neste link individual, válido por sete dias: " +
    (link?.url || "");
  async function action(kind: "generate" | "send" | "copy") {
    setBusy(true);
    setNotice("");
    try {
      if (kind === "copy") {
        await navigator.clipboard.writeText(link!.url);
        setNotice("Link copiado.");
        return;
      }
      const res =
        kind === "generate"
          ? await fetch(
              "/api/contacts/" + encodeURIComponent(id) + "/registration",
              { method: "POST" },
            )
          : await fetch(
              "/api/conversations/" +
                encodeURIComponent(link!.conversationId!) +
                "/messages",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: message }),
              },
            );
      const result = await res.json();
      if (!res.ok)
        throw Error(result.error?.message || "Não foi possível concluir.");
      if (kind === "generate") setLink(result);
      else {
        setSent(true);
        setNotice("Link enviado na conversa.");
      }
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const share = (
    <div className={s.share}>
      {!link ? (
        <button
          type="button"
          disabled={busy}
          className={expandable ? s.secondary : actionClassName ?? s.secondary}
          onClick={() => void action("generate")}
        >
          {!expandable && <Link2 size={15} aria-hidden />}
          {busy ? "Gerando link…" : expandable ? "Gerar link" : "Solicitar dados ao cliente"}
        </button>
      ) : (
        <>
          <small>Link individual · válido por 7 dias</small>
          <input
            aria-label="Link de cadastro"
            value={link.url}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <div className={s.actions}>
            <button
              type="button"
              className={s.secondary}
              disabled={busy}
              onClick={() => void action("copy")}
            >
              <Copy size={14} /> Copiar link
            </button>
            {onDraft ? (
              <button
                type="button"
                className={s.secondary}
                onClick={() => onDraft(message)}
              >
                Inserir na resposta
              </button>
            ) : link.conversationId ? (
              <button
                type="button"
                className={s.secondary}
                disabled={sent || busy}
                onClick={() => void action("send")}
              >
                <WhatsApp size={14} /> Enviar no WhatsApp
              </button>
            ) : (
              phone && (
                <a
                  className={s.secondary}
                  href={
                    "https://wa.me/" +
                    phone.replace(/\D/g, "") +
                    "?text=" +
                    encodeURIComponent(message)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  <WhatsApp size={14} /> Abrir no WhatsApp
                </a>
              )
            )}
          </div>
        </>
      )}
      {notice && <small role="status">{notice}</small>}
    </div>
  );

  if (!expandable) return share;

  return (
    <>
      <button
        type="button"
        className={actionClassName}
        aria-label="Solicitar dados ao cliente"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => {
          setExpanded(!expanded);
          if (!expanded && !link && !busy && !notice) void action("generate");
        }}
      >
        <Link2 aria-hidden />
        Solicitar dados
        <ChevronDown aria-hidden />
      </button>
      <div id={contentId} hidden={!expanded} className={`${panel.registrationContent} col-span-full min-w-0`}>
        {share}
      </div>
    </>
  );
}

"use client";

import { EmailMarketingContext } from "./module-context";
import { useContext, useEffect, useState, type FormEvent } from "react";
import { MailCheck, MailMinus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { todayInBrazil } from "@/lib/campaign-consent";
import { reasons, type ContactDetail } from "@/lib/email-marketing/audience";

export async function requestAudience<T>(body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch("/api/email-marketing/audience", {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || "Não foi possível consultar o público.");
  return data;
}
export function errorText(e: unknown) {
  return e instanceof Error && !(e instanceof TypeError)
    ? e.message
    : "Não foi possível atualizar os dados. Tente novamente.";
}

const statusHelp = {
  missing: "Registre somente autorizações específicas para e-mail marketing.",
  invalid: "Adicione um e-mail válido na ficha do contato para liberar a inscrição.",
  out: "O descadastro bloqueia este endereço em todas as listas da empresa.",
  bounce: "Este endereço foi bloqueado após uma devolução.",
  complaint: "Este endereço foi bloqueado após uma reclamação.",
  blocked: "Uma etiqueta deste contato impede o envio de campanhas.",
  yes: "O contato autorizou campanhas neste endereço.",
  duplicate: "Este endereço já foi incluído uma vez na lista.",
};
export function ConsentPanel({
  detail,
  onChange,
  profileEmail,
}: {
  detail: ContactDetail;
  onChange: (next: ContactDetail) => void;
  profileEmail?: string;
}) {
  const [editing, setEditing] = useState<"grant" | "withdraw" | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { contact, canEdit, events, consented } = detail;
  const { contactId, email, status } = contact;
  const mismatch = profileEmail !== undefined && profileEmail.trim().toLowerCase() !== email;
  const mayWithdraw = consented || status === "missing" || status === "blocked";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!editing || busy || mismatch) return;
    const fields = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      const evidence =
        editing === "grant"
          ? { source: fields.get("source"), date: fields.get("date"), confirmed: fields.has("confirmed") }
          : undefined;
      const next = await requestAudience<ContactDetail>({ op: editing, contactId, email, evidence });
      onChange(next);
      setEditing(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="auPermission grid min-w-0 gap-3 rounded-xl border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="inline-flex items-center gap-2">
          <ShieldCheck className="text-primary" size={16} /> E-mail marketing
        </strong>
        <span className="text-xs text-text-2" aria-live="polite">
          {reasons[status]}
        </span>
      </div>
      {mismatch ? (
        <p className="text-xs text-text-2">
          Salve as alterações e abra novamente a ficha para gerenciar a autorização do novo endereço.
        </p>
      ) : (
        <>
          <p className="break-words text-xs text-text-2">
            {profileEmail && <>{email} · </>}
            {statusHelp[status]}
          </p>
          {canEdit && !editing && mayWithdraw && (
            <div className="flex flex-wrap gap-2">
              {status === "missing" && (
                <Button
                  className="act green small"
                  size="sm"
                  type="button"
                  onClick={() => setEditing("grant")}
                >
                  <MailCheck size={14} /> Registrar autorização
                </Button>
              )}
              <Button
                className="act small"
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditing("withdraw")}
              >
                <MailMinus size={14} /> {consented ? "Descadastrar" : "Bloquear endereço"}
              </Button>
            </div>
          )}
          {editing && (
            <form onSubmit={submit} className="grid min-w-0 gap-3">
              {editing === "grant" ? (
                <>
                  <label className="grid gap-1 text-xs">
                    Origem da autorização
                    <input
                      className="min-w-0 rounded-lg border bg-card px-3 py-2 text-sm"
                      placeholder="Ex. Formulário de inscrição na newsletter"
                      name="source"
                      required
                      minLength={3}
                      maxLength={120}
                    />
                  </label>
                  <label className="grid gap-1 text-xs">
                    Data da autorização
                    <input
                      className="min-w-0 rounded-lg border bg-card px-3 py-2 text-sm"
                      type="date"
                      name="date"
                      required
                      max={todayInBrazil()}
                      defaultValue={todayInBrazil()}
                    />
                  </label>
                  <label className="flex items-start gap-2 text-xs">
                    <input className="shrink-0" type="checkbox" name="confirmed" required />
                    Confirmo que o contato autorizou o recebimento de campanhas neste e-mail.
                  </label>
                </>
              ) : (
                <p className="text-xs">
                  Confirmar o bloqueio de <b>{email}</b> em todas as listas e nos próximos envios da empresa?
                </p>
              )}
              {error && (
                <p role="alert" className="text-xs text-red-600">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button className="act green small" type="submit" size="sm" disabled={busy}>
                  {busy ? "Salvando…" : editing === "grant" ? "Salvar autorização" : "Confirmar bloqueio"}
                </Button>
                <Button
                  className="act small"
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setEditing(null);
                    setError("");
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </>
      )}
      {events.length > 0 && (
        <div className="grid gap-2 border-t pt-3">
          <strong className="text-xs">Atividade de e-mail</strong>
          {events.map((x, k) => (
            <div
              key={k}
              className="flex flex-wrap items-baseline justify-between gap-x-2 break-words text-xs"
            >
              <span>{x.label}</span>
              <time className="text-text-2" dateTime={x.at}>
                {new Date(x.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
              </time>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function ContactMarketing({ contactId, email }: { contactId: string; email: string }) {
  const enabled = useContext(EmailMarketingContext);
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ac = new AbortController();
    requestAudience<ContactDetail>({ op: "contact", contactId }, ac.signal)
      .then((next) => {
        if (!ac.signal.aborted) setDetail(next);
      })
      .catch(() => {
        if (!ac.signal.aborted) setDetail(null);
      });
    return () => ac.abort();
  }, [contactId, enabled]);
  if (!enabled || !detail || detail.contact.contactId !== contactId) return null;
  return <ConsentPanel detail={detail} onChange={setDetail} profileEmail={email} />;
}

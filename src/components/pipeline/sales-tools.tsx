"use client";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { useCallback, useEffect, useState } from "react";
import { BillingLink } from "@/components/asaas/billing-link";
import { useProposalsEnabled } from "@/components/proposals/module-context";
import { Button } from "@/components/ui/button";
import { parseMoneyToCents } from "@/lib/money";
import { CalendarDays, ChevronDown, Clock } from "lucide-react";
import panel from "@/components/customer-panel.module.css";
type Share = {
  id: string;
  title: string;
  url: string;
  kind: "proposal" | "booking";
  accepted_name: string | null;
  accepted_at: string | null;
};
export async function salesAction(body: unknown) {
  const res = await fetch("/api/sales-tools", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error?.message || "Falha ao salvar.");
  return data;
}
export function SalesTools({
  lead,
  conversation,
  stage,
  amount,
  fixed, proposal,
  suggestFollow = false,
  embedded = false,
  bookingAvailable = true,
  whatsapp = false,
  onSent,
}: {
  fixed?: "booking" | "follow";
  proposal?: {id:string;title:string};
  suggestFollow?: boolean;
  embedded?: boolean;
  bookingAvailable?: boolean;
  whatsapp?: boolean;
  onSent?: () => void;
  lead: string;
  conversation: string | null;
  stage: string;
  amount?: number | null;
}) {
  const proposalsEnabled = useProposalsEnabled();
  const [mode, setMode] = useState<string>(
      fixed ??
        (proposalsEnabled
          ? conversation
            ? "follow"
            : "booking"
          : suggestFollow && conversation
            ? "follow"
            : "proposal"),
    ),
    [title, setTitle] = useState(""),
    [details, setDetails] = useState(""),
    [price, setPrice] = useState(
      amount ? String(amount / 100).replace(".", ",") : "",
    );
  const [days, setDays] = useState(2),
    [message, setMessage] = useState(
      proposal ? ("Olá! Conseguiu avaliar a proposta “" + proposal.title + "”?").slice(0,1000) : "Olá! Conseguiu avaliar a proposta? Posso esclarecer alguma dúvida?",
    );
  const [rows, setRows] = useState<Share[]>([]),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const r = await fetch("/api/sales-tools?lead=" + encodeURIComponent(lead), {
      cache: "no-store", signal,
    });
    if (!r.ok) throw Error("Não foi possível carregar os links.");
    const { shares } = await r.json();
    if (!signal?.aborted) setRows(shares);
  }, [lead]);
  useEffect(() => {
    if (!embedded) return;
    const controller = new AbortController();
    void refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted) setNotice("Não foi possível carregar os links.");
    });
    return () => controller.abort();
  }, [embedded, refresh]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  }
  const effectiveMode =
    !fixed && proposalsEnabled && mode === "proposal"
      ? conversation
        ? "follow"
        : "booking"
      : mode;
  if (!fixed && proposalsEnabled && !conversation) return null;
  const field =
    "block w-full rounded-md border bg-background px-2 py-1.5 text-sm";
  const fields = (
    <div className={embedded ? "space-y-3" : "mt-3 space-y-3"}>
      {fixed === "booking" && (
        <p className="text-xs leading-relaxed text-text-3">
          Envie um link para o cliente escolher um horário disponível na agenda.
        </p>
      )}
      {effectiveMode === "booking" && !bookingAvailable && (
        <p className="text-xs text-text-2">Conecte o Google Agenda para gerar um link.</p>
      )}
      {!fixed && (
        <label className="block">
          Ação
          <select
            className={field}
            value={effectiveMode}
            onChange={(e) => {
              setMode(e.target.value);
              setTitle("");
              setNotice("");
            }}
          >
            {!proposalsEnabled && (
              <option value="proposal">Criar proposta comercial</option>
            )}
            {conversation && (
              <>
                <option value="follow">Agendar retorno da proposta</option>
                <option value="booking">Cliente escolhe o horário</option>
              </>
            )}
          </select>
        </label>
      )}
      {effectiveMode === "follow" ? (
        <>
          <label>
            Retomar em dias úteis
            <input
              className={field}
              type="number"
              min={1}
              max={30}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
          </label>
          <WhatsAppTextarea label="Mensagem de retorno" format={whatsapp} className={field} rows={3}
            value={message} maxLength={1000} onValueChange={setMessage} />
          <p className="text-xs text-text-3">
            Uma resposta do cliente ou mudança de etapa cancela o envio
            pendente.
          </p>
        </>
      ) : (
        <>
          <label>
            Título
            <input
              className={field}
              value={title}
              maxLength={150}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          {effectiveMode === "proposal" && (
            <>
              <label>
                Descrição e condições
                <textarea
                  className={field}
                  maxLength={4000}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </label>
              <label>
                Valor total (R$)
                <input
                  className={field}
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
            </>
          )}
        </>
      )}
      <Button
        type="button"
        size="sm"
        disabled={busy || (effectiveMode === "booking" && (!bookingAvailable || (embedded && !title.trim())))}
        onClick={() =>
          void run(async () => {
            const data = await salesAction({
              action: effectiveMode,
              proposalId: proposal?.id,
              lead,
              conversation,
              stage,
              title,
              details,
              cents: parseMoneyToCents(price),
              days,
              text: message,
            });
            setNotice(
              effectiveMode === "follow"
                ? "Retorno agendado para " +
                    new Date(data.due).toLocaleString("pt-BR")
                : "Link criado. Disponível por 30 dias.",
            );
            await refresh();
          })
        }
      >
        {effectiveMode === "follow" ? "Agendar retorno" : "Gerar link"}
      </Button>
      {rows.filter(r => !fixed || r.kind === fixed).map((r) => (
        <div key={r.id} className="space-y-1 border-t pt-2">
          <strong>{r.title}</strong>
          <p className="text-xs text-text-3">
            {r.kind === "booking"
              ? "Escolha de horário"
              : r.accepted_at
                ? "Aceita por " + r.accepted_name
                : "Aguardando aceite"}
          </p>
          <div className="flex flex-wrap gap-3 text-brand-text">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(r.url);
                  setNotice("Link copiado.");
                })
              }
            >
              Copiar link
            </button>
            {conversation && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const sent = await fetch(
                      "/api/conversations/" +
                        encodeURIComponent(conversation) +
                        "/messages",
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          text:
                            r.title +
                            "\n" +
                            (r.kind === "booking"
                              ? "Escolher horário: "
                              : "Ver proposta: ") +
                            r.url,
                        }),
                      },
                    );
                    if (!sent.ok)
                      throw Error(
                        (await sent.json()).error?.message ||
                          "Envio sem confirmação.",
                      );
                    onSent?.();
                    setNotice("Link enviado na conversa.");
                  })
                }
              >
                Enviar na conversa
              </button>
            )}
            {r.kind === "proposal" && r.accepted_at && (
              <BillingLink leadId={lead} proposal={r.id} compact />
            )}
          </div>
        </div>
      ))}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
  if (embedded) return fields;
  return (
    <details
      open={(suggestFollow && !!conversation) || undefined}
      className={fixed === "follow" ? "mt-2 border-t pt-2 text-sm" : "text-sm"}
      onToggle={(e) => {
        if (e.currentTarget.open && fixed !== "follow") {
          void refresh().catch(() => setNotice("Não foi possível carregar os links."));
        }
      }}
    >
      <summary className={`cursor-pointer font-medium ${fixed === "booking" ? panel.offerAction + " " + panel.disclosure : ""}`}>
        {fixed === "booking"
          ? <><CalendarDays size={16} aria-hidden /> Link de agendamento <ChevronDown size={15} aria-hidden /></>
          : fixed === "follow"
            ? "Agendar retorno da proposta"
            : proposalsEnabled
              ? "Retornos e agendamento"
              : "Propostas, retornos e agendamento"}
      </summary>
      {fields}
    </details>
  );
}
export function Snooze({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [date, setDate] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <details className="text-sm">
      <summary className={`${panel.offerAction} ${panel.disclosure} cursor-pointer`}>
        <Clock size={16} aria-hidden /> Adiar<span className="sr-only"> conversa</span> <ChevronDown size={15} aria-hidden />
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-text-3">
        A conversa fica na lista Adiadas até o horário escolhido.
      </p>
      <label className="mt-2 block">
        Quando retomar
        <input
          type="datetime-local"
          className="my-2 block w-full rounded-md border bg-background p-2"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <Button
        size="sm"
        disabled={busy || !date}
        onClick={async () => {
          setBusy(true);
          try {
            await salesAction({
              action: "snooze",
              conversation: id,
              due: new Date(date).toISOString(),
            });
            onSaved();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Falha ao adiar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Confirmar adiamento
      </Button>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}

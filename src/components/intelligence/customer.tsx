"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ContactMemory } from "@/components/agent/contact-memory";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { BusinessSection } from "@/components/ui/business-workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Evidence } from "@/lib/customer-intelligence";
import type {
  CustomerList,
  CustomerReport,
} from "@/server/intelligence/customer";

function date(value: string) {
  return value.length === 10
    ? value.split("-").reverse().join("/")
    : new Date(value).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      });
}
function useCustomer<T>(query: string, delay = 0) {
  const [result, set] = useState<{ query: string; data?: T; error?: string }>();
  const [retry, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/intelligence/customer?" + query, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = await res.json();
        if (!controller.signal.aborted)
          set(
            res.ok
              ? { query, data }
              : {
                  query,
                  error: data.error?.message || "Consulta indisponível.",
                },
          );
      } catch {
        if (!controller.signal.aborted)
          set({ query, error: "Não foi possível consultar o histórico." });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, delay, retry]);
  const current = result?.query === query ? result : null;
  return {
    data: current?.data,
    notice: current?.error ? (
      <div role="alert" className="flex flex-wrap items-center gap-2">
        {current.error}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            set(undefined);
            reload((r) => r + 1);
          }}
        >
          Tentar novamente
        </Button>
      </div>
    ) : (
      <p role="status" className="text-sm text-text-2">
        Consultando…
      </p>
    ),
  };
}
function Source({ item }: { item: Evidence }) {
  return (
    <blockquote className="min-w-0 border-l-2 border-border-strong pl-3 text-sm">
      <p className="whitespace-pre-wrap">{item.text}</p>
      <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-text-2">
        <span>
          {item.source} · {date(item.at)}
        </span>
        {item.thread && (
          <Link
            className="font-semibold text-brand-text hover:underline"
            href={"/inbox?conversation=" + encodeURIComponent(item.thread)}
          >
            Abrir conversa
          </Link>
        )}
      </div>
    </blockquote>
  );
}
const block = "grid min-w-0 gap-3 rounded-xl border bg-card p-3 sm:p-4";
const muted = "text-xs leading-5 text-text-2";
function Report({ r, compact }: { r: CustomerReport; compact: boolean }) {
  const { analysis: a } = r;
  const [memory, save] = useState(r.memory?.text);
  const evidence = a.facts
    .map((f) => f.label + " · " + date(f.evidence.at) + " — " + f.evidence.text)
    .join("\n");
  return (
    <div className="grid min-w-0 gap-3 text-sm [overflow-wrap:anywhere]">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{r.name}</h3>
          <Link
            className="font-semibold text-brand-text"
            href={"/contacts?contato=" + encodeURIComponent(r.id)}
          >
            Abrir ficha
          </Link>
        </div>
      )}
      <div className={block}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold">Retenção</h4>
          <span
            className={
              "rounded-lg bg-subtle px-2 py-1 font-semibold " +
              (a.level === "Alto" ? "text-danger-text" : "text-brand-text")
            }
          >
            {a.level}
          </span>
        </div>
        {a.thin && (
          <p className={muted}>
            Pouco histórico para estimar retenção. Revise os sinais
            individualmente.
          </p>
        )}
        {a.reasons.map((reason) => (
          <div
            key={reason.label + reason.evidence.thread}
            className="grid min-w-0 gap-2 border-t pt-3"
          >
            <strong>{reason.label}</strong>
            <Source item={reason.evidence} />
            <p>{reason.action}</p>
          </div>
        ))}
        {a.blocked ? (
          <div className="grid gap-2">
            <p className="font-semibold">
              Há indicação de recusa. Evite abordagens comerciais.
            </p>
            {a.refusal ? (
              <Source item={a.refusal} />
            ) : (
              <p className={muted}>Recusa registrada em Campanhas.</p>
            )}
          </div>
        ) : a.opportunity ? (
          <div className="grid gap-2">
            <strong>Possível expansão</strong>
            <Source item={a.opportunity} />
            <p>
              Confira o plano vigente, a necessidade de capacidade extra e a
              autorização antes de propor uma mudança.
            </p>
          </div>
        ) : null}
        {r.next && (
          <>
            <h4 className="font-semibold">Próximo compromisso</h4>
            <Source item={r.next} />
          </>
        )}
        <details className={muted}>
          <summary className="cursor-pointer">Como interpretar</summary>
          Risco alto quando há pedido de cancelamento, nota baixa sem revisão,
          duas cobranças vencidas ou dois sinais distintos. Um sinal isolado não
          urgente pede atenção. Sem avaliação, contrato ativo ou pagamento
          recebido, menos de três mensagens recebidas limitam a análise. Os
          sinais usam regras locais e exigem confirmação. Nenhum envio é
          automático.
        </details>
        {(a.reasons.length > 0 || a.opportunity) && (
          <div>
            <CreateLinkedTask
              kind="contact"
              id={r.id}
              title={
                (a.opportunity
                  ? "Avaliar expansão de "
                  : "Revisar atendimento de ") + r.name.slice(0, 110)
              }
            />
          </div>
        )}
      </div>
      <section className={block}>
        <h4 className="font-semibold">Memória comercial</h4>
        {memory ? (
          <p className="whitespace-pre-wrap rounded-lg bg-subtle p-3">
            <strong className="block text-xs text-brand-text">
              Aprovada pela equipe
            </strong>
            {memory}
          </p>
        ) : (
          <p className={muted}>Sem anotação aprovada.</p>
        )}
        {r.thread && r.memory ? (
          <ContactMemory
            contact={r.id}
            thread={r.thread}
            evidence={evidence}
            onSaved={save}
          />
        ) : (
          <p className={muted}>
            A revisão fica disponível com uma conversa individual vinculada.
          </p>
        )}
        {a.facts.length > 0 && (
          <p className={muted}>
            Confira os sinais antes de incluí-los na anotação. Apenas a memória
            aprovada é compartilhada com agentes autorizados.
          </p>
        )}
        {a.facts.map((f) => (
          <div key={f.label} className="grid min-w-0 gap-1">
            <p>
              <strong>{f.label}</strong> · Confiança{" "}
              {f.confidence.toLowerCase()}
            </p>
            <Source item={f.evidence} />
          </div>
        ))}
      </section>
      <details className="min-w-0 rounded-xl border bg-card p-3">
        <summary className="cursor-pointer py-1 font-semibold">
          Atendimento e treinamento ({a.audits.length})
        </summary>
        <p className={muted}>
          Possíveis compromissos em envios ou ligações · {a.promises}. A
          detecção não confirma se houve descumprimento. Até oito exemplos de
          promessa. Os trechos passam por ocultação automática de dados. Confira
          antes de compartilhar.
        </p>
        {a.audits.map((audit, i) => (
          <div key={i} className="mt-3 grid min-w-0 gap-2 border-t pt-3">
            <strong>{audit.label}</strong>
            <Source item={audit.evidence} />
            <p>
              <strong>Exercício</strong> · {audit.exercise}
            </p>
            <div>
              <CreateLinkedTask
                kind="contact"
                id={r.id}
                title={
                  "Treinar atendimento · " +
                  audit.label +
                  " · " +
                  date(audit.evidence.at)
                }
                label="Planejar revisão"
              />
            </div>
          </div>
        ))}
      </details>
      <details className="min-w-0 rounded-xl border bg-card p-3">
        <summary className="cursor-pointer py-1 font-semibold">
          Registros comerciais e avaliações ({r.records.length})
        </summary>
        <p className={muted}>
          Registros recentes dos módulos ativos. Cobranças por data de
          vencimento. Não inclui cobranças de teste.
        </p>
        <div className="mt-3 grid min-w-0 gap-4">
          {r.records.map((item, i) => (
            <Source item={item} key={i} />
          ))}
        </div>
        {r.proposals && (
          <Link
            className="text-brand-text"
            href={"/propostas?contactId=" + encodeURIComponent(r.id)}
          >
            Ver propostas
          </Link>
        )}
      </details>
      <details className="min-w-0 rounded-xl border bg-card p-3">
        <summary className="cursor-pointer py-1 font-semibold">
          Conversas e transcrições ({r.turns.length})
        </summary>
        <p className={muted}>
          Até 30 trechos recentes. A análise considera até 120 mensagens e as
          últimas 35 falas de cada uma das cinco ligações mais recentes.
        </p>
        <div className="mt-3 grid min-w-0 gap-4">
          {r.turns.map((item, i) => (
            <Source item={item} key={i} />
          ))}
        </div>
      </details>
    </div>
  );
}
export function ProfileIntelligence({ id }: { id: string }) {
  const [opened, show] = useState(false);
  return (
    <details
      className="min-w-0 rounded-xl border p-3"
      onToggle={(e) => {
        if (e.currentTarget.open) show(true);
      }}
    >
      <summary className="cursor-pointer py-2 text-sm font-semibold">
        Memória comercial e retenção
      </summary>
      {opened && <CustomerDetail id={id} compact />}
    </details>
  );
}
export function CustomerDetail({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const { data, notice } = useCustomer<CustomerReport>(
    "contact=" + encodeURIComponent(id),
  );
  return data ? <Report key={data.id} r={data} compact={compact} /> : notice;
}
function Directory({ open }: { open: (id: string) => void }) {
  const [term, set] = useState("");
  const [offset, page] = useState(0);
  useEffect(() => {
    set(
      (new URLSearchParams(window.location.search).get("q") || "").slice(
        0,
        160,
      ),
    );
  }, []);
  const { data, notice } = useCustomer<CustomerList>(
    new URLSearchParams({ q: term, offset: String(offset) }).toString(),
    220,
  );
  return (
    <div className="grid min-w-0 gap-3">
      <label className="grid gap-2 text-sm font-semibold">
        Buscar cliente
        <Input
          className="h-11 min-w-0 text-base"
          type="search"
          maxLength={160}
          value={term}
          onChange={(e) => {
            set(e.target.value);
            page(0);
          }}
          placeholder="Nome ou telefone"
        />
      </label>
      {data ? (
        <>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {data.rows.map((row) => (
              <button
                type="button"
                className="grid min-w-0 gap-1 rounded-xl border bg-card p-3 text-left hover:bg-subtle"
                key={row.id}
                onClick={() => open(row.id)}
              >
                <strong className="text-sm [overflow-wrap:anywhere]">
                  {row.name}
                </strong>
                <span className={muted}>
                  {row.channel} ·{" "}
                  {row.last ? date(String(row.last)) : "Sem conversa recente"}
                </span>
              </button>
            ))}
            {!data.rows.length && (
              <p className="text-sm">Nenhum contato encontrado.</p>
            )}
          </div>
          {(offset > 0 || data.more) && (
            <div className="flex flex-wrap gap-2">
              <PageControls page={offset / 20 + 1}
                previous={<Button
                type="button"
                variant="outline"
                disabled={!offset}
                onClick={() => page(offset - 20)}
              ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button
                type="button"
                variant="outline"
                disabled={!data.more}
                onClick={() => page(offset + 20)}
              ><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>
          )}
        </>
      ) : (
        notice
      )}
    </div>
  );
}
export function CustomerIntelligence() {
  const [id, select] = useState("");
  const heading = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (id) heading.current?.focus();
    else previous.current?.focus();
  }, [id]);
  return (
    <BusinessSection
      title={
        <span tabIndex={-1} ref={heading}>
          Clientes
        </span>
      }
      actions={
        id ? (
          <Button type="button" variant="outline" onClick={() => select("")}>
            Voltar à busca
          </Button>
        ) : undefined
      }
    >
      <div hidden={!!id}>
        <Directory
          open={(key) => {
            previous.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            select(key);
          }}
        />
      </div>
      {id && <CustomerDetail key={id} id={id} />}
    </BusinessSection>
  );
}

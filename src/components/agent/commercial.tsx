"use client";
import { useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  TrendingUp,
  Search,
  Repeat2,
  UsersRound,
  Check,
  Copy,
  MessageSquareText,
  ChartColumn,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Plan, Pages } from "./opportunities";
import type { Opportunity } from "@/lib/agent-opportunities";
import {
  heatNames,
  objection,
  objections,
  suggestions,
  type SalesDetail,
  type Review,
} from "@/lib/agent-sales";
import { box, field, grid, muted, row, stamp, Field, Select } from "./team-ui";
import { SalesOffers } from "./sales-offers";
import { Recovery } from "./recovery";
import { Reactivation } from "./reactivation";

const date = (day: string) => day.split("-").reverse().join("/");
const tones = {
  Quente: "bg-orange-100 text-orange-900",
  Morno: "bg-amber-100 text-amber-900",
  Frio: "bg-sky-100 text-sky-900",
  Indeterminado: "bg-subtle text-text-2",
};
const tabs = [
  ["Oportunidades", TrendingUp],
  ["Recuperação", Repeat2],
  ["Reativação", UsersRound],
] as const;
const link = (c: string) => "/inbox?conversation=" + encodeURIComponent(c);
export function Commercial() {
  const [tab, go] = useState(0),
    [selected, open] = useState<Opportunity>(),
    [items, list] = useState<Opportunity[]>(),
    [page, setPage] = useState(1),
    [more, hasMore] = useState(false),
    [query, search] = useState(""),
    [seq, refresh] = useState(0),
    [error, warn] = useState("");
  useEffect(() => {
    const c = new AbortController();
    list(undefined);
    warn("");
    const timer = setTimeout(
      () =>
        fetch(
          "/api/agent/opportunities?q=" +
            encodeURIComponent(query) +
            "&page=" +
            page,
          {
            signal: c.signal,
            cache: "no-store",
          },
        )
          .then(async (r) => {
            if (!r.ok) throw Error();
            const d = await r.json();
            if (!c.signal.aborted) {
              list(d.items);
              hasMore(d.more);
            }
          })
          .catch(() => {
            if (!c.signal.aborted) warn("Não foi possível consultar o funil.");
          }),
      200,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query, seq, page]);
  return (
    <div className="grid min-w-0 gap-4">
      <div
        className="flex flex-wrap gap-1 rounded-xl bg-subtle p-1"
        role="group"
        aria-label="Inteligência comercial"
      >
        {tabs.map(([label, Icon], i) => (
          <Button
            size="sm"
            key={label}
            variant={tab === i ? "default" : "ghost"}
            aria-pressed={tab === i}
            onClick={() => go(i)}
          >
            <Icon size={15} />
            {label}
          </Button>
        ))}
      </div>
      {tab === 1 ? (
        <Recovery />
      ) : tab === 2 ? (
        <Reactivation />
      ) : selected ? (
        <div className="grid min-w-0 gap-4">
          <div className={row}>
            <Button size="sm" variant="outline" onClick={() => open(undefined)}>
              <ArrowLeft size={15} /> Oportunidades
            </Button>
            <a className={stamp} href={link(selected.conversation)}>
              Abrir conversa <ArrowUpRight size={15} />
            </a>
          </div>
          <div className={row}>
            <h2 className="min-w-0 break-words text-xl font-bold">
              {selected.name || "Contato"}
            </h2>
            <span className={stamp}>{selected.stage}</span>
          </div>
          <div className={box}>
            <Plan item={selected} />
          </div>
          <Insight conversation={selected.conversation} />
          <SalesOffers conversation={selected.conversation} />
        </div>
      ) : (
        <section className={box}>
          <div className={row}>
            <div className="flex min-w-0 items-center gap-2">
              <span className={stamp}>
                <TrendingUp size={18} />
              </span>
              <h2 className="font-bold">Inteligência comercial</h2>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => refresh(seq + 1)}
            >
              Atualizar
            </Button>
          </div>
          <div className={row}>
            <p className={muted + " max-w-lg"}>
              Negociações em ordem de urgência. Abra uma ficha para avaliar o
              interesse, revisar objeções e preparar uma proposta.
            </p>
            <label className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-3 text-text-2" size={16} />
              <input
                className={field + " !mt-0 !pl-9"}
                aria-label="Buscar negociação"
                placeholder="Buscar por nome ou telefone"
                value={query}
                onChange={(e) => {
                  setPage(1);
                  search(e.target.value);
                }}
                maxLength={100}
              />
            </label>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : !items ? (
            <p role="status">Consultando negociações…</p>
          ) : items.length === 0 ? (
            <p className={muted}>
              Nenhuma negociação encontrada. Busque um contato com negociação
              aberta.
            </p>
          ) : (
            <div className="divide-y">
              {items.map((o) => (
                <article key={o.conversation} className={row + " py-4"}>
                  <div className="min-w-0 flex-1 basis-72">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="break-words">
                        {o.name || "Contato"}
                      </strong>
                      <span className={stamp}>{o.stage}</span>
                    </div>
                    <p className={muted + " mt-1"}>{o.suggestion}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {o.reasons.map((t) => (
                        <span
                          className="rounded-lg bg-subtle px-2 py-1 text-xs"
                          key={t}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={muted}>{o.score} pts</span>
                    <Button size="sm" variant="outline" onClick={() => open(o)}>
                      Abrir ficha <ArrowUpRight size={14} />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {items && <Pages page={page} more={more} go={setPage} />}
        </section>
      )}
    </div>
  );
}
function Insight({ conversation }: { conversation: string }) {
  const [data, set] = useState<SalesDetail>(),
    [seq, reload] = useState(0),
    [status, notice] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/agent/sales?conversation=" + encodeURIComponent(conversation), {
      signal: c.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (!c.signal.aborted) set(d);
      })
      .catch(() => {
        if (!c.signal.aborted)
          notice(
            "Não foi possível consultar a ficha. Verifique se a negociação continua aberta.",
          );
      });
    return () => c.abort();
  }, [conversation, seq]);
  async function submit(body: object) {
    wait(true);
    notice("");
    try {
      const r = await fetch("/api/agent/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation, ...body }),
      });
      if (!r.ok) throw Error();
      set(undefined);
      reload((n) => n + 1);
      notice("Revisão registrada na negociação.");
    } catch {
      notice(
        "Não foi possível salvar. Reabra a ficha para conferir a versão atual.",
      );
    } finally {
      wait(false);
    }
  }
  const p = data?.prediction;
  return (
    <>
      {status && (
        <p role="status" className={muted}>
          {status}
        </p>
      )}
      {!data || !p ? (
        <p className={muted}>{!status && "Consultando sinais…"}</p>
      ) : (
        <>
          <div className={grid}>
            <Heat data={data} busy={busy} submit={submit} />
            <section className={box}>
              <h3 className="flex items-center gap-2 font-bold">
                <ChartColumn size={17} /> Histórico da etapa
              </h3>
              {p.chance === null ? (
                <p className="font-semibold">Amostra insuficiente</p>
              ) : (
                <div>
                  <strong className="text-2xl font-bold">{p.chance}%</strong> de
                  fechamento histórico
                  <p className={muted}>
                    Erro absoluto na validação ·{" "}
                    {p.error?.toLocaleString("pt-BR")} pontos percentuais
                  </p>
                </div>
              )}
              <div className="rounded-xl bg-subtle p-3 text-xs leading-6">
                <p>
                  Base · {p.train} negócios desde {date(p.start)}
                </p>
                <p>
                  Validação · {p.test} negócios de {date(p.split)} a{" "}
                  {date(p.end)}
                </p>
              </div>
              <p className={muted}>
                Taxa da etapa entre negócios encerrados. São necessários 30
                casos na base, com ganhos e perdas, e 10 na validação. A
                pontuação de urgência não entra no cálculo.
              </p>
            </section>
          </div>
          <Objections data={data} busy={busy} submit={submit} />
        </>
      )}
    </>
  );
}
type EditorProps = {
  data: SalesDetail;
  busy: boolean;
  submit: (body: object) => Promise<void>;
};
function Heat({ data, busy, submit }: EditorProps) {
  const manual = data.reviews.find((r) => r.decision === "manual"),
    suggested = data.heat;
  const [value, pick] = useState(manual?.value ?? suggested.value),
    [text, write] = useState(manual?.text ?? "");
  const evidence = data.messages.find((m) => m.id === suggested.message);
  const shown = (manual?.value ?? suggested.value) as keyof typeof tones;
  return (
    <section className={box}>
      <div className={row}>
        <h3 className="font-bold">Intenção de compra</h3>
        <span
          className={
            "rounded-lg px-2 py-1 text-xs font-semibold " + tones[shown]
          }
        >
          {shown}
        </span>
      </div>
      {manual && (
        <p className={muted}>
          Revisado por {manual.reviewer ?? "Equipe"} · {manual.text}
        </p>
      )}
      <div className="rounded-xl bg-subtle p-3 text-sm">
        <strong>Sinal automático · {suggested.value}</strong>
        <p className={muted}>{suggested.reason}</p>
        {evidence && <p className="mt-2 break-words">“{evidence.text}”</p>}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-brand-text">
          Revisar temperatura
        </summary>
        <div className="mt-3 space-y-3">
          <Select
            label="Interesse"
            options={heatNames.map((id) => ({ id, name: id }))}
            value={value}
            set={pick}
          />
          <Field label="Motivo">
            <input
              className={field}
              value={text}
              onChange={(e) => write(e.target.value)}
              maxLength={400}
            />
          </Field>
          <Button
            size="sm"
            disabled={busy || text.trim().length < 3}
            onClick={() =>
              submit({
                op: "heat",
                revision: manual?.revision ?? 0,
                value,
                text,
              })
            }
          >
            Salvar revisão
          </Button>
        </div>
      </details>
    </section>
  );
}
function Objections({ data, busy, submit }: EditorProps) {
  const reviews = data.reviews.filter((r) => r.message);
  const [id, pick] = useState(
    reviews[0]?.message ??
      data.messages.find((m) => objection(m.text) !== "Outra")?.id ??
      data.messages[0]?.id ??
      "",
  );
  const review = reviews.find((r) => r.message === id);
  const messages = [
    ...data.messages,
    ...reviews
      .filter((r) => !data.messages.some((m) => m.id === r.message))
      .map((r) => ({
        id: r.message!,
        text: "Mensagem anterior · " + r.value,
        date: "",
      })),
  ];
  const msg = messages.find((m) => m.id === id);
  return (
    <section className={box}>
      <h3 className="flex items-center gap-2 font-bold">
        <MessageSquareText size={17} /> Objeções e recomendações
      </h3>
      {!msg ? (
        <p className={muted}>Ainda não há mensagens recebidas com texto.</p>
      ) : (
        <>
          <Select
            label="Mensagem do cliente"
            options={messages.map((m) => ({
              id: m.id,
              name:
                (m.date
                  ? new Date(m.date).toLocaleString("pt-BR") + " · "
                  : "") + m.text.slice(0, 85),
            }))}
            value={id}
            set={pick}
          />
          <p className="break-words rounded-xl bg-subtle p-3 text-sm">
            {msg.text}
          </p>
          <ReviewObjection
            key={id}
            review={review}
            message={msg}
            submit={submit}
            busy={busy}
          />
        </>
      )}
    </section>
  );
}
function ReviewObjection({
  message,
  review,
  busy,
  submit,
}: { message: SalesDetail["messages"][number]; review?: Review } & Pick<
  EditorProps,
  "busy" | "submit"
>) {
  const [value, pick] = useState(review?.value ?? objection(message.text)),
    [text, write] = useState(
      review?.text ?? suggestions[objection(message.text)],
    ),
    [feedback, notify] = useState("");
  const accepted =
    review?.decision === "accepted" &&
    review.text === text &&
    value === review.value;
  function save(decision: string) {
    return submit({
      op: "objection",
      value,
      text,
      decision,
      message: message.id,
      revision: review?.revision ?? 0,
    });
  }
  return (
    <div className="space-y-3">
      <div className={row}>
        <Select
          label="Tipo de objeção"
          options={objections.map((id) => ({ id, name: id }))}
          value={value}
          set={(v) => {
            if (text === suggestions[value as keyof typeof suggestions])
              write(suggestions[v as keyof typeof suggestions]);
            pick(v);
          }}
        />
        {review && (
          <span className={stamp}>
            {review.decision === "accepted"
              ? "Aprovada"
              : review.decision === "rejected"
                ? "Rejeitada"
                : "Em revisão"}{" "}
            · {review.reviewer ?? "Equipe"}
          </span>
        )}
      </div>
      <Field label="Resposta sugerida">
        <textarea
          className={field}
          value={text}
          rows={3}
          onChange={(e) => write(e.target.value)}
          maxLength={800}
        />
      </Field>
      <p className={muted}>
        {feedback ||
          "A aprovação libera a cópia do texto. O envio é manual na conversa."}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !text.trim()}
          onClick={() => save("rejected")}
        >
          Rejeitar
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !text.trim()}
          onClick={() => save("draft")}
        >
          Salvar rascunho
        </Button>
        {accepted ? (
          <Button
            size="sm"
            onClick={() =>
              navigator.clipboard
                .writeText(text)
                .then(() => notify("Texto copiado."))
                .catch(() => notify("Selecione e copie o texto acima."))
            }
          >
            <Copy size={14} /> Copiar resposta
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={busy || !text.trim()}
            onClick={() => save("accepted")}
          >
            <Check size={14} /> Aprovar resposta
          </Button>
        )}
      </div>
    </div>
  );
}

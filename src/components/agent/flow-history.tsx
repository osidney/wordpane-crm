"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState, useEffect } from "react";
import { Clock3, RefreshCw, Route, ArrowUpRight } from "lucide-react";
import type { BlockTrace } from "@/lib/agent-graph";
import { Button } from "@/components/ui/button";
import { box, muted, row, stamp } from "./team-ui";

type Turn = {
  id: string;
  conversation_id: string;
  state: string;
  phase?: string;
  reviewed_at?: string;
  recoverable?: boolean;
};
type Replay = { trace?: BlockTrace[]; steps: string[]; changed: boolean };
const timing = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export function PathSteps({
  steps,
  trace,
  turn,
  onReview,
}: {
  steps?: string[];
  trace?: BlockTrace[];
  turn?: Turn;
  onReview?: () => void;
}) {
  const [preview, show] = useState<Replay>();
  const [index, select] = useState(0);
  const [error, notice] = useState("");
  const [busy, wait] = useState(false);
  if (!steps?.length) return null;
  async function submit(op: "preview" | "review") {
    wait(true);
    notice("");
    show(undefined);
    try {
      const response = await fetch("/api/agent/flow-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: turn?.id,
          op,
          ...(op === "preview" ? { index } : {}),
        }),
      });
      const body = await response.json();
      if (!response.ok)
        notice(body.error?.message || "Confira o fluxo e tente novamente.");
      else if (op === "preview") show(body);
      else onReview?.();
    } catch {
      notice("Falha na consulta. Atualize a página para conferir o estado.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="my-2 min-w-0 rounded-xl bg-subtle p-3 text-sm">
      <strong className="inline-flex items-center gap-2">
        <Route size={16} />
        Caminho percorrido
      </strong>
      <ol className="mt-2 grid gap-2">
        {steps.map((s, i) => {
          const block = trace?.[i];
          const failed = i === steps.length - 1 && turn?.state === "failed";
          const failure =
            block?.failure ||
            (failed
              ? turn.phase === "sending"
                ? "Falha no envio. Confira a conversa."
                : turn.phase === "applying"
                  ? "Falha ao aplicar ações."
                  : "Falha no processamento."
              : "");
          return (
            <li key={i} className="flex items-start gap-2">
              <span className={stamp}>{i + 1}</span>
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {s}
                {failure && (
                  <p className="text-xs font-medium text-destructive">
                    {failure}
                  </p>
                )}
              </div>
              {block && (
                <span className={muted + " shrink-0 tabular-nums"}>
                  {block.ms < 0.01 ? "< 0,01" : timing.format(block.ms)} ms
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {trace?.length ? (
        <p className={muted + " mt-2"}>
          Tempo de decisão por bloco, sem incluir aprovação ou envio.
        </p>
      ) : null}
      {turn && (
        <div className="mt-3 grid min-w-0 gap-2 border-t pt-3">
          <label className="grid min-w-0 gap-1 text-xs font-medium">
            Simular a partir do bloco
            <select
              className="min-w-0 w-full rounded-lg border bg-card px-2 py-2 text-sm"
              value={index}
              disabled={busy}
              onChange={(e) => {
                select(Number(e.target.value));
                show(undefined);
                notice("");
              }}
            >
              {steps.map((step, i) => (
                <option key={i} value={i}>
                  {i + 1} · {step}
                </option>
              ))}
            </select>
          </label>
          <p className={muted}>
            Usa a mensagem e versão originais com os dados atuais do contato e
            horário atual. Sem chamar IA, executar ações ou enviar mensagens.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => submit("preview")}
          >
            <RefreshCw size={14} /> Reavaliar caminho
          </Button>
          {preview && (
            <div aria-live="polite" className="rounded-xl bg-card p-2">
              <strong className="text-xs">
                {preview.changed
                  ? "Caminho diferente do original"
                  : "Mesmo caminho da execução"}
              </strong>
              <PathSteps steps={preview.steps} trace={preview.trace} />
            </div>
          )}
          {turn.recoverable && (
            <>
              <p className={muted}>
                A sequência falhou antes da primeira ação. Você pode devolvê-la
                uma vez para aprovação manual na conversa.
              </p>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => submit("review")}
              >
                Devolver à revisão
              </Button>
            </>
          )}
          {turn.state === "failed" && !turn.recoverable && (
            <p className={muted}>
              Reexecução bloqueada por segurança. Confira a conversa antes de
              intervir.
            </p>
          )}
          {turn.reviewed_at && (
            <p className={muted}>
              Devolvida à revisão em {stampDate(turn.reviewed_at)}
            </p>
          )}
          {(turn.reviewed_at || turn.state === "failed") && (
            <a
              href={
                "/inbox?conversation=" +
                encodeURIComponent(turn.conversation_id)
              }
              className="text-xs font-semibold text-brand-text"
            >
              Abrir conversa ↗
            </a>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const states = {
  review: "Para revisar",
  waiting: "Em espera",
  done: "Concluídos",
  cancelled: "Cancelados",
};
type Status = keyof typeof states;
type Item = {
  id: string;
  revision: number;
  name: string | null;
  label: string;
  followup: string;
  reason: string;
  due_at: string;
  updated_at: string;
  conversation_id: string;
  actor?: string;
  steps?: string[];
  trace?: BlockTrace[];
};
type Page = { counts: Partial<Record<Status, number>>; rows: Item[] };
const api = "/api/agent/waits";
const stampDate = (s: string) =>
  new Date(s).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function FlowHistory() {
  const [state, select] = useState<Status>("review"),
    [page, move] = useState(0),
    [data, show] = useState<Page>(),
    [tick, refresh] = useState(0),
    [error, notice] = useState(""),
    [busy, lock] = useState(false),
    [cancel, ask] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    show(undefined);
    ask("");
    fetch(api + "?state=" + state + "&page=" + page, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const body: Page = await res.json();
        if (controller.signal.aborted) return;
        if (!body.rows.length && page > 0) move(page - 1);
        else show(body);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          notice("Não foi possível consultar os retornos. Tente atualizar.");
      });
    return () => controller.abort();
  }, [tick, state, page]);
  async function update(id: string, next: "done" | "cancelled") {
    lock(true);
    notice("");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, state: next }),
      });
      if (!res.ok)
        notice(
          (await res.json()).error?.message ?? "Confira a situação do retorno.",
        );
    } catch {
      notice("Falha ao atualizar o retorno.");
    } finally {
      refresh((x) => x + 1);
      lock(false);
    }
  }
  return (
    <section className={box}>
      <div className={row}>
        <h2 className="flex items-center gap-2 font-bold">
          <span className={stamp}>
            <Clock3 size={17} />
          </span>
          Retornos do fluxo
        </h2>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            notice("");
            refresh((x) => x + 1);
          }}
        >
          <RefreshCw size={15} />
          Atualizar retornos
        </Button>
      </div>
      <p className={muted + " my-2"}>
        Após o prazo, confira a sugestão e abra a conversa para responder.
        Concluir a revisão não envia mensagens.
      </p>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1 sm:flex sm:flex-wrap">
        {(Object.keys(states) as Status[]).map((k) => (
          <button
            type="button"
            key={k}
            disabled={busy}
            aria-pressed={k === state}
            className={
              "flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold " +
              (k === state
                ? "bg-card text-brand-text shadow-sm"
                : "text-text-2")
            }
            onClick={() => {
              select(k);
              move(0);
              notice("");
            }}
          >
            {states[k]}{" "}
            <span className={stamp}>{data ? (data.counts[k] ?? 0) : "…"}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {data && !data.rows.length && (
        <p className={muted + " p-4 text-center"}>Nenhum retorno nesta guia.</p>
      )}
      {data?.rows.map((t) => (
        <article
          className="mt-4 grid min-w-0 gap-2 border-t pt-4 text-sm [overflow-wrap:anywhere]"
          key={t.id}
        >
          <div className={row}>
            <strong>
              {t.name || "Contato"} · {t.label}
            </strong>
            <span className={stamp}>Prazo · {stampDate(t.due_at)}</span>
          </div>
          <p className="whitespace-pre-wrap">{t.followup}</p>
          <p className={muted}>
            {t.reason} · v{t.revision} · {stampDate(t.updated_at)}{" "}
            {t.actor && " · " + t.actor}
          </p>
          {t.steps?.length ? (
            <details>
              <summary className="cursor-pointer text-xs font-semibold text-brand-text">
                Ver caminho
              </summary>
              <PathSteps steps={t.steps} trace={t.trace} />
            </details>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <a
              className={stamp + " p-2"}
              href={
                "/inbox?conversation=" + encodeURIComponent(t.conversation_id)
              }
            >
              Abrir conversa <ArrowUpRight size={14} />
            </a>
            {(state === "waiting" || state === "review") &&
              (cancel === t.id ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => ask("")}
                  >
                    Manter
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => update(t.id, "cancelled")}
                  >
                    Confirmar cancelamento
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => ask(t.id)}
                    disabled={busy}
                  >
                    Cancelar retorno
                  </Button>
                  {state === "review" && (
                    <Button
                      size="sm"
                      onClick={() => update(t.id, "done")}
                      disabled={busy}
                    >
                      Concluir revisão
                    </Button>
                  )}
                </>
              ))}
          </div>
        </article>
      ))}
      {data && (data.counts[state] ?? 0) > 10 && (
        <div className={row + " mt-3"}>
          <PageControls page={page + 1}
            previous={<Button
            size="sm"
            variant="outline"
            disabled={page === 0 || busy}
            onClick={() => move(page - 1)}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            size="sm"
            variant="outline"
            disabled={busy || (page + 1) * 10 >= (data.counts[state] ?? 0)}
            onClick={() => move(page + 1)}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </div>
      )}
    </section>
  );
}

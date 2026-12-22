"use client";
import { useEffect, useState } from "react";
import { Target, Archive, RefreshCw, Plus, Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Management } from "@/components/management";
import { manage } from "@/server/management/actions";
import type { Dashboard } from "@/lib/management";
import { addDaysISO } from "@/lib/time/slots";
import {
  metrics,
  divide,
  formatGoal,
  type GoalCommand,
  type GoalsView,
  type Metric,
  type GoalProgress,
} from "@/lib/intelligence-goals";
import s from "@/components/management/management.module.css";

const endpoint = "/api/intelligence/goals";
const date = (iso: string) => iso.split("-").reverse().join("/");
async function request(cmd?: GoalCommand) {
  const res = await fetch(
    endpoint,
    cmd
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cmd),
        }
      : { cache: "no-store" },
  );
  const payload = await res.json();
  if (!res.ok)
    throw new Error(payload.error?.message || "Revise os dados da meta.");
  return payload;
}
function Editor({
  data,
  close,
  save,
  busy,
  error,
}: {
  data: GoalsView;
  close: () => void;
  save: (cmd: GoalCommand) => void;
  busy: boolean;
  error: string;
}) {
  const [metric, choose] = useState<Metric>("wins"),
    [starts, start] = useState(data.today),
    [ends, end] = useState(addDaysISO(data.today, 29)),
    [value, total] = useState(""),
    [agents, select] = useState<string[]>([]),
    [custom, override] = useState<string[] | null>(null),
    [guidance, guide] = useState(false);
  const money = metric === "revenue",
    factor = money ? 100 : 1;
  const amount = (v: string) => Math.round(Number(v) * factor);
  const target = amount(value);
  const split = custom?.map(amount) ?? divide(target, agents.length);
  const invalid =
    target < 1 ||
    !agents.length ||
    split.some((n) => n <= 0) ||
    split.reduce((sum, x) => sum + x, 0) !== target ||
    ends < starts ||
    Date.parse(ends) - Date.parse(starts) >= 366 * 86400000;
  return (
    <CrmDialog
      title="Nova meta"
      icon={Target}
      busy={busy}
      onClose={close}
      footer={
        <>
          <Button disabled={busy} variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button form="goal-editor" type="submit" disabled={busy || invalid}>
            Salvar meta
          </Button>
        </>
      }
    >
      <form
        id="goal-editor"
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid && !busy)
            save({
              kind: "create",
              metric,
              starts,
              ends,
              target,
              guidance,
              allocations: agents.map((agent, i) => ({
                agent,
                quota: split[i]!,
              })),
            });
        }}
      >
        <div className={s.pair}>
          <label>
            Indicador
            <select
              value={metric}
              onChange={(e) => {
                choose(e.target.value as Metric);
                override(null);
                total("");
              }}
            >
              {Object.entries(metrics).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Meta total {money && "(" + data.currency + ")"}
            <input
              type="number"
              required
              step={1 / factor}
              min={1 / factor}
              max={999999999999 / factor}
              inputMode={money ? "decimal" : "numeric"}
              value={value}
              onChange={(e) => {
                total(e.target.value);
                override(null);
              }}
            />
          </label>
          <label>
            Início
            <input
              type="date"
              required
              min="2000-01-01"
              value={starts}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Fim
            <input
              type="date"
              required
              min={starts}
              max={starts ? addDaysISO(starts, 365) : undefined}
              value={ends}
              onChange={(e) => end(e.target.value)}
            />
          </label>
        </div>
        <fieldset className={s.checks}>
          <legend>Agentes da equipe publicada</legend>
          {data.agents.map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                checked={agents.includes(a.id)}
                onChange={(e) => {
                  select(
                    e.target.checked
                      ? [...agents, a.id]
                      : agents.filter((x) => x !== a.id),
                  );
                  override(null);
                }}
              />
              {a.name}
            </label>
          ))}
        </fieldset>
        {agents.length > 0 && (
          <>
            <div className={s.between}>
              <strong>Cotas individuais</strong>
              <Button
                size="sm"
                type="button"
                variant="outline"
                onClick={() => override(null)}
              >
                Dividir igualmente
              </Button>
            </div>
            <div className={s.pair}>
              {agents.map((id, i) => (
                <label key={id}>
                  {data.agents.find((a) => a.id === id)?.name}
                  <input
                    type="number"
                    step={1 / factor}
                    min={1 / factor}
                    required
                    inputMode={money ? "decimal" : "numeric"}
                    value={custom?.[i] ?? String(split[i]! / factor)}
                    onChange={(e) =>
                      override(
                        split.map((n, j) =>
                          j === i
                            ? e.target.value
                            : (custom?.[j] ?? String(n / factor)),
                        ),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <small aria-live="polite">
              Distribuído{" "}
              {formatGoal(
                metric,
                data.currency,
                split.reduce((sum, x) => sum + x, 0),
              )}{" "}
              de {formatGoal(metric, data.currency, target)}. Cada cota deve ser
              positiva e a soma deve corresponder ao total. Período máximo de
              366 dias.
            </small>
          </>
        )}
        <div className={s.checks}>
          <label>
            <input
              type="checkbox"
              checked={guidance}
              onChange={(e) => guide(e.target.checked)}
            />
            Orientar respostas pelo indicador durante este período
          </label>
        </div>
        <small>
          Opcional. Inclui o nome do indicador nas instruções internas da IA
          durante atendimentos já autorizados. Não inicia contatos nem altera
          permissões.
        </small>
        {error && <p role="alert">{error}</p>}
      </form>
    </CrmDialog>
  );
}
function Summary({
  goal: g,
  today,
  archive,
}: {
  goal: GoalProgress;
  today: string;
  archive: () => void;
}) {
  const fmt = (n: number) => formatGoal(g.metric, g.currency, n);
  return (
    <article className={s.card}>
      <div className={s.between}>
        <h3>{metrics[g.metric]}</h3>
        <span className={s.badge}>
          {today < g.starts
            ? "Programada"
            : g.actual >= g.target
              ? "Atingida"
              : today > g.ends
                ? "Encerrada"
                : "Em andamento"}
        </span>
      </div>
      <small>
        {date(g.starts)} a {date(g.ends)}
        {g.guidance && " · Com orientação"}
      </small>
      <strong>
        {fmt(g.actual)} de {fmt(g.target)} ·{" "}
        {Math.floor((100 * g.actual) / g.target)}%
      </strong>
      <progress
        className="w-full accent-[var(--accent)]"
        aria-label={metrics[g.metric]}
        max={g.target}
        value={Math.min(g.actual, g.target)}
      />
      {g.shares.map((a) => (
        <div className={s.between} key={a.agent}>
          <span>{a.name}</span>
          <small>
            {fmt(a.actual)} de {fmt(a.quota)}
            {a.behind
              ? " · Abaixo do ritmo"
              : a.actual >= a.quota
                ? " · Atingida"
                : ""}
          </small>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={archive}>
        <Archive size={15} />
        Arquivar meta
      </Button>
    </article>
  );
}
export function GoalPilot() {
  const [data, set] = useState<GoalsView>(),
    [dashboard, show] = useState<Dashboard>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [editor, edit] = useState(false),
    [archive, remove] = useState<GoalProgress>(),
    [pilot, display] = useState(false);
  function close() {
    edit(false);
    remove(undefined);
    fail("");
  }
  async function load(cmd?: GoalCommand, open = false) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (cmd) {
        await request(cmd);
        close();
      }
      if (open) {
        const result = await manage({ kind: "load" });
        if (!result.data) throw new Error(result.error);
        show(result.data);
        display(true);
      } else set(await request());
    } catch (e) {
      fail(
        e instanceof Error &&
          !(e instanceof SyntaxError || e instanceof TypeError)
          ? e.message
          : "Não foi possível atualizar os dados. Tente novamente.",
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    let live = true;
    request()
      .then((d) => {
        if (live) set(d);
      })
      .catch(() => {
        if (live) fail("Não foi possível carregar as metas.");
      });
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4 text-sm [container-type:inline-size]">
      <div className={s.between}>
        <div className={s.row}>
          <Button
            size="sm"
            variant={pilot ? "outline" : "default"}
            aria-pressed={!pilot}
            onClick={() => {
              display(false);
              void load();
            }}
            disabled={busy}
          >
            <Target size={16} />
            Metas
          </Button>
          <Button
            size="sm"
            variant={pilot ? "default" : "outline"}
            aria-pressed={pilot}
            disabled={busy}
            onClick={() => void load(undefined, true)}
          >
            <Network size={16} />
            Piloto automático
          </Button>
        </div>
        {!pilot && (
          <div className={s.row}>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void load()}
            >
              <RefreshCw size={14} />
              Atualizar
            </Button>
            <Button
              size="sm"
              disabled={busy || !data?.agents.length}
              onClick={() => {
                fail("");
                edit(true);
              }}
            >
              <Plus size={15} />
              Nova meta
            </Button>
          </div>
        )}
      </div>
      {error && !editor && !archive && <p role="alert">{error}</p>}
      {pilot && dashboard ? (
        <Management initial={dashboard} embedded />
      ) : data ? (
        <>
          <div className={s.card}>
            <h2 className="font-semibold">Metas por agente</h2>
            <p>
              Defina o resultado do período e distribua as cotas entre os
              agentes. Em Piloto automático, configure Metas por agente para
              revisar as cotas abaixo do ritmo.
            </p>
            {!data.agents.length && (
              <p>Publique uma equipe com agentes ativos para criar metas.</p>
            )}
            <details>
              <summary className={s.link}>
                Como o progresso é calculado?
              </summary>
              <p>
                Conta o último estado de cada negociação no período. Para uma
                venda ganha, o crédito vai ao último agente que moveu a
                negociação nesse intervalo. Sem agente identificado, não há
                crédito. Conversas de teste ou confidenciais excluem o contato.
              </p>
              <p>
                O valor usa o montante atual na moeda da meta. Novo cliente
                exige a primeira vitória do contato. Recuperação exige uma perda
                anterior na mesma negociação. O ritmo considera os dias
                completos no fuso do negócio.
              </p>
            </details>
          </div>
          {data.goals.length ? (
            <div className={s.grid}>
              {data.goals.map((g) => (
                <Summary
                  key={g.id}
                  goal={g}
                  today={data.today}
                  archive={() => {
                    fail("");
                    remove(g);
                  }}
                />
              ))}
            </div>
          ) : (
            <p>Ainda não há metas cadastradas.</p>
          )}
        </>
      ) : (
        !error && <p role="status">Carregando metas…</p>
      )}
      {editor && data && (
        <Editor
          data={data}
          busy={busy}
          save={(cmd) => void load(cmd)}
          close={close}
          error={error}
        />
      )}
      {archive && (
        <CrmDialog
          icon={Archive}
          title="Arquivar meta"
          onClose={close}
          busy={busy}
          footer={
            <>
              <Button variant="outline" disabled={busy} onClick={close}>
                Cancelar
              </Button>
              <Button
                disabled={busy}
                onClick={() => void load({ kind: "archive", id: archive.id })}
              >
                Arquivar
              </Button>
            </>
          }
        >
          <p>
            {metrics[archive.metric]} · {date(archive.starts)} a{" "}
            {date(archive.ends)}. Esta meta deixará de orientar os agentes e de
            gerar recomendações. Tarefas já criadas serão preservadas.
          </p>
          {error && <p role="alert">{error}</p>}
        </CrmDialog>
      )}
    </section>
  );
}

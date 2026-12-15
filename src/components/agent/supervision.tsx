"use client";
import { AgentCosts } from "./agent-costs";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  auditCandidates,
  runAudit,
  auditLimit,
  type Audit,
} from "@/lib/agent-audit";
import { useEffect, useRef, useState } from "react";
import { Activity, ArrowUpRight, Gauge, Trophy, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { budgetStatus, rankAgents } from "@/lib/agent-controls";
import type { Team, Agent } from "@/lib/agent-team";
import { box, muted, row, stamp, field } from "./team-ui";

type Report = {
  config: Team;
  spend: Record<string, number>;
  metrics: {
    agent: string;
    label: string;
    threads: number;
    won: number;
    failed: number;
    cost: string;
    unpriced?:number;
  }[];
  turns: {
    id: string;
    agent: string;
    label: string;
    state: string;
    reason: string;
    conversation_id: string;
    summary?: string;
    created_at: string;
  }[];
};

const money = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
const filters = [
  ["all", "Todos"],
  ["failed", "Falhas"],
  ["pending", "Aprovação"],
  ["human", "Equipe"],
  ["sent", "Enviadas"],
  ["observed", "Observação"],
  ["rejected", "Descartadas"],
] as const;

export function Supervision({
  data,
  team,
  edit,
}: {
  data: Report;
  team: Team;
  edit: (agent: Agent) => void;
}) {
  const [filter, set] = useState("all");
  const [busy, run] = useState("");
  const [error, notice] = useState("");
  const [audits, save] = useState<Record<string, Audit>>({});
  const ranking = rankAgents(data.metrics);
  const budget = data.config.agents.filter(
    (a) => !!a.policy?.monthlyBudget || (data.spend[a.id] ?? 0) > 0,
  );
  const latest = data.turns.filter(
    (t, i) =>
      data.turns.findIndex((u) => u.conversation_id === t.conversation_id) ===
      i,
  );
  const queue = latest.filter((t) =>
    filters.some(([key]) => key === t.state && key !== "all"),
  );
  const [risk, setRisk] = useState("all");
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [review, setReview] = useState<string[] | null>(null);
  const [progress, setProgress] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const filtered = queue.filter((t) => filter === "all" || t.state === filter);
  const visible = filtered.filter(
    (t) => risk === "all" || (audits[t.id]?.risk ?? "pending") === risk,
  );
  const candidates = auditCandidates(visible, audits, issues);
  const selected = candidates.filter((t) => review?.includes(t.id));
  async function analyze(ids: string[], batch = false) {
    if (active.current || !ids.length) return;
    setReview(null);
    const controller = new AbortController();
    active.current = controller;
    notice("");
    let done = 0,
      skipped = 0;
    try {
      await runAudit(
        ids,
        controller.signal,
        (id, index) => {
          run(id);
          setProgress(
            batch ? "Avaliando " + (index + 1) + " de " + ids.length : "",
          );
        },
        (id, result) => {
          if (typeof result === "string") {
            skipped++;
            setIssues((old) => ({ ...old, [id]: result }));
            return;
          }
          done++;
          save((old) => ({ ...old, [id]: result }));
          setIssues((old) => ({ ...old, [id]: "" }));
        },
      );
    } catch (e) {
      if (!controller.signal.aborted)
        notice(e instanceof Error ? e.message : "Falha ao avaliar.");
    } finally {
      setProgress(
        batch
          ? (controller.signal.aborted ? "Lote interrompido. " : "") +
              "Avaliações concluídas · " +
              done +
              " de " +
              ids.length +
              (skipped ? " · Sem texto · " + skipped : "")
          : "",
      );
      active.current = null;
      run("");
    }
  }
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className={box}>
        <div className={row}>
          <h2 className="flex items-center gap-2 font-bold">
            <span className={stamp}>
              <Activity size={17} />
            </span>
            Supervisão de atendimentos
          </h2>
          <span className={stamp}>{queue.length} para conferir</span>
        </div>
        <p className={muted + " mt-2"}>
          Última decisão por conversa entre as 100 mais recentes. Avaliar com IA
          envia a mensagem, a resposta disponível e o contexto da equipe ao
          modelo de avaliação e pode consumir créditos.
        </p>
        <div className="my-4 flex flex-wrap gap-1 rounded-xl bg-subtle p-1">
          {filters.map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={
                "rounded-lg px-3 py-2 text-xs font-semibold " +
                (filter === key
                  ? "bg-card text-brand-text shadow-sm"
                  : "text-text-2")
              }
              aria-pressed={filter === key}
              disabled={!!busy}
              onClick={() => {
                set(key);
                setRisk("all");
                setProgress("");
                notice("");
              }}
            >
              {label} ·{" "}
              {key === "all"
                ? queue.length
                : queue.filter((t) => t.state === key).length}
            </button>
          ))}
        </div>
        {queue.length > 0 && (
          <div className="mb-3 grid gap-2">
            <div className={row}>
              <select
                className="max-w-full rounded-lg border bg-card px-2 py-2 text-xs font-semibold"
                aria-label="Filtrar por risco"
                value={risk}
                disabled={!!busy}
                onChange={(e) => setRisk(e.target.value)}
              >
                <option value="all">Todos os riscos</option>
                {["alto", "médio", "baixo"].map((r) => (
                  <option key={r} value={r}>
                    Risco {r} ·{" "}
                    {filtered.filter((t) => audits[t.id]?.risk === r).length}
                  </option>
                ))}
                <option value="pending">
                  Sem avaliação · {filtered.filter((t) => !audits[t.id]).length}
                </option>
              </select>
              {busy && progress ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => active.current?.abort()}
                >
                  Interromper lote
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy || !candidates.length}
                  onClick={() => setReview(candidates.map((t) => t.id))}
                >
                  <Sparkles size={14} />
                  Avaliar em lote
                </Button>
              )}
            </div>
            <div role="status" className={muted}>
              {progress || "Consulte o histórico na guia Supervisor."}
            </div>
          </div>
        )}
        {review && (
          <CrmDialog
            icon={Sparkles}
            title="Avaliar em lote"
            onClose={() => setReview(null)}
            footer={
              <>
                <Button variant="outline" onClick={() => setReview(null)}>
                  Cancelar
                </Button>
                <Button
                  disabled={!selected.length}
                  onClick={() =>
                    analyze(
                      selected.map((t) => t.id),
                      true,
                    )
                  }
                >
                  Avaliar com IA ({selected.length})
                </Button>
              </>
            }
          >
            <p className="mb-3 text-sm">
              Até {auditLimit} decisões recentes do filtro atual. Cada avaliação
              envia dados da conversa e da revisão ao modelo e pode consumir
              créditos. Nenhum cliente receberá mensagens.
            </p>
            {candidates.map((t) => (
              <label
                key={t.id}
                className="flex items-start gap-3 border-t py-3 text-sm"
              >
                <input
                  type="checkbox"
                  checked={review.includes(t.id)}
                  className="mt-1"
                  onChange={(e) =>
                    setReview(
                      e.target.checked
                        ? [...review, t.id]
                        : review.filter((id) => id !== t.id),
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  <strong>{t.label || "Equipe humana"}</strong> ·{" "}
                  {new Date(t.created_at).toLocaleString("pt-BR")}
                  <span className={"block " + muted}>{t.reason}</span>
                </span>
              </label>
            ))}
          </CrmDialog>
        )}
        {error && (
          <p role="alert" className="mb-2 text-sm">
            {error}
          </p>
        )}
        {!visible.length && (
          <p className="rounded-xl border border-dashed p-5 text-center text-sm text-text-2">
            Nenhuma decisão para conferir neste filtro.
          </p>
        )}
        <div className="max-h-[32rem] overflow-auto">
          {visible.map((t) => {
            const audit = audits[t.id],
              agent = team.agents.find((a) => a.id === t.agent);
            return (
              <div
                key={t.id}
                className="grid min-w-0 gap-2 border-b py-3 last:border-0"
              >
                <div className={row}>
                  <strong>{t.label || "Equipe humana"}</strong>
                  <span className={muted}>
                    {new Date(t.created_at).toLocaleString("pt-BR")}
                  </span>
                </div>
                <p className="break-words text-sm">
                  {filters.find(([key]) => key === t.state)?.[1]} · {t.reason}
                </p>
                <div className={row}>
                  <a
                    className={stamp}
                    href={
                      "/inbox?conversation=" +
                      encodeURIComponent(t.conversation_id)
                    }
                  >
                    Abrir conversa <ArrowUpRight size={13} />
                  </a>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => analyze([t.id])}
                  >
                    <Sparkles size={14} />
                    {busy === t.id ? "Avaliando…" : "Avaliar com IA"}
                  </Button>
                </div>
                {issues[t.id] && <p className={muted}>{issues[t.id]}</p>}
                {audit && (
                  <div className="grid gap-2 rounded-xl bg-subtle p-3">
                    <b
                      className={
                        "w-fit rounded-lg px-2 py-1 text-xs " +
                        (audit.risk === "alto"
                          ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200"
                          : audit.risk === "médio"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                            : "bg-brand-tint text-brand-text")
                      }
                    >
                      Risco {audit.risk}
                    </b>
                    <p>{audit.finding}</p>
                    <label className="text-xs font-semibold">
                      Melhoria sugerida
                      <textarea
                        className={field}
                        rows={3}
                        disabled={!!busy}
                        value={audit.recommendation}
                        maxLength={500}
                        onChange={(e) =>
                          save({
                            ...audits,
                            [t.id]: {
                              ...audit,
                              recommendation: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                    {agent && (
                      <Button
                        variant="outline"
                        className="h-auto whitespace-normal text-center"
                        disabled={
                          !!busy ||
                          !audit.recommendation.trim() ||
                          agent.instructions.length +
                            audit.recommendation.length +
                            2 >
                            6000
                        }
                        onClick={() =>
                          edit({
                            ...agent,
                            instructions: [
                              agent.instructions,
                              audit.recommendation.trim(),
                            ]
                              .filter(Boolean)
                              .join("\n\n"),
                          })
                        }
                      >
                        Revisar no editor do agente
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div className="grid min-w-0 content-start gap-4">
        <section className={box}>
          <h2 className="flex items-center gap-2 font-bold">
            <span className={stamp}>
              <Gauge size={17} />
            </span>
            Consumo do mês
          </h2>
          <p className={muted + " mt-2"}>
            Estimativa dos perfis publicados. A partir de 80% do orçamento,
            aparece um aviso.
          </p>
          {!budget.length && (
            <p className="mt-3 text-sm">
              Configure tarifas e orçamento em Inteligência e voz.
            </p>
          )}
          {budget.map((a) => {
            const spent = data.spend[a.id] ?? 0,
              limit = a.policy?.monthlyBudget,
              status = budgetStatus(a, spent);
            return (
              <div key={a.id} className="mt-3 grid gap-2 border-t pt-3">
                <div className={row}>
                  <b>{a.name}</b>
                  <span className="text-xs">
                    {money(spent)}
                    {limit ? " de " + money(limit) : ""}
                  </span>
                </div>
                {!!limit && (
                  <progress
                    aria-label={"Orçamento de " + a.name}
                    max={limit}
                    value={Math.min(limit, spent)}
                    className="h-2 w-full accent-current"
                  />
                )}
                {status === "warning" || status === "reached" ? (
                  <strong className="text-xs text-amber-700 dark:text-amber-300">
                    {status === "reached"
                      ? "Orçamento atingido · revisar atendimento humano"
                      : "Próximo do limite"}
                  </strong>
                ) : null}
              </div>
            );
          })}
        </section>
        <section className={box}>
          <h2 className="flex items-center gap-2 font-bold">
            <span className={stamp}>
              <Trophy size={17} />
            </span>
            Ranking por ganhos
          </h2>
          <p className={muted + " mt-2"}>
            Últimos 30 dias. Cada ganho é atribuído a um único agente.
          </p>
          {!ranking.length && (
            <p className="mt-3 text-sm">
              Sem atendimentos de agentes no período.
            </p>
          )}
          {ranking.map((m, i) => (
            <div className={row + " mt-3 border-t pt-3"} key={m.agent}>
              <div>
                <b>
                  {i + 1}º · {m.label}
                </b>
                <p className={muted}>
                  {m.threads} conversas · {m.failed} falhas
                </p>
              </div>
              <div className="text-right">
                <strong>{m.won} ganhos</strong>
                <p className={muted}>
                  {m.unpriced ? "Preço pendente" : m.threads ? money(Number(m.cost) / m.threads)+" por conversa" : "Sem conversas"}
                </p>
              </div>
            </div>
          ))}
        </section>
      </div>
      <AgentCosts metrics={data.metrics} spend={data.spend} />
    </div>
  );
}

"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState, useEffect } from "react";
import { GraduationCap, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { box, field, grid, row, stamp, muted, Select, Field } from "./team-ui";
import type { Team } from "@/lib/agent-team";
import {
  learningDraft,
  learningIssue,
  type LearningRow,
  type LearningState,
  type LearningRun,
  type LearningStats,
} from "@/lib/agent-learning";
const states = {
  pending: "Para revisar",
  approved: "Aprovadas",
  rejected: "Rejeitadas",
  reverted: "Revertidas",
};
const url = "/api/agent/learning";
const date = (s: string) =>
  new Date(s).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
type Props = { team: Team; revision: number; change: (team: Team) => void };

export function Learning(props: Props) {
  const [state, setState] = useState<LearningState>("pending");
  const [agent, setAgent] = useState("");
  const [page, go] = useState(0);
  const [seq, reload] = useState(0);
  const [message, status] = useState("");
  const [data, set] = useState<{
    rows: LearningRow[];
    more: boolean;
    stats: LearningStats;
  }>();
  const [error, fail] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    set(undefined);
    fail("");
    fetch(
      url + "?" + new URLSearchParams({ state, agent, page: String(page) }),
      { signal: ctrl.signal, cache: "no-store" },
    )
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!ctrl.signal.aborted) set(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail("Não foi possível consultar a fila.");
      });
    return () => ctrl.abort();
  }, [seq, agent, state, page]);
  return (
    <section className={box}>
      <div className={row}>
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <GraduationCap className="text-brand-text" size={19} />
            Aprendizado da equipe
          </h3>
          <p className={muted}>
            Revise as correções e dúvidas da caixa de entrada. A aprovação
            atualiza o rascunho. Só a publicação da equipe altera o atendimento.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => reload((n) => n + 1)}
        >
          <RefreshCw size={14} />
          Atualizar
        </Button>
      </div>
      <div className={grid + " my-3"}>
        <Select
          label="Agente"
          value={agent}
          options={props.team.agents}
          blank="Todos os agentes"
          set={(v) => {
            setAgent(v);
            go(0);
            status("");
          }}
        />
        <Select
          label="Situação"
          value={state}
          options={Object.entries(states).map(([id, name]) => ({ id, name }))}
          set={(v) => {
            setState(v as LearningState);
            go(0);
            status("");
          }}
        />
      </div>
      {data?.stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
          {Object.entries(states).map(([key, label]) => (
            <div key={key} className="rounded-xl border bg-card p-3">
              <span className={muted}>{label}</span>
              <b className="block text-lg">
                {data.stats[key as LearningState]}
              </b>
            </div>
          ))}
          <p className={muted + " col-span-full"}>
            Último teste de cada sugestão ·{" "}
            {data.stats.tested
              ? data.stats.passed + " de " + data.stats.tested + " passaram"
              : "Nenhuma comparação realizada"}{" "}
            · Todas as situações do filtro de agente
          </p>
        </div>
      )}
      {message && (
        <p
          role="status"
          className="mb-3 rounded-xl bg-brand-tint p-3 text-sm text-brand-text"
        >
          {message}
        </p>
      )}
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p className={muted}>Consultando sugestões…</p>
      ) : !data.rows.length ? (
        <p className={muted}>Nenhuma sugestão nesta seleção.</p>
      ) : (
        <div className="grid gap-2">
          {data.rows.map((item) => (
            <Entry
              key={item.turn_id}
              {...props}
              item={item}
              tested={(run) =>
                set((prev) => {
                  if (!prev) return prev;
                  const match = prev.rows.find(
                    (r) => r.turn_id === item.turn_id,
                  );
                  if (!match) return prev;
                  return {
                    ...prev,
                    rows: prev.rows.map((r) =>
                      r === match ? { ...r, run } : r,
                    ),
                    stats: {
                      ...prev.stats,
                      tested: prev.stats.tested + Number(!match.run),
                      passed:
                        prev.stats.passed -
                        Number(!!match.run?.passed) +
                        Number(run.passed),
                    },
                  };
                })
              }
              done={(msg) => {
                status(msg);
                reload((n) => n + 1);
                if (data.rows.length === 1 && page > 0) go(page - 1);
              }}
            />
          ))}
        </div>
      )}
      {(page > 0 || data?.more) && (
        <div className={row + " mt-3"}>
          <PageControls page={page + 1}
            previous={<Button
            size="sm"
            variant="outline"
            disabled={!page}
            onClick={() => go(page - 1)}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            size="sm"
            variant="outline"
            disabled={!data?.more}
            onClick={() => go(page + 1)}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </div>
      )}
    </section>
  );
}

function Entry({
  team,
  revision,
  change,
  item: i,
  tested,
  done,
}: Props & {
  item: LearningRow;
  tested: (r: LearningRun) => void;
  done: (msg: string) => void;
}) {
  const commercial = i.turn_id.startsWith("revenue:");
  const [text, write] = useState(i.run?.text ?? (commercial ? i.correction : ""));
  const [manual, setManual] = useState(false);
  const [testing, runTest] = useState(false);
  const [reason, explain] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const approved = i.trail[0]?.text ?? "";
  const agent = team.agents.find((a) => a.id === i.agent);
  const apply = (value: string, remove = false) =>
    learningDraft(team, i.agent, value, remove);
  const draft = text.trim() ? apply(text) : null;
  const preview = draft?.agents.find((a) => a.id === i.agent)?.instructions;
  const issue =
    learningIssue(text) ||
    (!preview
      ? "Confira o agente, o limite de 6.000 caracteres e possíveis duplicações."
      : "");
  const comparison = i.run;
  const valid =
    comparison?.passed &&
    comparison.text === text.trim() &&
    comparison.revision === revision;
  async function test() {
    wait(true);
    runTest(true);
    setManual(false);
    fail("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          op: "test",
          id: i.turn_id,
          agent,
          text,
          revision,
        }),
      });
      const response = await res.json();
      if (!res.ok) return fail(response.error.message);
      tested(response.run);
    } catch {
      fail("Confira o histórico de testes antes de tentar novamente.");
    } finally {
      wait(false);
      runTest(false);
    }
  }
  async function review(state: "approved" | "rejected" | "reverted") {
    const next =
      state === "approved"
        ? apply(text)
        : state === "reverted"
          ? apply(approved, true)
          : null;
    if (state === "approved" && !next)
      return fail(
        "Confira o agente, o limite de instruções e possíveis duplicações.",
      );
    wait(true);
    fail("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          op: "review",
          ...(state === "approved"
            ? { agent, run: manual ? undefined : comparison?.id, manual }
            : {}),
          revision,
          id: i.turn_id,
          reason,
          state,
          text: state === "approved" ? text : "",
        }),
      });
      if (!res.ok) return fail((await res.json()).error.message);
      if (next) change(next);
      done(
        next
          ? "Rascunho atualizado. Teste a equipe e publique quando estiver pronta."
          : state === "rejected"
            ? "Sugestão rejeitada."
            : "Aprovação revertida. Confira as instruções antes de publicar.",
      );
    } catch {
      fail("Confira a fila antes de tentar novamente.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="min-w-0 rounded-xl border bg-background p-3 text-sm">
      <summary className="cursor-pointer break-words font-medium">
        <span className={stamp + " mr-2"}>
          {agent?.name ?? "Agente removido"}
        </span>
        {i.question || "Mensagem sem texto"}{" "}
        {i.repeats > 1 && (
          <span className={stamp}>{i.repeats} ocorrências</span>
        )}
      </summary>
      <div className="mt-3 grid gap-3 break-words">
        <p className={muted}>
          {commercial ? "Inteligência · Hipótese comercial" : i.source === "correction" ? "Caixa de entrada · Correção" : "Caixa de entrada · Dúvida"}{" "}
          · Versão {i.revision} · {date(i.created_at)}
          <br />
          {i.reason}
        </p>
        <div className={grid}>
          {[
            [commercial ? "Conversões" : "Resposta original", i.original],
            [commercial ? "Orientação proposta" : "Correção da equipe", i.correction],
          ].map(([title, value]) => (
            <div key={title} className="min-w-0 rounded-xl border bg-card p-3">
              <b>{title}</b>
              <p>{value || "Sem resposta registrada"}</p>
            </div>
          ))}
        </div>
        {i.trail.map((e) => (
          <div key={e.at} className="rounded-xl bg-subtle p-3">
            <b>
              {states[e.state]} · {e.actor}
            </b>
            <p className={muted}>
              {date(e.at)} · Versão {e.revision}
            </p>
            <p>{e.reason}</p>
            <p>{e.text}</p>
            {e.manual && (
              <p className={muted}>Revisão humana sem validação por IA.</p>
            )}
            {e.test && (
              <p className={muted}>Revisão humana com teste de comparação.</p>
            )}
          </div>
        ))}
        {i.state === "pending" && (
          <>
            <Field label="Orientação geral para o agente">
              <textarea
                rows={3}
                disabled={busy}
                value={text}
                onChange={(e) => {
                  setManual(false);
                  write(e.target.value);
                }}
                maxLength={2000}
                className={field}
                placeholder="Escreva a regra sem dados pessoais ou condições exclusivas do contato."
              />
            </Field>
            {i.correction && !text && (
              <Button
                disabled={busy}
                variant="outline"
                size="sm"
                onClick={() => write(i.correction.replace(/\s+/g, " ").trim())}
              >
                Usar correção como ponto de partida
              </Button>
            )}
            <p className={muted}>
              Generalize a orientação para outras conversas. Confira nomes,
              preços e promessas antes de aprovar.
            </p>
            {text && issue && (
              <p role="alert" className="text-danger-text">
                {issue}
              </p>
            )}
            {!issue && preview && (
              <details className="rounded-xl border bg-subtle p-3">
                <summary className="cursor-pointer font-medium">
                  Conferir instruções após aprovação · {preview.length}/6000
                </summary>
                <p className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap text-xs leading-5">
                  {preview}
                </p>
              </details>
            )}
          </>
        )}
        {i.state === "pending" && (
          <section className="rounded-xl border bg-card p-3 grid gap-2">
            <b>Comparar no Laboratório</b>
            <p className={muted}>
              O provedor recebe a pergunta acima e testa o perfil antes e depois
              da orientação. Confira se há dados pessoais. Inclui até dois
              exemplos recentes já aprovados e presentes no perfil. Consome
              créditos de IA. Nenhuma mensagem será enviada ao cliente.
            </p>
            <Button
              disabled={!!issue || busy || !agent || !i.question}
              size="sm"
              variant="outline"
              onClick={test}
            >
              {testing
                ? "Comparando…"
                : comparison
                  ? "Repetir comparação"
                  : "Testar orientação"}
            </Button>
            {!i.question && (
              <p className={muted}>Sem pergunta em texto para comparar.</p>
            )}
          </section>
        )}
        {comparison && (
          <section aria-live="polite" className="grid gap-2">
            <b>
              {comparison.passed
                ? "Passou na comparação"
                : "Revise a orientação"}{" "}
              · {comparison.cases.filter((c) => c.ok).length}/
              {comparison.cases.length}
            </b>
            <p className={muted}>
              Versão {comparison.revision} · {date(comparison.at)} · Mínimo de{" "}
              {comparison.minimum}/100 sem queda nas notas. Avaliação simulada
              por IA. Resultado válido por 24 horas para o mesmo perfil.
            </p>
            {i.state === "pending" && comparison.passed && !valid && (
              <p className="text-danger-text">
                O perfil ou a orientação mudou. Compare novamente antes de
                aprovar.
              </p>
            )}
            {comparison.cases.map((c, n) => (
              <details key={n} open={!n} className="rounded-xl border p-3">
                <summary className="font-medium cursor-pointer">
                  {n ? "Regressão " + n : "Pergunta original"} · {c.beforeScore}{" "}
                  → {c.afterScore} · {c.ok ? "Passou" : "Revisar"}
                </summary>
                <p className="my-2">{c.question}</p>
                <div className={grid}>
                  {[c.before, c.after].map((r, index) => (
                    <div key={index} className="rounded-lg bg-subtle p-2">
                      <b>{index ? "Depois" : "Antes"}</b>
                      <p>{r || "Sem texto"}</p>
                    </div>
                  ))}
                </div>
                <p className={muted + " mt-2"}>{c.assessment}</p>
              </details>
            ))}
          </section>
        )}
        {i.state === "approved" && apply(approved) && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const next = apply(approved);
              if (next) {
                change(next);
                done("Orientação recuperada no rascunho.");
              }
            }}
          >
            Recuperar no rascunho
          </Button>
        )}
        {(i.state === "pending" || i.state === "approved") && (
          <>
            {i.state === "pending" && !commercial && !comparison && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  className="mt-1 accent-brand"
                  type="checkbox"
                  disabled={busy || !!issue}
                  checked={manual}
                  onChange={(e) => setManual(e.target.checked)}
                />
                Revisei manualmente e quero preparar o rascunho sem validação
                por IA. A decisão ficará registrada.
              </label>
            )}
            <Field label="Justificativa da decisão">
              <input
                className={field}
                maxLength={360}
                value={reason}
                onChange={(e) => explain(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              {i.state === "pending" ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || reason.trim().length < 3}
                    onClick={() => review("rejected")}
                  >
                    Rejeitar
                  </Button>
                  <Button
                    size="sm"
                    disabled={
                      busy ||
                      !!issue ||
                      !agent ||
                      (!valid && !manual) ||
                      reason.trim().length < 3
                    }
                    onClick={() => review("approved")}
                  >
                    Aprovar para o rascunho
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || reason.trim().length < 3 || !agent}
                  onClick={() => review("reverted")}
                >
                  Reverter aprovação
                </Button>
              )}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}

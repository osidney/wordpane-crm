"use client";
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
  const [data, set] = useState<{ rows: LearningRow[]; more: boolean }>();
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
            prepara um rascunho para teste.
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
          <Button
            size="sm"
            variant="outline"
            disabled={!page}
            onClick={() => go(page - 1)}
          >
            Anterior
          </Button>
          <span className={muted}>Página {page + 1}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={!data?.more}
            onClick={() => go(page + 1)}
          >
            Próxima
          </Button>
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
  done,
}: Props & { item: LearningRow; done: (msg: string) => void }) {
  const [text, write] = useState("");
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
          Caixa de entrada · {i.source === "correction" ? "Correção" : "Dúvida"}{" "}
          · Versão {i.revision} · {date(i.created_at)}
          <br />
          {i.reason}
        </p>
        <div className={grid}>
          {[
            ["Resposta original", i.original],
            ["Correção da equipe", i.correction],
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
          </div>
        ))}
        {i.state === "pending" && (
          <>
            <Field label="Orientação geral para o agente">
              <textarea
                rows={3}
                value={text}
                onChange={(e) => write(e.target.value)}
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
                      busy || !!issue || !agent || reason.trim().length < 3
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

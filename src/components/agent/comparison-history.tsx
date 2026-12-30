"use client";
import { CommercialEvidencePanel } from "./commercial-evidence";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useState } from "react";
import { History, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { baseline, type StoredComparison } from "@/lib/agent-comparison-log";
import { assessRun, expectations } from "@/lib/agent-compare";
import { row, muted, stamp, grid } from "./team-ui";

export const comparisonPath = "/api/agent/comparisons";
const version = (r: { revision: number; draft: boolean }) =>
  r.draft ? "Rascunho sobre v" + r.revision : "v" + r.revision;
export function ComparisonHistory({
  restore,
}: {
  restore: (item: StoredComparison) => void;
}) {
  const [rows, show] = useState<StoredComparison[]>([]);
  const [offset, page] = useState(0);
  const [more, next] = useState(false);
  const [loading, wait] = useState(true);
  const [error, warn] = useState("");
  const [refresh, reload] = useState(0);
  useEffect(() => {
    const job = new AbortController();
    wait(true);
    warn("");
    void fetch(comparisonPath + "?offset=" + offset, {
      signal: job.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (job.signal.aborted) return;
        show((old) =>
          offset
            ? [
                ...old,
                ...data.items.filter(
                  (item: StoredComparison) =>
                    !old.some((row) => row.id === item.id),
                ),
              ]
            : data.items,
        );
        next(data.more);
      })
      .catch(() => {
        if (!job.signal.aborted) warn("Não foi possível carregar o histórico.");
      })
      .finally(() => {
        if (!job.signal.aborted) wait(false);
      });
    return () => job.abort();
  }, [offset, refresh]);
  async function remove(id: string) {
    if (
      !(await askCrm({title:"Excluir comparação?", message:"Excluir esta comparação e suas respostas do histórico? Esta ação é permanente.", confirmLabel:"Excluir comparação", tone:"danger"}))
    )
      return;
    wait(true);
    warn("");
    try {
      const res = await fetch(comparisonPath, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw Error();
      show((old) => old.filter((v) => v.id !== id));
      page(0);
      reload((i) => i + 1);
    } catch {
      warn("Não foi possível excluir a comparação.");
      wait(false);
    }
  }
  return (
    <section className="mt-4 grid min-w-0 gap-3 border-t pt-4">
      <div className={row}>
        <strong className="flex items-center gap-2 text-sm">
          <History size={16} className="text-brand-text" />
          Histórico de comparações
        </strong>
        <Button
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => {
            page(0);
            reload((i) => i + 1);
          }}
        >
          Atualizar
        </Button>
      </div>
      {loading && (
        <p className={muted} role="status">
          Consultando histórico…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      {!rows.length && !loading && !error && (
        <p className={muted}>
          As comparações concluídas ficam aqui até você excluí-las.
        </p>
      )}
      {rows.map((item) => (
        <details
          key={item.id}
          className="min-w-0 rounded-xl border p-3 text-sm [overflow-wrap:anywhere]"
        >
          <summary className="cursor-pointer">
            <strong>{item.profiles.map((a) => a.name).join(" × ")}</strong>{" "}
            <span className={stamp}>{version(item)}</span>
            <span className={muted + " ml-2"}>
              {new Date(item.created).toLocaleString("pt-BR")} ·{" "}
              {item.suite.cases.length} caso(s)
            </span>
          </summary>
          <div className="mt-3 grid gap-3">
            {item.suite.cases.map((sample, j) => (
              <article key={j} className="grid gap-2 border-t pt-3">
                <strong>
                  {j + 1}. {sample.text}
                </strong>
                <p className={muted}>
                  {expectations[sample.expected]} · Meta {item.suite.minimum}
                  /100
                </p>
                <div className={grid}>
                  {item.profiles.map((agent, column) => {
                    const index = j * 2 + column;
                    const sim = item.list[index]!;
                    const prior = baseline(rows, item, index);
                    const delta =
                      sim.score != null && prior?.prior.score != null
                        ? sim.score - prior.prior.score
                        : null;
                    const check = assessRun(
                      sim,
                      sample.expected,
                      item.suite.minimum,
                    );
                    return (
                      <div
                        key={column}
                        className="grid content-start gap-2 rounded-xl bg-subtle p-3"
                      >
                        <b>
                          {agent.name} · {sim.model || agent.model || "Padrão"}
                        </b>
                        <p
                          className={
                            check.pass ? "text-brand-text" : "text-danger-text"
                          }
                        >
                          {sim.score == null ? "Sem nota" : sim.score + "/100"}{" "}
                          · {check.label}
                        </p>
                        <p>{sim.result?.reply || sim.reason}</p>
                        {sim.commercial && <CommercialEvidencePanel evidence={sim.commercial} />}
                        {sim.result && (
                          <p className={muted}>
                            {sim.result.plan
                              ?.map((step) => expectations[step.action])
                              .join(" → ") ?? expectations[sim.result.action]}
                          </p>
                        )}
                        {sim.assessment && (
                          <p className={muted}>{sim.assessment}</p>
                        )}
                        {prior ? (
                          <details className="border-t pt-2">
                            <summary className="cursor-pointer font-medium">
                              {version(prior)} ·{" "}
                              {delta === null
                                ? "Sem diferença calculável"
                                : (delta > 0 ? "+" : "") + delta + " pontos"}
                            </summary>
                            <p className={muted}>
                              {prior.model} · {prior.prior.score ?? "Sem nota"}
                            </p>
                            <p>
                              {prior.prior.result?.reply || prior.prior.reason}
                            </p>
                          </details>
                        ) : (
                          <p className={muted}>
                            Sem referência comparável entre as versões
                            carregadas.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
            <div className={row}>
              <Button
                size="sm"
                variant="outline"
                disabled={loading}
                onClick={() => restore(item)}
              >
                Reutilizar casos
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-danger-text"
                disabled={loading}
                onClick={() => remove(item.id)}
              >
                <Trash2 size={14} />
                Excluir comparação
              </Button>
            </div>
          </div>
        </details>
      ))}
      {more && (
        <Button
          size="sm"
          variant="outline"
          disabled={loading || !!error}
          onClick={() => page((n) => n + 50)}
        >
          Carregar anteriores
        </Button>
      )}
    </section>
  );
}

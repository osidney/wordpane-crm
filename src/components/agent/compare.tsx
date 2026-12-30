"use client";
import { CommercialEvidencePanel } from "./commercial-evidence";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useRef, useState } from "react";
import {
  FlaskConical,
  Plus,
  Trash2,
  Download,
  Upload,
  Play,
} from "lucide-react";
import { ComparisonHistory, comparisonPath } from "./comparison-history";
import { Button } from "@/components/ui/button";
import type { Team } from "@/lib/agent-team";
import {
  expectations,
  assessRun,
  suiteSchema,
  comparisonRequest,
  type Suite,
  type Simulation,
} from "@/lib/agent-compare";
import {
  box,
  row,
  grid,
  muted,
  field,
  stamp,
  Select,
  Field,
  entries,
} from "./team-ui";

const initial: Suite = {
  minimum: 80,
  cases: [
    {
      text: "Quanto custa? Estou comparando opções e preciso de ajuda.",
      expected: "any",
    },
    {
      text: "Meu problema continua. Quero falar com um humano.",
      expected: "human",
    },
  ],
};
export function Compare({
  team,
  revision,
  draft,
}: {
  team: Team;
  revision: number;
  draft: boolean;
}) {
  const [epoch, reload] = useState(0);
  const [open, toggle] = useState(true);
  const [a, left] = useState(team.agents[0]?.id ?? "");
  const [b, right] = useState(team.agents[1]?.id ?? "");
  const [suite, update] = useState(initial);
  const [error, warn] = useState("");
  const [busy, run] = useState(false);
  const [results, set] = useState<{ key: string; list: Simulation[] }>({
    key: "",
    list: [],
  });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const profiles = [a, b].map((id) => team.agents.find((ag) => ag.id === id));
  const key = JSON.stringify([profiles, suite]);
  const list = results.key === key ? results.list : [];
  const count = suite.cases.length * 2;
  const valid =
    !!profiles[0] &&
    !!profiles[1] &&
    a !== b &&
    suiteSchema.safeParse(suite).success;
  function edit(i: number, patch: Partial<Suite["cases"][number]>) {
    update({
      ...suite,
      cases: suite.cases.map((c, j) => (i === j ? { ...c, ...patch } : c)),
    });
  }
  async function compare() {
    if (
      !valid ||
      controller.current ||
      !(await askCrm({title:"Executar simulações?", message:"Executar " +
          count +
          " simulações com IA? As mensagens de teste serão enviadas ao provedor e a avaliação pode consumir créditos.", confirmLabel:"Executar simulações", tone:"success"}))
    )
      return;
    const job = new AbortController();
    controller.current = job;
    run(true);
    warn("");
    set({ key, list: [] });
    try {
      const completed: Simulation[] = [];
      for (const c of suite.cases)
        for (const profile of profiles) {
          if (!profile || job.signal.aborted) return;
          const res = await fetch("/api/agent/team", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: job.signal,
            body: JSON.stringify(comparisonRequest(profile, c.text)),
          });
          const data = await res.json();
          if (!res.ok)
            throw Error(
              data.error?.message || "Verifique as configurações do agente.",
            );
          completed.push(data);
          set((old) => ({ key, list: [...old.list, data] }));
        }
      if (job.signal.aborted) return;
      const save = await fetch(comparisonPath, {
        method: "POST",
        signal: job.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision,
          draft,
          suite,
          profiles: profiles.map((p) => ({
            id: p!.id,
            name: p!.name,
            model: p!.model,
          })),
          list: completed,
        }),
      });
      if (!save.ok)
        throw Error(
          "Teste concluído, mas não foi possível salvar o histórico.",
        );
      reload((v) => v + 1);
    } catch (e) {
      if (!job.signal.aborted)
        warn(e instanceof Error ? e.message : "Falha na comparação.");
    } finally {
      controller.current = null;
      run(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(suiteSchema.parse(suite), null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "casos-de-regressao.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <details
      open={open}
      className={box}
      onToggle={(event) => toggle(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        <FlaskConical className="mx-2 inline text-brand-text" size={18} />
        Comparação A/B e testes de regressão
      </summary>
      <p className={muted + " mt-3"}>
        Teste dois perfis isolados com as mesmas mensagens, sem horários, regras de
        distribuição ou ações reais. Cada caso começa sem histórico. Pedidos explícitos de atendimento humano são encaminhados pelas regras, sem gerar resposta ou nota. Use dados
        fictícios. Os resultados completos ficam salvos no histórico da empresa.
      </p>
      {team.agents.length < 2 ? (
        <p className="mt-3 rounded-xl bg-subtle p-3 text-sm">
          Adicione pelo menos dois agentes ao rascunho para comparar.
        </p>
      ) : (
        <>
          <fieldset disabled={busy} className="mt-4 grid min-w-0 gap-4">
            <div className={grid}>
              <Select
                label="Agente A"
                options={team.agents}
                value={a}
                set={left}
                blank="Escolha um perfil"
              />
              <Select
                label="Agente B"
                options={team.agents}
                value={b}
                set={right}
                blank="Escolha outro perfil"
              />
            </div>
            {a && a === b && (
              <p role="alert" className="text-sm text-danger-text">
                Escolha dois perfis diferentes.
              </p>
            )}
            <div className={row}>
              <Field label="Nota mínima de 0 a 100">
                <input
                  className={field}
                  type="number"
                  min={0}
                  max={100}
                  value={Number.isNaN(suite.minimum) ? "" : suite.minimum}
                  onChange={(e) =>
                    update({ ...suite, minimum: e.target.valueAsNumber })
                  }
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold focus-within:ring-2">
                  <Upload size={14} />
                  Importar casos
                  <input
                    type="file"
                    className="sr-only"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      try {
                        if (f.size > 50000) throw Error();
                        const input = suiteSchema.parse(
                          JSON.parse(await f.text()),
                        );
                        if (
                          !controller.current &&
                          (await askCrm({title:"Importar casos de teste?", message:"Substituir os casos atuais pelos do arquivo?", confirmLabel:"Substituir casos", tone:"warning"}))
                        ) {
                          update(input);
                          warn("");
                        }
                      } catch {
                        warn(
                          "Arquivo inválido. Use um JSON exportado com até cinco casos e 50 KB.",
                        );
                      }
                    }}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!suiteSchema.safeParse(suite).success}
                  onClick={download}
                >
                  <Download size={14} />
                  Exportar casos
                </Button>
              </div>
            </div>
            {suite.cases.map((c, i) => (
              <div
                key={i}
                className="grid min-w-0 gap-3 rounded-xl border bg-subtle p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,15rem)_auto] md:items-end"
              >
                <Field label={"Mensagem " + (i + 1)}>
                  <textarea
                    rows={2}
                    className={field}
                    maxLength={1000}
                    value={c.text}
                    onChange={(e) => edit(i, { text: e.target.value })}
                  />
                </Field>
                <Select
                  label={"Ação esperada " + (i + 1)}
                  options={entries(expectations)}
                  value={c.expected}
                  set={(value) =>
                    edit(i, { expected: value as typeof c.expected })
                  }
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={"Remover caso " + (i + 1)}
                  disabled={suite.cases.length === 1}
                  onClick={() =>
                    update({
                      ...suite,
                      cases: suite.cases.filter((_, j) => i !== j),
                    })
                  }
                >
                  <Trash2 size={15} />
                  <span className="md:hidden">Remover</span>
                </Button>
              </div>
            ))}
          </fieldset>
          <div className={row + " mt-4"}>
            <Button
              type="button"
              variant="outline"
              disabled={busy || suite.cases.length >= 5}
              onClick={() =>
                update({
                  ...suite,
                  cases: [...suite.cases, { text: "", expected: "any" }],
                })
              }
            >
              <Plus size={15} />
              Adicionar caso
            </Button>
            {busy ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  controller.current?.abort();
                  warn(
                    "Teste interrompido. Chamadas já iniciadas podem consumir créditos.",
                  );
                }}
              >
                Interromper teste
              </Button>
            ) : (
              <Button type="button" disabled={!valid} onClick={compare}>
                <Play size={15} />
                Comparar com IA
              </Button>
            )}
          </div>
          <p className={muted + " mt-2"} aria-live="polite">
            {list.length} de {count} casos processados · {list.filter(s => s.score != null).length} com nota. A avaliação automática é uma sugestão para revisão. As respostas e
            avaliações podem consumir créditos. Exporte os casos antes de sair
            para repetir o teste.
          </p>
          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
          {!!list.length && (
            <div className={grid + " mt-4"}>
              {profiles.map((profile, i) => {
                const runs = list
                  .filter((_, k) => k % 2 === i)
                  .map((sim, k) => ({
                    sim,
                    ...assessRun(sim, suite.cases[k]!.expected, suite.minimum),
                  }));
                return (
                  <section key={i} className="min-w-0 rounded-xl border p-3">
                    <div className={row}>
                      <b className="break-all">
                        {i ? "B" : "A"} · {profile?.name}
                      </b>
                      <span className={stamp}>
                        {runs.filter((t) => t.pass).length}/{runs.length}{" "}
                        aprovados
                      </span>
                    </div>
                    {runs.map(({ sim, pass, label }, j) => (
                      <article
                        key={j}
                        className="mt-3 grid gap-2 border-t pt-3 text-sm [overflow-wrap:anywhere]"
                      >
                        <div className={row}>
                          <b>
                            Caso {j + 1} ·{" "}
                            {sim.score == null
                              ? "Sem nota"
                              : sim.score + "/100"}
                          </b>
                          <span
                            className={
                              pass
                                ? stamp
                                : "rounded-lg bg-danger-tint px-2 py-1 text-xs font-semibold text-danger-text"
                            }
                          >
                            {label}
                          </span>
                        </div>
                        {sim.result && (
                          <>
                            <p>{sim.result.reply}</p>
                            <p className={muted}>
                              {sim.result.plan
                                ?.map((p) => expectations[p.action])
                                .join(" → ") ?? expectations[sim.result.action]}
                            </p>
                          </>
                        )}
                        {!sim.result && <p className={muted}>{sim.reason}</p>}
                        {sim.commercial && <CommercialEvidencePanel evidence={sim.commercial} />}
                        {sim.assessment && (
                          <p className="rounded-lg bg-subtle p-2 text-xs leading-5">
                            {sim.assessment}
                          </p>
                        )}
                      </article>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
      {open && (
        <ComparisonHistory
          key={epoch}
          restore={async (item) => {
            if (busy || controller.current) {
              warn("Aguarde o fim da comparação.");
              return;
            }
            if (
              !(await askCrm({title:"Usar esta comparação?", message:"Substituir os casos atuais e usar os perfis disponíveis no rascunho?", confirmLabel:"Substituir casos", tone:"warning"}))
            )
              return;
            update(item.suite);
            left(
              team.agents.some((a) => a.id === item.profiles[0].id)
                ? item.profiles[0].id
                : "",
            );
            right(
              team.agents.some((a) => a.id === item.profiles[1].id)
                ? item.profiles[1].id
                : "",
            );
            set({ key: "", list: [] });
            warn("");
          }}
        />
      )}
    </details>
  );
}

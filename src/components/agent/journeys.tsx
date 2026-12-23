"use client";
import { commercialPersona } from "@/lib/agent-expertise";
import { askCrm } from "@/components/ui/ask-crm";
import { useRef, useState, useEffect } from "react";
import {
  Route,
  ChevronDown,
  Plus,
  Trash2,
  Play,
  Sparkles,
  Download,
  Upload,
  TriangleAlert,
  CheckCircle2,
} from "lucide-react";
import { LeadPriority } from "./team-ui";
import { Button } from "@/components/ui/button";
import { type Team, type Directory, modes, tools } from "@/lib/agent-team";
import {
  characters,
  script,
  journeySchema,
  runJourney,
  simulateJourney,
  type Journey,
} from "@/lib/agent-journeys";
import { box, field, grid, muted, row, stamp, Field, Select } from "./team-ui";

type Props = { team: Team; options: Directory; timezone?: string };

function validRefs(j: Journey, { team, options }: Props) {
  return (
    (j.channel === "test" ||
      options.channels.some((c) => c.id === j.channel)) &&
    (!j.funnel || options.funnels.some((f) => f.id === j.funnel)) &&
    (!j.stage ||
      options.stages.some((s) => s.id === j.stage && s.funnel === j.funnel)) &&
    j.turns.every(
      (t) =>
        !t.expected ||
        t.expected === "human" ||
        team.agents.some((a) => a.id === t.expected),
    )
  );
}
export function Journeys({
  team,
  options,
  timezone = "America/Sao_Paulo",
}: Props) {
  const [open, toggle] = useState(true);
  const [preset, select] = useState("0");
  const [scenario, set] = useState<Journey>(() => ({
    ...script(0),
    channel: "test",
    date: new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone,
    }).format(new Date()),
    hour: 10,
    city: "",
    stage: "",
    funnel: "",
  }));
  const [report, show] = useState<{
    team: Team;
    steps: ReturnType<typeof runJourney>;
  }>();
  const [error, notify] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const [progress, track] = useState<number | null>(null);
  useEffect(() => {
    track(null);
    return () => active.current?.abort();
  }, [team]);
  async function start() {
    const j = validate();
    if (
      !j ||
      active.current ||
      !(await askCrm({title:"Testar jornada com IA?", message:"A jornada pode consumir créditos de classificação, resposta e avaliação. Os modelos recebem os dados do cenário e o contexto autorizado do agente. Iniciar o teste?", confirmLabel:"Testar com IA", tone:"success"}))
    )
      return;
    const controller = new AbortController();
    active.current = controller;
    let current = 0;
    track(0);
    show(undefined);
    try {
      const steps = await simulateJourney(
        team,
        j,
        async (config, scene, history) => {
          track(++current);
          const res = await fetch("/api/agent/team", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              op: "simulate",
              model: true,
              config,
              scene,
              history,
            }),
            signal: controller.signal,
          });
          const data = await res.json();
          if (!res.ok)
            throw Error(
              data.error?.message || "Não foi possível testar esta mensagem.",
            );
          return data;
        },
        controller.signal,
      );
      if (!controller.signal.aborted) show({ team, steps });
    } catch (err) {
      if (!controller.signal.aborted)
        notify(
          err instanceof Error ? err.message : "Falha ao testar a jornada.",
        );
    } finally {
      if (active.current === controller) {
        active.current = null;
        track(null);
      }
    }
  }
  function edit(values: Partial<Journey>) {
    active.current?.abort();
    set((old) => ({ ...old, ...values }));
    notify("");
    show(undefined);
  }
  function patch(index: number, values: Partial<Journey["turns"][number]>) {
    edit({
      turns: scenario.turns.map((t, i) =>
        index === i ? { ...t, ...values } : t,
      ),
    });
  }
  const optionsAgent = [...team.agents, { id: "human", name: "Equipe humana" }];
  function name(id: string) {
    return optionsAgent.find((a) => a.id === id)?.name ?? "Indisponível";
  }
  function validate() {
    const parsed = journeySchema.safeParse(scenario);
    if (!parsed.success) {
      notify(
        "Confira o personagem, a data, a hora de 0 a 23 e preencha todas as mensagens.",
      );
      return;
    }
    if (!validRefs(parsed.data, { team, options })) {
      notify("Confira os canais, agentes e etapas indisponíveis.");
      return;
    }
    notify("");
    return parsed.data;
  }
  function download() {
    const data = validate();
    if (!data) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "jornada-de-atendimento.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function upload(file: File) {
    try {
      if (file.size > 150000) throw Error();
      const data = journeySchema.parse(JSON.parse(await file.text()));
      select(String(characters.length - 1));
      edit(data);
      if (!validRefs(data, { team, options }))
        notify(
          "Roteiro importado. Revise os campos indisponíveis nesta equipe.",
        );
    } catch {
      notify("Use um roteiro JSON exportado pelo Laboratório, de até 150 KB.");
    }
  }
  const results = team === report?.team ? report.steps : null;
  const failures = results?.filter((r) => r.passed === false).length ?? 0;
  const warnings = results?.reduce((n, r) => n + r.warnings.length, 0) ?? 0;
  const reached = results?.filter((r) => r.target).length ?? 0;
  return (
    <section className={box}>
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl text-left"
        onClick={() => {
          active.current?.abort();
          toggle(!open);
        }}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
          <Route size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block">Jornadas de atendimento</strong>
          <span className={muted}>
            Teste transferências e conflitos de regras com um cliente fictício.
          </span>
        </span>
        <ChevronDown size={18} className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <div className="mt-4 grid min-w-0 gap-4 border-t pt-4">
          <div className={row}>
            <p className={muted}>
              No canal de teste, a central é simulada como ligada. A jornada considera as regras, transferências e o histórico autorizado. Simule as regras gratuitamente ou teste as respostas com os
              modelos dos perfis. O histórico acompanha a transferência quando o
              agente tem permissão. Use dados fictícios. Nenhuma ação é
              executada e nenhuma mensagem é enviada ao cliente.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="file"
                ref={input}
                hidden
                accept=".json"
                aria-label="Arquivo do roteiro"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file);
                  e.target.value = "";
                }}
              />
              <Button
                disabled={progress !== null}
                size="sm"
                variant="outline"
                onClick={() => input.current?.click()}
              >
                <Upload size={14} />
                Importar roteiro
              </Button>
              <Button size="sm" variant="outline" onClick={download}>
                <Download size={14} />
                Exportar roteiro
              </Button>
            </div>
          </div>
          <fieldset
            disabled={progress !== null}
            className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
          >
            <div className="grid min-w-0 gap-3 rounded-xl bg-subtle p-3">
              <h3 className="font-semibold">Cenário do cliente</h3>
              <div className={grid}>
                <Select
                  label="Roteiro inicial"
                  value={preset}
                  options={characters.map((c, i) => ({
                    id: String(i),
                    name: c.name,
                  }))}
                  set={(value) => {
                    select(value);
                    edit(script(Number(value),team));
                  }}
                />
                <Field label="Personagem">
                  <input
                    maxLength={80}
                    className={field}
                    value={scenario.persona}
                    onChange={(e) => edit({ persona: e.target.value })}
                  />
                </Field>
              </div>
              <p className={muted}>
                {scenario.persona===commercialPersona && <span className="mb-2 block text-brand-text">
                  Revise os destinos de pré-vendas, fechamento e agenda. {scenario.turns.some(t=>!t.expected) ? "Há destinos sem especialista definido. Selecione um perfil para validar cada passo." : "Teste o fluxo antes de publicar."} A simulação não reserva horários nem altera negociações.
                </span>}
                Trocar o roteiro inicial substitui as mensagens e os destinos
                esperados.
              </p>
              <Select
                label="Conexão da jornada"
                options={[
                  { id: "test", name: "Canal de teste" },
                  ...options.channels,
                ]}
                value={scenario.channel}
                set={(channel) => edit({ channel })}
              />
              <p className={muted}>
                {scenario.channel === "test"
                  ? "O canal de teste ativa as regras gerais do rascunho. Selecione uma conexão para testar suas regras específicas."
                  : !team.enabled
                    ? "Central desativada. A equipe humana recebe a conversa."
                    : modes[team.channels[scenario.channel] ?? "human"]}
              </p>
              <div className={grid}>
                <Select
                  label="Funil de vendas da jornada"
                  blank="Sem funil de vendas"
                  options={options.funnels}
                  value={scenario.funnel}
                  set={(funnel) => edit({ funnel, stage: "" })}
                />
                <Select
                  label="Etapa da jornada"
                  blank="Sem etapa"
                  options={options.stages.filter(
                    (s) => s.funnel === scenario.funnel,
                  )}
                  value={scenario.stage}
                  set={(stage) => edit({ stage })}
                />
                <Field label="Dia na empresa">
                  <input
                    type="date"
                    className={field}
                    value={scenario.date}
                    onChange={(e) => edit({ date: e.target.value })}
                  />
                </Field>
                <Field label="Hora na empresa">
                  <input
                    type="number"
                    min={0}
                    max={23}
                    className={field}
                    value={Number.isNaN(scenario.hour) ? "" : scenario.hour}
                    onChange={(e) =>
                      edit({ hour: e.currentTarget.valueAsNumber })
                    }
                  />
                </Field>
              </div>
              <LeadPriority
                value={scenario.leadPriority}
                change={(leadPriority) => edit({ leadPriority })}
              />
              <Field label="Cidade da jornada">
                <input
                  className={field}
                  maxLength={180}
                  value={scenario.city ?? ""}
                  placeholder="Qualquer cidade"
                  onChange={(e) => edit({ city: e.target.value })}
                />
              </Field>
            </div>
            <div className="grid min-w-0 gap-3">
              <div className={row}>
                <h3 className="min-w-0 break-words font-semibold">
                  Mensagens de {scenario.persona || "teste"}
                </h3>
                <span className={stamp}>{scenario.turns.length} de 12</span>
              </div>
              <p className={muted}>
                Cada mensagem parte do agente anterior, na mesma etapa e horário
                ({timezone}). O teste presume aprovações e termina quando a
                equipe humana assume.
              </p>
              {scenario.turns.map((t, i) => (
                <div
                  key={i}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto]"
                >
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <Field label={"Mensagem " + (i + 1)}>
                      <input
                        className={field}
                        value={t.text}
                        maxLength={1000}
                        onChange={(e) => patch(i, { text: e.target.value })}
                      />
                    </Field>
                  </div>
                  <Select
                    label={"Destino esperado " + (i + 1)}
                    blank="Apenas observar"
                    options={optionsAgent}
                    value={t.expected}
                    set={(expected) => patch(i, { expected })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="justify-self-end text-text-2"
                    aria-label={"Remover mensagem " + (i + 1)}
                    disabled={scenario.turns.length === 1}
                    onClick={() =>
                      edit({ turns: scenario.turns.filter((_, n) => n !== i) })
                    }
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
                <Button
                  variant="outline"
                  disabled={scenario.turns.length >= 12}
                  onClick={() =>
                    edit({
                      turns: [...scenario.turns, { expected: "", text: "" }],
                    })
                  }
                >
                  <Plus size={15} />
                  Adicionar mensagem
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    const j = validate();
                    if (j) show({ team, steps: runJourney(team, j) });
                  }}
                >
                  <Play size={15} />
                  Simular jornada
                </Button>
                <Button onClick={start}>
                  <Sparkles size={15} />
                  Testar com IA
                </Button>
              </div>
            </div>
          </fieldset>
          {progress !== null && (
            <div className={row} role="status">
              <span className={muted}>
                Testando mensagem {progress} de {scenario.turns.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => active.current?.abort()}
              >
                Interromper teste
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="text-danger-text">
              {error}
            </p>
          )}
          {report && !results && (
            <p className={muted}>
              A equipe mudou. Execute a jornada novamente.
            </p>
          )}
          {results && (
            <div
              role="status"
              className="grid min-w-0 gap-3 border-t pt-4 [overflow-wrap:anywhere]"
            >
              <div className={row}>
                <h3 className="min-w-0 break-words font-bold">
                  Percurso de {scenario.persona}
                </h3>
                <div className="flex flex-wrap gap-2">
                  <span className={stamp}>
                    Testadas · {reached}/{results.length}
                  </span>
                  <span className={stamp}>
                    Acertos · {results.filter((r) => r.passed === true).length}
                  </span>
                  <span
                    className={
                      failures
                        ? "rounded-lg bg-danger-tint px-2 py-1 text-xs font-semibold text-danger-text"
                        : stamp
                    }
                  >
                    Divergências · {failures}
                  </span>
                  <span
                    className={
                      warnings
                        ? "rounded-lg bg-warning-tint px-2 py-1 text-xs font-semibold text-warning-text"
                        : stamp
                    }
                  >
                    Alertas · {warnings}
                  </span>
                </div>
              </div>
              <p className={muted}>
                {results.filter(r => r.passed !== null).length} de {reached} etapas percorridas com destino esperado.
                {" "}“Apenas observar” mostra a rota sem validar o destino.
              </p>
              <ol className="divide-y">
                {results.map((r, i) => (
                  <li key={i} className="flex min-w-0 items-start gap-3 py-3">
                    <span className={stamp}>{i + 1}</span>
                    <div className="min-w-0 flex-1 break-words">
                      <div className={row}>
                        <strong>
                          {r.target ? name(r.target) : "Não testada"}
                        </strong>
                        {r.passed === true ? (
                          <span className={stamp}>
                            <CheckCircle2 size={14} />
                            Destino correto
                          </span>
                        ) : (
                          r.expected && (
                            <span
                              className={r.target ? "text-danger-text" : muted}
                            >
                              Esperado · {name(r.expected)}
                            </span>
                          )
                        )}
                      </div>
                      <p>{r.text}</p>
                      <p className={muted}>
                        {r.reason}
                        {r.review ? " · Exige revisão" : ""}
                      </p>
                      {r.simulation?.result && (
                        <div className="mt-2 grid gap-2 rounded-xl border bg-subtle p-3">
                          <div className={row}>
                            <strong className="text-sm">
                              {name(r.simulation.agent ?? "")}
                            </strong>
                            <span className={muted}>
                              {r.simulation.modelLabel ||
                                team.agents.find(
                                  (a) => a.id === r.simulation?.agent,
                                )?.model ||
                                "Modelo padrão"}
                              {r.simulation.score != null
                                ? " · Nota " + r.simulation.score
                                : ""}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap">
                            {r.simulation.result.reply}
                          </p>
                          <div className="grid gap-1 border-t pt-2 text-xs font-medium">
                            {(
                              r.simulation.result.plan ?? [r.simulation.result]
                            ).map(({ action, detail }, i) => (
                              <span key={i}>
                                {action === "none"
                                  ? "Somente resposta"
                                  : action === "human"
                                    ? "Transferência humana"
                                    : "Simulação · " + tools[action]}
                                {action !== "none" && detail
                                  ? " · " + detail
                                  : ""}
                              </span>
                            ))}
                          </div>
                          {!!r.simulation.steps?.length && (
                            <p className={muted}>
                              {r.simulation.steps.join(" › ")}
                            </p>
                          )}
                        </div>
                      )}
                      {r.warnings.map((w) => (
                        <div
                          key={w}
                          className="mt-2 flex gap-2 rounded-lg bg-warning-tint p-2 text-xs text-warning-text"
                        >
                          <TriangleAlert size={14} className="shrink-0" />
                          {w}
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

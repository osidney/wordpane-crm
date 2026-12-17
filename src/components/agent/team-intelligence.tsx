"use client";
import { useState } from "react";
import { Sparkles, FlaskConical, ChartColumn, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Team, type Directory, tools, modes } from "@/lib/agent-team";
import {
  coordinator,
  specialists,
  blueprintSchema,
  buildBlueprint,
  groupScope,
  simulatePath,
  groupTotals,
  sharedMembers,
  type Blueprint,
  type Group,
  type Indicator,
} from "@/lib/team-intelligence";
import { Field, Select, field, box, muted, row, stamp } from "./team-ui";
import { verticalCatalog } from "@/lib/verticals";
import { Portrait } from "./portrait";

type Props = {
  team: Team;
  options: Directory;
  change: (next: Team) => void;
  metrics: Indicator[];
};
const money = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 6,
  });
function Designer({
  team,
  change,
  options,
  onCreated,
}: Omit<Props, "metrics"> & {
  onCreated: (id: string, script: string) => void;
}) {
  const [brief, setBrief] = useState(""),
    [plan, setPlan] = useState<Blueprint>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function suggest() {
    setBusy(true);
    setError("");
    setPlan(undefined);
    try {
      const response = await fetch("/api/agent/team-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief }),
      });
      const data = await response.json();
      if (!response.ok)
        return setError(
          data?.error?.message || "Não foi possível montar a equipe.",
        );
      setPlan(blueprintSchema.parse(data));
    } catch {
      setError("Não foi possível obter uma sugestão válida. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  function apply() {
    if (!plan) return;
    try {
      const { draft, group } = buildBlueprint(team, options, plan);
      change(draft);
      onCreated(group.id, plan.examples.join("\n"));
      setPlan(undefined);
      setBrief("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revise a sugestão.");
    }
  }
  return (
    <section className={box + " grid gap-4"}>
      <div className={row}>
        <h3 className="inline-flex items-center gap-2 font-bold">
          <Sparkles size={18} className="text-brand-text" />
          Criar equipe com IA
        </h3>
        <span className={stamp}>Somente laboratório</span>
      </div>
      <Field label="Como a empresa atende os clientes?">
        <textarea
          value={brief}
          disabled={busy}
          onChange={(e) => {
            setBrief(e.target.value);
            setPlan(undefined);
            setError("");
          }}
          maxLength={1500}
          rows={3}
          className={field}
          placeholder="Ex. Somos uma imobiliária e precisamos qualificar compradores e agendar visitas com um corretor."
        />
      </Field>
      <div className={row}>
        <p className={muted + " max-w-lg"}>
          Descreva o negócio em pelo menos 15 caracteres, sem dados pessoais. A
          descrição vai ao provedor de IA e pode consumir créditos.
        </p>
        <Button disabled={busy || brief.trim().length < 15} onClick={suggest}>
          <Sparkles size={15} />
          {busy
            ? "Planejando…"
            : plan
              ? "Gerar outra sugestão"
              : "Sugerir equipe"}
        </Button>
      </div>
      {plan && (
        <div className="grid gap-4 border-t pt-4">
          <Field label="Nome da equipe">
            <input
              className={field}
              maxLength={80}
              value={plan.name}
              onChange={(e) => setPlan({ ...plan, name: e.target.value })}
            />
          </Field>
          <p className="text-sm">{plan.goal}</p>
          {[
            coordinator,
            ...plan.specialists.map((item) =>
              specialists.find((t) => t.slug === item.slug)!,
            ),
          ].map((t, i) => (
            <div
              key={t.slug}
              className="flex min-w-0 items-start gap-3 rounded-xl border p-3"
            >
              <Portrait
                className="size-10 rounded-full"
                policy={t.agent.policy}
              />
              <div className="min-w-0 flex-1 break-words">
                <strong className="text-sm">
                  {t.agent.name} · {t.agent.role}
                </strong>
                <p className={muted}>
                  {i === 0
                    ? "Coordena a entrada quando não há intenção específica."
                    : plan.specialists[i - 1]!.reason}
                </p>
                {i > 0 && (
                  <Field label="Expressões de entrada, separadas por vírgula">
                    <input
                      className={field}
                      maxLength={120}
                      value={plan.specialists[i - 1]?.keywords ?? ""}
                      onChange={(e) =>
                        setPlan({
                          ...plan,
                          specialists: plan.specialists.map((a, j) =>
                            i - 1 === j
                              ? { ...a, keywords: e.target.value }
                              : a,
                          ),
                        })
                      }
                    />
                  </Field>
                )}
                <p className={muted + " mt-1"}>
                  {t.module && (
                    <span className="block">
                      Módulo sugerido · {verticalCatalog[t.module].name}
                    </span>
                  )}
                  Permissões ·{" "}
                  {t.agent.permissions.map((p) => tools[p]).join(" · ")}
                </p>
              </div>
            </div>
          ))}
          <p className={muted}>
            A sugestão usa perfis da biblioteca. Cada especialista pode
            encaminhar aos demais com aprovação e pedir apoio humano. Nenhum
            canal real é ativado. Revise as regras e os módulos antes de
            publicar.
          </p>
          <p className={muted}>
            Mensagens para teste · {plan.examples.join(" → ")}
          </p>
          <div className={row}>
            <Button
              variant="outline"
              onClick={() => {
                setPlan(undefined);
                setError("");
              }}
            >
              Descartar sugestão
            </Button>
            <Button
              onClick={apply}
              disabled={!blueprintSchema.safeParse(plan).success}
            >
              Adicionar ao rascunho <ArrowRight size={15} />
            </Button>
          </div>
          {!blueprintSchema.safeParse(plan).success && (
            <p role="alert">
              Confira o nome e as expressões. Cada termo precisa ter ao menos
              duas letras.
            </p>
          )}
        </div>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Lab({
  team,
  options,
  group,
  script,
}: {
  team: Team;
  options: Directory;
  group: Group;
  script: string;
}) {
  const [texts, write] = useState(script),
    [channel, pick] = useState("test"),
    [funnel, select] = useState(""),
    [stage, setStage] = useState(""),
    [hour, time] = useState(10),
    [result, show] = useState<ReturnType<typeof simulatePath>>();
  const [whole, all] = useState(false);
  const lines = texts
    .split("\n")
    .map((v) => v.trim())
    .filter(Boolean);
  const scope = whole ? team : groupScope(team, group);
  return (
    <section
      className={box + " grid gap-3"}
      onChangeCapture={() => show(undefined)}
    >
      <h3 className="inline-flex items-center gap-2 font-bold">
        <FlaskConical size={18} className="text-brand-text" />
        Percurso da conversa
      </h3>
      <p className={muted}>
        Simulação local por regras e palavras-chave, sem IA, envios ou ações.
        Não certifica a publicação. O percurso para se não houver destino ou se
        houver risco de ciclo.
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={whole}
          onChange={(e) => all(e.target.checked)}
        />
        Usar o roteamento completo do rascunho
      </label>
      <p className={muted}>
        {whole
          ? "Considera todas as equipes e o estado atual da central."
          : "Isola as regras desta equipe com a central simulada e o canal de teste em Automático."}{" "}
        ·{" "}
        {scope.enabled
          ? modes[scope.channels[channel] ?? "human"]
          : "Central desativada"}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Canal"
          options={[
            { id: "test", name: "Somente laboratório" },
            ...options.channels,
          ]}
          value={channel}
          set={pick}
        />
        <Field label="Hora local">
          <input
            className={field}
            type="number"
            min={0}
            max={23}
            value={Number.isNaN(hour) ? "" : hour}
            onChange={(e) => time(e.target.valueAsNumber)}
          />
        </Field>
        <Select
          label="Funil de vendas"
          options={options.funnels}
          value={funnel}
          blank="Sem funil"
          set={(s) => {
            select(s);
            setStage("");
          }}
        />
        <Select
          label="Etapa"
          options={options.stages.filter((s) => s.funnel === funnel)}
          value={stage}
          blank="Sem etapa"
          set={setStage}
        />
      </div>
      <Field label="Até 12 mensagens do cliente, uma por linha">
        <textarea
          className={field}
          value={texts}
          onChange={(e) => write(e.target.value)}
          maxLength={4000}
          rows={4}
          placeholder="Olá!&#10;Quero um orçamento&#10;Quero um atendente"
        />
      </Field>
      <Button
        variant="outline"
        className="justify-self-end"
        disabled={
          !lines.length ||
          lines.length > 12 ||
          !Number.isInteger(hour) ||
          hour < 0 ||
          hour > 23
        }
        onClick={() =>
          show(simulatePath(scope, { channel, stage, funnel, hour }, lines))
        }
      >
        Simular percurso
      </Button>
      <ol className="grid gap-2" aria-live="polite">
        {result?.map(({ decision: d, text, loop }, index) => (
          <li
            className="min-w-0 break-words rounded-xl border p-3 text-sm"
            key={index}
          >
            <strong>
              {index + 1} ·{" "}
              {loop
                ? "Ciclo evitado"
                : (d.agent?.name ??
                  (d.requestedHuman ||
                  d.link?.target === "human" ||
                  d.graphRun?.agent === "human"
                    ? "Equipe humana"
                    : "Sem agente de IA"))}
            </strong>
            <p>{text}</p>
            <p className={muted}>
              {d.reason}
              {d.graphRun && " · " + d.graphRun.path.join(" → ")}
              {d.link?.mode === "review" && " · Requer aprovação"}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Metrics({
  team,
  group,
  metrics,
}: {
  team: Team;
  group: Group;
  metrics: Indicator[];
}) {
  const totals = groupTotals(group, metrics, team.groups ?? []);
  const shared = sharedMembers(group, team.groups ?? []);
  return (
    <section className={box + " grid gap-3"}>
      <div className={row}>
        <h3 className="inline-flex items-center gap-2 font-bold">
          <ChartColumn size={18} className="text-brand-text" />
          Resultados dos integrantes
        </h3>
        <span className={stamp}>Últimos 30 dias</span>
      </div>
      <p className={muted}>
        Soma dos integrantes exclusivos atuais em todos os canais, inclusive
        antes de entrar na equipe. Trocas contam respostas enviadas após outro
        agente identificado. Destino humano conta decisões atribuídas, sem
        confirmar que uma pessoa assumiu. Integrantes compartilhados aparecem
        apenas no detalhamento individual. Os agendamentos são de conversas com
        reserva posterior ao atendimento.
      </p>
      {!metrics.some((m) => group.agents.includes(m.agent)) ? (
        <p className="rounded-xl border border-dashed p-4 text-sm">
          Sem atividade registrada para estes integrantes no período.
        </p>
      ) : (
        <>
          {!metrics.some(
            (m) => group.agents.includes(m.agent) && !shared.has(m.agent),
          ) ? (
            <p className={muted}>Nenhuma operação exclusiva para totalizar.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {Object.entries({
                Envios: totals.sent,
                Qualificações: totals.qualified,
                Propostas: totals.proposals,
                "Trocas de agente": totals.received,
                Ganhos: totals.won,
                "Destino humano": totals.human,
                Pendências: totals.pending,
                Falhas: totals.failed,
                "Custo apurado": money(totals.cost),
                "Sem preço": totals.unpriced,
              }).map(([label, value]) => (
                <div
                  className={
                    "rounded-xl border p-3 " +
                    (label === "Sem preço" && value
                      ? "bg-warning-tint text-warning-text"
                      : "")
                  }
                  key={label}
                >
                  <p className="text-xs">{label}</p>
                  <strong className="break-words">{value}</strong>
                </div>
              ))}
            </div>
          )}
          {totals.unpriced > 0 && (
            <p className="text-xs text-warning-text">
              Custo parcial. Há operações sem preço.
            </p>
          )}
          {group.agents.map((id) => {
            const a = team.agents.find((a) => a.id === id),
              m = metrics.find((m) => m.agent === id);
            return (
              <details className="rounded-xl border p-3 text-sm" key={id}>
                <summary className="cursor-pointer font-semibold">
                  {a?.name}
                  {shared.has(id) ? " · Compartilhado" : ""} ·{" "}
                  {m ? m.threads + " conversas" : "Sem atividade"}
                </summary>
                {m && (
                  <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                    {Object.entries({
                      Envios: m.sent,
                      "Destino humano": m.human,
                      Qualificações: m.qualified,
                      Propostas: m.proposals ?? 0,
                      "Trocas de agente": m.received ?? 0,
                      "Com reserva": m.booked,
                      Ganhos: m.won,
                      Falhas: m.failed,
                      "Tempo médio de envio":
                        m.seconds != null ? m.seconds + " s" : "—",
                      "Satisfação média": m.satisfaction ?? "—",
                      "Conversas encerradas": m.closed,
                      "Custo por conversa":
                        m.threads && !m.unpriced
                          ? money(Number(m.cost) / m.threads)
                          : m.unpriced
                            ? "Preço pendente"
                            : "—",
                    }).map(([label, value]) => (
                      <div key={label}>
                        <dt className={muted}>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}

export function TeamIntelligence({ team, options, change, metrics }: Props) {
  const [active, setActive] = useState(""),
    [example, record] = useState({ id: "", script: "" });
  const groups = team.groups ?? [];
  const group = groups.find((g) => g.id === active) ?? groups[0];
  return (
    <div className="grid min-w-0 gap-4">
      <Designer
        team={team}
        options={options}
        change={change}
        onCreated={(id, script) => {
          setActive(id);
          record({ id, script });
        }}
      />
      {group ? (
        <>
          <div className={box}>
            <Select
              label="Equipe para análise"
              value={group.id}
              options={groups}
              set={setActive}
            />
            <p className={muted + " mt-2"}>{group.goal}</p>
          </div>
          <Lab
            key={group.id}
            team={team}
            options={options}
            group={group}
            script={group.id === example.id ? example.script : ""}
          />
          <Metrics team={team} group={group} metrics={metrics} />
        </>
      ) : (
        <p className={box + " text-sm"}>
          Crie uma equipe para simular percursos e acompanhar os resultados dos
          integrantes.
        </p>
      )}
    </div>
  );
}

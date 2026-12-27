"use client";
import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import {
  LayoutDashboard,
  Target,
  ShieldCheck,
  ChartColumn,
  BrainCircuit,
  Plus,
  Pause,
  Play,
  Users,
  Activity,
  Sparkles,
  CheckCheck,
  ClipboardCheck,
  ArrowRight,
  RefreshCw,
  Pencil,
  Undo2,
  LockKeyhole,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { MetricGrid, Metric } from "@/components/ui/metric";
import {
  missionActions,
  missionAreas,
  missionModes,
  missionTeams,
  missionPlan,
  missionPermission,
  type MissionState,
  type MissionDecision,
  type MissionCommand,
  type Mission,
  type MissionPlan,
} from "@/lib/ai-missions";
import { MissionIntelligence } from "./mission-intelligence";
import { MissionRadar } from "./mission-radar";
import { MissionPlanner } from "./mission-planner";
import s from "./mission-center.module.css";

const tabs = [
  ["inicio", "Visão geral", LayoutDashboard],
  ["missoes", "Missões", Target],
  ["decisoes", "Decisões", ClipboardCheck],
  ["autonomia", "Autonomia", ShieldCheck],
  ["resultados", "Resultados", ChartColumn],
  ["inteligencia", "Inteligência", BrainCircuit],
] as const;
const modes = { observe: "Observador", copilot: "Copiloto", auto: "Autônomo" };
const guidance = {
  observe: "Apenas identifica oportunidades para análise.",
  copilot: "Cada ação permitida precisa de aprovação.",
  auto: "Executa somente ações liberadas como automáticas.",
};
const states = {
  pending: "Aguardando aprovação",
  observed: "Observada",
  blocked: "Bloqueada",
  undone: "Desfeita",
  done: "Executada",
  dismissed: "Recusada",
  auto: "Automática",
};
const money = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
function ReplyDraft({
  area,
  decision,
}: {
  area?: MissionPlan["area"];
  decision: MissionDecision;
}) {
  const late = /sla|venceu|atrasado/i.test(
    decision.title + " " + decision.detail,
  );
  const suggestion =
    area === "sales"
      ? decision.action === "stage"
        ? "Olá! Agradeço pelo aceite da proposta. Podemos combinar o melhor horário para alinhar os próximos passos?"
        : late
          ? "Olá! Desculpe a demora no retorno. Podemos retomar nossa conversa? Gostaria de saber se ficou alguma dúvida sobre a proposta."
          : "Olá! Como está a avaliação da nossa proposta? Há algum ponto que você gostaria de revisar comigo?"
      : area === "support"
        ? late
          ? "Olá! Desculpe a demora no atendimento. Vou conferir o histórico da sua solicitação. Houve alguma mudança desde o seu último contato?"
          : "Olá! Vou acompanhar seu atendimento. Antes de seguirmos, existe alguma informação nova sobre a solicitação?"
        : area === "relationship"
          ? "Olá! Desculpe pela espera. Ainda precisa de ajuda com a sua solicitação? Quero garantir que tudo tenha sido resolvido."
          : "";
  const [text, setText] = useState(suggestion);
  const [message, setMessage] = useState("");
  if (!suggestion) return null;
  return (
    <div className={s.form}>
      <label>
        Rascunho de resposta
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMessage("");
          }}
          rows={4}
        />
      </label>
      <small>
        Revise o histórico no registro de origem. Aprovar a ação interna não
        envia esta resposta.
      </small>
      <div className={s.line}>
        <Button
          size="sm"
          variant="outline"
          disabled={!text.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setMessage("Rascunho copiado.");
            } catch {
              setMessage("Selecione e copie o texto manualmente.");
            }
          }}
        >
          Copiar rascunho
        </Button>
        <small role="status">{message}</small>
      </div>
    </div>
  );
}
function defaults(goal = "", area: MissionPlan["area"] = "sales"): MissionPlan {
  return {
    area,
    goal,
    mode: "observe",
    limit: 5,
    target: 20,
    budget: 0,
    deadline: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    from: 8,
    until: 18,
    permissions: {
      task: "ask",
      priority: "ask",
      stage: "ask",
      assign: "ask",
      followup: "ask",
    },
  };
}
function Portrait({ name }: { name: string }) {
  const key = name.split(" ")[0]?.toLowerCase() ?? "";
  const known = [
    "atlas",
    ...Object.values(missionTeams)
      .flat()
      .map((n) => n.toLowerCase()),
  ].includes(key);
  return (
    <span
      className={s.portrait}
      title={name}
      aria-hidden
      style={
        known
          ? { backgroundImage: `url(/agent-portraits/${key}.webp)` }
          : undefined
      }
    >
      {!known && name.slice(0, 1)}
    </span>
  );
}
function Trend({ events }: { events: MissionDecision[] }) {
  const daily = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - 6 + i);
    return events.filter(
      (e) => new Date(e.created).toDateString() === day.toDateString(),
    ).length;
  });
  if (!daily.some(Boolean)) return null;
  const max = Math.max(...daily, 1);
  return (
    <div className={s.trend}>
      <strong>Decisões em 7 dias · {daily.reduce((a, b) => a + b, 0)}</strong>
      <svg
        viewBox="0 0 250 52"
        role="img"
        aria-label={"Decisões por dia até hoje, " + daily.join(", ")}
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          points={daily
            .map((n, i) => `${5 + i * 40},${47 - (42 * n) / max}`)
            .join(" ")}
        />
        {daily.map((n, i) => (
          <circle
            fill="currentColor"
            key={i}
            cx={5 + i * 40}
            cy={47 - (42 * n) / max}
            r="3"
          >
            <title>{n} decisões</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
type Confirmation = { title: string; body: string; command: MissionCommand };
export function MissionCenter({ initialTab }: { initialTab?: string } = {}) {
  const [tab, setTab] = useState<string>(
    tabs.find(([id]) => id === initialTab)?.[0] ?? "inicio",
  );
  const [data, setData] = useState<MissionState>();
  const [draft, change] = useState(defaults);
  const [editing, setEditing] = useState<Mission>();
  const [preview, setPreview] = useState<MissionDecision[]>();
  const [confirmation, confirm] = useState<Confirmation>();
  const [selected, select] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [filter, setFilter] = useState("");
  const [count, setCount] = useState(8);
  const [pendingCount, setPendingCount] = useState(12);
  const draftRevision = useRef(0);
  function setDraft(plan: MissionPlan) {
    draftRevision.current++;
    change(plan);
    setPreview(undefined);
    setError("");
    setNotice("");
  }
  function go(next: string) {
    setTab(next);
    document
      .getElementById("mission-nav")
      ?.scrollIntoView({ block: "nearest" });
    setNotice("");
    if (data) setError("");
  }
  function start(goal = "", area?: MissionPlan["area"]) {
    setEditing(undefined);
    setDraft(defaults(goal, area));
    go("missoes");
  }
  function edit(m: Mission) {
    const {
      goal,
      scope,
      area,
      mode,
      limit,
      target,
      budget,
      deadline,
      from,
      until,
      permissions,
    } = m;
    setEditing(m);
    setDraft({
      goal,
      scope,
      area,
      mode,
      limit,
      target,
      budget,
      deadline,
      from,
      until,
      permissions,
    });
  }
  async function run(command: MissionCommand) {
    if (lock.current) return;
    const requestedRevision = draftRevision.current;
    lock.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const load = command.op === "load";
      const response = await fetch(
        "/api/agent/missions",
        load
          ? { cache: "no-store" }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(command),
            },
      );
      const state = await response.json();
      if (!response.ok || !Array.isArray(state?.missions))
        throw new Error(
          state?.error?.message ||
            (typeof state?.error === "string"
              ? state.error
              : "Não foi possível carregar as missões."),
        );
      setData(state);
      if (command.op === "preview") {
        if (requestedRevision === draftRevision.current)
          setPreview(state.preview ?? []);
      } else if (command.op === "create" || command.op === "update") {
        setTab("inicio");
        setEditing(undefined);
        change(defaults());
        setPreview(undefined);
        setNotice("Missão salva. Acompanhe as próximas decisões na central.");
      } else if (!load) {
        setNotice(
          command.op === "scan"
            ? "Verificação concluída. Confira o histórico em Resultados."
            : "Alteração registrada.",
        );
        setPreview(undefined);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível concluir a operação.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
      confirm(undefined);
    }
  }
  useEffect(() => {
    if (initialTab === "missoes" && new URLSearchParams(window.location.search).get("area")==="ads") {
      change(defaults("Monitorar falhas de sincronização, gastos sem cliques e pausas de campanhas", "ads"));
    }
    void run({ op: "load" });
  }, [initialTab]);
  useEffect(() => {
    if (error) document.getElementById("mission-error")?.focus();
  }, [error]);
  const missions = data?.missions ?? [],
    events = [...(data?.decisions ?? [])].sort(
      (a, b) => Date.parse(b.created) - Date.parse(a.created),
    );
  const pending = events.filter((d) => d.state === "pending");
  const current = pending.find((d) => d.id === selected) ?? pending[0];
  const active = missions.filter((m) => m.active);
  const done = events.filter((d) => d.state === "done");
  const attention = missions
    .map((m) => {
      const items = events.filter((e) => e.missionId === m.id);
      const blocked = items.filter((e) => e.state === "blocked").length;
      const waiting = items.filter((e) => e.state === "pending").length;
      return { m, blocked, waiting };
    })
    .sort(
      (a, b) =>
        b.blocked - a.blocked ||
        b.waiting - a.waiting ||
        b.m.completed - a.m.completed,
    )[0];
  const history = events.filter((d) => !filter || filter === d.state);
  const team = missionTeams[draft.area];
  function summarize(plan: MissionPlan) {
    const automatic = (
      Object.keys(plan.permissions) as Array<keyof MissionPlan["permissions"]>
    )
      .filter((action) => missionPermission(plan, action) === "auto")
      .map((action) => missionActions[action]);
    return [
      plan.goal,
      missionAreas[plan.area],
      plan.scope && "Filtro “" + plan.scope + "”",
      modes[plan.mode],
      guidance[plan.mode],
      plan.mode === "auto" &&
        (automatic.length
          ? "Ações automáticas — " + automatic.join(", ")
          : "Nenhuma ação automática liberada."),
      "Até " +
        plan.limit +
        " ações por dia, das " +
        plan.from +
        "h às " +
        plan.until +
        "h.",
      data?.paused && "A central continua pausada.",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function submit(simulate: boolean) {
    if (!missionPlan.safeParse(draft).success) {
      setError(
        "Confira o objetivo (mínimo de 3 caracteres), o prazo, os limites e o intervalo de horas.",
      );
      return;
    }
    if (simulate) {
      void run({ op: "preview", plan: draft });
      return;
    }
    confirm({
      title: editing ? "Salvar alterações?" : "Criar missão?",
      body:
        summarize(draft) +
        (editing && pending.some((d) => d.missionId === editing.id)
          ? " Ao salvar, as decisões pendentes desta missão serão dispensadas."
          : ""),
      command: editing
        ? {
            op: "update",
            id: editing.id,
            revision: editing.revision,
            plan: draft,
          }
        : { op: "create", plan: draft },
    });
  }
  const metrics = (
    <>
      <MetricGrid>
        <Metric
          icon={Target}
          label="Missões ativas"
          value={active.length}
          tone="brand"
        />
        <Metric
          icon={CheckCheck}
          label="Ações executadas"
          value={done.length}
          tone="blue"
        />
        <Metric
          icon={ClipboardCheck}
          label="Decisões pendentes"
          value={pending.length}
          tone="amber"
        />
        <Metric
          icon={LockKeyhole}
          label="Ações bloqueadas"
          value={events.filter((d) => d.state === "blocked").length}
          tone="teal"
        />
      </MetricGrid>
      {events.length >= 300 && (
        <small>
          Os totais de decisões e ações consideram até 300 registros,
          priorizando aprovações pendentes.
        </small>
      )}
    </>
  );
  function activity(d: MissionDecision) {
    return (
      <div className={s.row} key={d.id}>
        <Portrait name={d.agent} />
        <div className={s.grow}>
          <b>{d.agent}</b> · {date(d.created)}
          <p>{d.title}</p>
          <small>
            {missionActions[d.action]} ·{" "}
            {d.missionId
              ? states[d.state]
              : states[missionPermission(draft, d.action)]}
          </small>
          {(tab === "resultados" || !d.missionId) && (
            <details>
              <summary>Ver detalhes</summary>
              <p>{d.detail}</p>
              <p>{d.reason}</p>
              {d.missionId && (
                <ReplyDraft
                  decision={d}
                  area={missions.find((m) => m.id === d.missionId)?.area}
                />
              )}
              {record(d)}
            </details>
          )}
        </div>
        {d.state === "done" && d.reversible && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              confirm({
                title: "Desfazer ação?",
                body: d.title,
                command: { op: "undo", id: d.id },
              })
            }
          >
            <Undo2 size={14} />
            Desfazer
          </Button>
        )}
      </div>
    );
  }
  function record(d: MissionDecision) {
    return /^\/(?![\/\\])/.test(d.href) ? (
      <Link className={s.link} href={d.href}>
        Abrir registro →
      </Link>
    ) : null;
  }

  const selectedMission = (
    <label>
      Missão
      <select
        value={editing?.id ?? ""}
        onChange={(e) => {
          const m = missions.find((m) => m.id === e.target.value);
          if (m) edit(m);
          else {
            setEditing(undefined);
            setDraft(defaults());
          }
        }}
      >
        <option value="">Nova missão</option>
        {missions.map((m) => (
          <option key={m.id} value={m.id}>
            {m.goal}
          </option>
        ))}
      </select>
    </label>
  );
  const modePicker = (
    <div className={s.stack}>
      <b>Nível de autonomia</b>
      <div className={s.segment}>
        {missionModes.map((mode) => (
          <button
            key={mode}
            aria-pressed={mode === draft.mode}
            onClick={() => setDraft({ ...draft, mode })}
          >
            {modes[mode]}
          </button>
        ))}
      </div>
      <small>{guidance[draft.mode]}</small>
      {draft.mode === "auto" && (
        <small className={s.notice}>
          Os limites da empresa e as autorizações dos gestores também se
          aplicam.{" "}
          <Link className={s.link} href="/agent/autonomia">
            Ver autonomia geral
          </Link>{" "}
          ·{" "}
          <Link className={s.link} href="/agent/gestao">
            Ver gestores
          </Link>
        </small>
      )}
    </div>
  );
  function numberField(
    name: "target" | "limit" | "budget" | "from" | "until",
    label: string,
    min: number,
    max: number,
  ) {
    const factor = name === "budget" ? 100 : 1;
    return (
      <label>
        {label}
        <input
          type="number"
          step={1 / factor}
          min={min}
          max={max}
          value={Number.isNaN(draft[name]) ? "" : draft[name] / factor}
          onChange={(e) =>
            setDraft({
              ...draft,
              [name]:
                factor === 1
                  ? e.target.valueAsNumber
                  : Math.round(e.target.valueAsNumber * factor),
            })
          }
        />
      </label>
    );
  }
  const footer = (
    <div className={s.line}>
      <Button variant="outline" disabled={busy} onClick={() => submit(true)}>
        <Play size={15} />
        Simular missão
      </Button>
      <Button disabled={busy} onClick={() => submit(false)}>
        {editing ? "Salvar alterações" : "Criar missão"}
        <ArrowRight size={15} />
      </Button>
    </div>
  );
  const simulation = preview && (
    <Card className="p-5">
      <h2>
        <Activity />
        Simulação · {preview.length}
      </h2>
      <small>Nenhum registro foi alterado.</small>
      {preview.length === 0 && (
        <p className={s.empty}>
          Nenhuma oportunidade identificada nesta análise.
        </p>
      )}
      {preview.map(activity)}
    </Card>
  );
  const scan = (
    <Button
      variant="outline"
      size="sm"
      disabled={busy || data?.paused || !active.length}
      onClick={() =>
        confirm({
          title: "Verificar missões agora?",
          body: "As missões ativas poderão executar as ações automáticas autorizadas nos respectivos limites.",
          command: { op: "scan" },
        })
      }
    >
      <RefreshCw size={14} />
      Verificar agora
    </Button>
  );
  return (
    <div className={s.page}>
      <div className={`wp-module-body ${s.center}`} aria-busy={busy}>
        <PageHeader
          title="Agentes de IA"
          description="Delegue objetivos, acompanhe o trabalho e decida quando intervir."
          actions={
            <>
              <Link
                className={buttonVariants({ variant: "outline" })}
                href="/agent?aba=equipe"
              >
                <Users size={16} />
                Equipe e ajustes
              </Link>
              <Button
                variant="outline"
                disabled={!data || busy}
                onClick={() =>
                  confirm({
                    title: data?.paused
                      ? "Retomar missões?"
                      : "Pausar missões?",
                    body: data?.paused
                      ? "As missões e proteções de mídia paga ativas voltarão a seguir seus horários e permissões."
                      : "Interrompe as próximas execuções das missões e a verificação de limites dos anúncios. As campanhas continuam veiculando na plataforma.",
                    command: { op: "pause", paused: !data?.paused },
                  })
                }
              >
                {data?.paused ? <Play size={16} /> : <Pause size={16} />}{" "}
                {data?.paused ? "Retomar missões" : "Pausar missões"}
              </Button>
              <Button disabled={busy} onClick={() => start()}>
                <Plus size={17} />
                Nova missão
              </Button>
            </>
          }
        />
        <nav id="mission-nav" className={s.nav} aria-label="Central de agentes">
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => go(id)}
            >
              <Icon size={16} />
              {label}
              {id === "decisoes" && pending.length > 0 && (
                <span className={s.badge}>{pending.length}</span>
              )}
            </button>
          ))}
        </nav>
        {error && (
          <div
            id="mission-error"
            role="alert"
            tabIndex={-1}
            className={s.alert}
          >
            {error}{" "}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void run({ op: "load" })}
            >
              Atualizar dados
            </Button>
          </div>
        )}
        {(notice || busy) && (
          <p role="status" className={s.notice}>
            {busy ? "Atualizando a central…" : notice}
          </p>
        )}
        {data?.paused && (
          <div className={s.alert}>
            Missões pausadas. Retome a execução para continuar.
          </div>
        )}
        {tab === "inteligencia" && <MissionIntelligence onMission={start} />}
        {data && tab === "inicio" && (
          <>
            <section className={`wp-advisor ${s.hero}`}>
              <Portrait name="Atlas" />
              <div className={s.grow}>
                <span className={s.kicker}>Resumo do Atlas</span>
                <h2>
                  {pending.length
                    ? `${pending.length} ${pending.length === 1 ? "decisão aguarda" : "decisões aguardam"} sua aprovação`
                    : active.length
                      ? "Você está em dia com as decisões"
                      : "Qual é o primeiro objetivo da sua equipe?"}
                </h2>
                <p>
                  {missions.length
                    ? `Ações executadas · ${done.length}  |  Missões ativas · ${active.length} de ${missions.length}`
                    : "Escolha uma oportunidade abaixo ou simule sua própria missão antes de ativá-la."}
                </p>
              </div>
              <Trend events={events} />
              <button
                onClick={() =>
                  pending.length
                    ? go("decisoes")
                    : missions.length
                      ? go("resultados")
                      : start()
                }
              >
                {pending.length
                  ? "Revisar decisões"
                  : missions.length
                    ? "Ver resultados"
                    : "Criar primeira missão"}
                <ArrowRight size={15} />
              </button>
            </section>
            {missions.length > 0 && (
              <>
                {metrics}
                <div className={`${s.split} ${s.overview}`}>
                  <Card className="p-5">
                    <div className={s.head}>
                      <h2>
                        <Target />
                        Suas missões
                      </h2>
                      {scan}
                    </div>
                    {missions.map((m) => (
                      <div key={m.id} className={s.item}>
                        <div className={s.head}>
                          <b>{m.goal}</b>
                          <span className={s.badge}>
                            {m.active
                              ? data.paused
                                ? "Pausa geral"
                                : "Ativa"
                              : "Inativa"}
                          </span>
                        </div>
                        <small>
                          {missionAreas[m.area]} · {modes[m.mode]} · Até{" "}
                          {m.deadline.split("-").reverse().join("/")}
                        </small>
                        <div className={s.line}>
                          <div className={s.avatars}>
                            {missionTeams[m.area].map((name) => (
                              <Portrait key={name} name={name} />
                            ))}
                          </div>
                          <progress
                            max={m.target}
                            value={m.completed}
                            className={s.grow}
                          />
                          <small>
                            {m.completed} de {m.target} ações
                          </small>
                        </div>
                        <div className={s.line}>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              edit(m);
                              go("missoes");
                            }}
                          >
                            <Pencil size={14} />
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              edit(m);
                              go("autonomia");
                            }}
                          >
                            Permissões
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              confirm({
                                title: m.active
                                  ? "Pausar missão?"
                                  : "Ativar missão?",
                                body: m.active ? m.goal : summarize(m),
                                command: {
                                  op: "toggle",
                                  id: m.id,
                                  revision: m.revision,
                                  active: !m.active,
                                },
                              })
                            }
                          >
                            {m.active ? "Pausar" : "Ativar"}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </Card>
                  <Card className="p-5">
                    <div className={s.head}>
                      <h2>
                        <Activity />
                        Atividade recente
                      </h2>
                      <button
                        className={s.link}
                        onClick={() => go("resultados")}
                      >
                        Ver histórico →
                      </button>
                    </div>
                    {events.slice(0, 5).map(activity)}
                    {!events.length && (
                      <div className={s.empty}>
                        <Activity />
                        As decisões da equipe aparecerão aqui após a primeira
                        verificação.
                      </div>
                    )}
                  </Card>
                </div>
              </>
            )}
            <MissionRadar onMission={start} />
            {!missions.length && (
              <Card className="p-5">
                <h2>
                  <Sparkles />
                  Prepare sua equipe
                </h2>
                <div className={s.shortcuts}>
                  {(
                    [
                      [
                        "missoes",
                        Target,
                        "Simular uma missão",
                        "Veja quais registros seriam analisados.",
                      ],
                      [
                        "autonomia",
                        ShieldCheck,
                        "Definir permissões",
                        "Escolha o que exige sua aprovação.",
                      ],
                      [
                        "inteligencia",
                        BrainCircuit,
                        "Treinar a equipe",
                        "Teste orientações e explore os modelos por setor.",
                      ],
                    ] as const
                  ).map(([id, Icon, title, description]) => (
                    <button type="button" key={id} onClick={() => go(id)}>
                      <Icon aria-hidden size={19} />
                      <span>
                        <b>{title}</b>
                        <small>{description}</small>
                      </span>
                      <ArrowRight aria-hidden size={15} />
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </>
        )}
        {data && tab === "missoes" && (
          <div className={s.split}>
            <Card className="p-5">
              <div className={s.form}>
                <h2>
                  <Target />
                  {editing ? "Editar missão" : "Nova missão"}
                </h2>
                {missions.length > 0 && selectedMission}
                <label>
                  O que você quer alcançar?
                  <textarea
                    rows={3}
                    maxLength={400}
                    placeholder="Ex. Acompanhar propostas sem retorno e organizar as próximas ações."
                    value={draft.goal}
                    onChange={(e) =>
                      setDraft({ ...draft, goal: e.target.value })
                    }
                  />
                </label>
                <small>
                  O objetivo orienta o planejamento. A área determina quais
                  registros serão analisados pelas regras do CRM.
                </small>
                <MissionPlanner plan={draft} onPlan={setDraft} />
                <label>
                  Área de atuação
                  <select
                    value={draft.area}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        area: e.target.value as MissionPlan["area"],
                      })
                    }
                  >
                    {Object.entries(missionAreas).map(([id, name]) => (
                      <option value={id} key={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className={s.pair}>
                  {numberField("target", "Meta de ações", 1, 10000)}
                  <label>
                    Prazo
                    <input
                      type="date"
                      value={draft.deadline}
                      onChange={(e) =>
                        setDraft({ ...draft, deadline: e.target.value })
                      }
                    />
                  </label>
                </div>
                {modePicker}
                <button className={s.link} onClick={() => go("autonomia")}>
                  Configurar permissões e limites →
                </button>
                {footer}
              </div>
            </Card>
            <div className={s.form}>
              <Card className="p-5">
                <h2>
                  <Sparkles />
                  Plano de atuação
                </h2>
                <div className={s.row}>
                  <Portrait name="Atlas" />
                  <div>
                    <b>Atlas</b>
                    <p>Coordenação da missão</p>
                  </div>
                </div>
                {team.map((name) => (
                  <div className={s.row} key={name}>
                    <Portrait name={name} />
                    <div>
                      <b>{name}</b>
                      <p>{missionAreas[draft.area]}</p>
                    </div>
                  </div>
                ))}
                <div className={s.notice}>
                  {draft.limit} ações por dia · Das {draft.from}h às{" "}
                  {draft.until}
                  h<br />
                  Somente ações internas. Nenhuma mensagem é enviada ao cliente.
                </div>
                {(
                  Object.keys(draft.permissions) as Array<
                    keyof MissionPlan["permissions"]
                  >
                ).map((action) => (
                  <div key={action} className={s.row}>
                    <span className={s.grow}>{missionActions[action]}</span>
                    <span className={s.badge}>
                      {states[missionPermission(draft, action)]}
                    </span>
                  </div>
                ))}
              </Card>
              {simulation}
            </div>
          </div>
        )}
        {data && tab === "autonomia" && (
          <div className={s.split}>
            <Card className="p-5">
              <div className={s.form}>
                <h2>
                  <ShieldCheck />
                  Permissões da missão
                </h2>
                {selectedMission}
                {modePicker}
                <small>
                  As permissões automáticas só entram em vigor no modo autônomo.
                  Ações de revisão continuam manuais.
                </small>
                {(
                  Object.keys(draft.permissions) as Array<
                    keyof MissionPlan["permissions"]
                  >
                ).map((action) => (
                  <label key={action} className={s.permission}>
                    {missionActions[action]}
                    <select
                      value={draft.permissions[action]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          permissions: {
                            ...draft.permissions,
                            [action]: e.target.value,
                          },
                        })
                      }
                    >
                      <option value="ask">Pedir aprovação</option>
                      <option value="auto">Automática</option>
                      <option value="block">Bloqueada</option>
                    </select>
                  </label>
                ))}
                <button className={s.link} onClick={() => go("missoes")}>
                  Ver objetivo e área da missão →
                </button>
              </div>
            </Card>
            <div className={s.form}>
              <Card className="p-5">
                <div className={s.form}>
                  <h2>
                    <LockKeyhole />
                    Limites diários
                  </h2>
                  <div className={s.pair}>
                    {numberField("from", "Hora de início", 0, 23)}
                    {numberField("until", "Hora de término", 1, 24)}
                  </div>
                  {numberField("limit", "Máximo de ações por dia", 1, 100)}
                  {numberField(
                    "budget",
                    "Teto diário de IA da empresa (R$)",
                    0,
                    10000,
                  )}
                  <small>
                    Gasto estimado hoje de {money(data.spendCents)},
                    considerando modelos com custo conhecido. Use zero para
                    permitir apenas ações gratuitas. Valores positivos pausam a
                    missão ao atingir o teto da empresa.
                  </small>
                  {draft.goal.trim().length >= 3 ? (
                    footer
                  ) : (
                    <Button onClick={() => go("missoes")}>
                      Definir objetivo da missão
                    </Button>
                  )}
                </div>
              </Card>
              {simulation}
            </div>
          </div>
        )}

        {data && tab === "decisoes" && (
          <div className={s.split}>
            <Card className="p-5">
              <div className={s.head}>
                <h2>
                  <ClipboardCheck />
                  Para sua aprovação · {pending.length}
                </h2>
                <Button
                  disabled={busy}
                  size="sm"
                  variant="outline"
                  onClick={() => void run({ op: "load" })}
                >
                  <RefreshCw size={14} />
                  Atualizar
                </Button>
              </div>
              {pending.slice(0, pendingCount).map((d) => (
                <button
                  className={s.choice}
                  key={d.id}
                  aria-pressed={current?.id === d.id}
                  onClick={() => select(d.id)}
                >
                  <Portrait name={d.agent} />
                  <span className={s.grow}>
                    <small>
                      {d.agent} · {date(d.created)}
                    </small>
                    <b>{d.title}</b>
                    <small>{missionActions[d.action]}</small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
              {pendingCount < pending.length && (
                <Button
                  variant="outline"
                  onClick={() => setPendingCount((n) => n + 12)}
                >
                  Mostrar mais decisões
                </Button>
              )}
              {!pending.length && (
                <div className={s.empty}>
                  <CheckCheck />
                  Nenhuma aprovação pendente.{scan}
                </div>
              )}
            </Card>
            <Card className="p-5">
              <div className={s.form}>
                <h2>
                  <ShieldCheck />
                  Análise da decisão
                </h2>
                {current ? (
                  <>
                    <div className={s.line}>
                      <Portrait name={current.agent} />
                      <b>{current.agent}</b>
                      <span className={s.badge}>
                        {missionActions[current.action]}
                      </span>
                    </div>
                    <small>
                      {missions.find((m) => m.id === current.missionId)?.goal}
                    </small>
                    <b>{current.title}</b>
                    <p>{current.detail}</p>
                    <div className={s.notice}>
                      <b>Situação da decisão</b>
                      <p>{current.reason}</p>
                    </div>
                    <ReplyDraft
                      key={current.id}
                      decision={current}
                      area={
                        missions.find((m) => m.id === current.missionId)?.area
                      }
                    />
                    {record(current)}
                    <div className={s.line}>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          confirm({
                            title: "Recusar ação?",
                            body: current.title,
                            command: { op: "dismiss", id: current.id },
                          })
                        }
                      >
                        Recusar
                      </Button>
                      <Button
                        disabled={busy || data.paused}
                        onClick={() =>
                          confirm({
                            title: "Aprovar e executar?",
                            body: `${missionActions[current.action]} · ${current.title}. ${current.detail}`,
                            command: { op: "approve", id: current.id },
                          })
                        }
                      >
                        Aprovar e executar
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className={s.empty}>
                    Selecione uma decisão para conferir a justificativa e o
                    registro relacionado.
                    <Button variant="outline" onClick={() => go("resultados")}>
                      Ver histórico
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          </div>
        )}
        {data && tab === "resultados" && (
          <>
            <section className={`wp-advisor ${s.hero}`}>
              <div className={s.grow}>
                <span className={s.kicker}>Vendas após ações da equipe</span>
                <h2>{money(data.revenueCents)}</h2>
                <p>
                  Vendas ganhas em reais · {data.won} sem duplicidade. A
                  sequência dos eventos não comprova que a missão gerou a venda.
                </p>
              </div>
              <Trend events={events} />
            </section>
            {metrics}
            {attention && (
              <div className={s.notice}>
                <div className={s.line}>
                  <Sparkles size={18} />
                  <div className={s.grow}>
                    <b>Recomendação do Atlas · {attention.m.goal}</b>
                    <p>
                      {attention.blocked
                        ? "Ações bloqueadas no histórico — " +
                          attention.blocked +
                          ". Confira os motivos antes de ajustar as permissões."
                        : attention.waiting
                          ? "Aprovações pendentes — " +
                            attention.waiting +
                            ". Confira os registros e reserve tempo para decidir."
                          : attention.m.completed >= attention.m.target
                            ? "Meta alcançada. Revise o objetivo antes de definir um novo ciclo."
                            : "Progresso de " +
                              attention.m.completed +
                              " de " +
                              attention.m.target +
                              " ações. Simule a missão para conferir se o filtro traz os registros esperados."}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      edit(attention.m);
                      go("missoes");
                    }}
                  >
                    Revisar missão
                  </Button>
                </div>
              </div>
            )}

            <div className={s.split}>
              <Card className="p-5">
                <div className={s.head}>
                  <h2>
                    <Activity />
                    Histórico de decisões
                  </h2>
                  <select
                    className={s.filter}
                    aria-label="Filtrar por situação"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setCount(8);
                    }}
                  >
                    <option value="">Todas as situações</option>
                    {Object.entries(states)
                      .filter(([id]) => id !== "auto")
                      .map(([id, label]) => (
                        <option value={id} key={id}>
                          {label}
                        </option>
                      ))}
                  </select>
                </div>
                {history.slice(0, count).map(activity)}
                {!history.length && (
                  <div className={s.empty}>Nenhuma decisão encontrada.</div>
                )}
                {history.length > count && (
                  <Button
                    variant="outline"
                    onClick={() => setCount((n) => n + 8)}
                  >
                    Mostrar mais decisões
                  </Button>
                )}
              </Card>
              <Card className="p-5">
                <h2>
                  <ChartColumn />
                  Distribuição por ação
                </h2>
                {Object.entries(missionActions).map(([key, label]) => {
                  const total = events.filter((e) => e.action === key).length;
                  return (
                    <div className={s.item} key={key}>
                      <div className={s.head}>
                        <b>{label}</b>
                        {total}
                      </div>
                      <progress value={total} max={events.length || 1} />
                    </div>
                  );
                })}
                <small>
                  Até 300 decisões, com prioridade para aprovações pendentes.
                  Inclui observações e bloqueios.
                </small>
              </Card>
            </div>
          </>
        )}
        {confirmation && (
          <CrmDialog
            title={confirmation.title}
            icon={ShieldCheck}
            confirmation="warning"
            busy={busy}
            onClose={() => confirm(undefined)}
            footer={
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => confirm(undefined)}
                >
                  Cancelar
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => void run(confirmation.command)}
                >
                  Confirmar
                </Button>
              </>
            }
          >
            <p>{confirmation.body}</p>
          </CrmDialog>
        )}
      </div>
    </div>
  );
}

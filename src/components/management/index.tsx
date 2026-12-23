"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  History,
  Network,
  ClipboardCheck,
  FlaskConical,
  SlidersHorizontal,
  Pause,
  Play,
  RefreshCw,
  Goal,
  Sparkles,
  UsersRound,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  CalendarDays,
  Clock,
  Target,
  LifeBuoy,
  Search,
  Wallet,
  CheckSquare,
  Kanban,
  ChartColumn,
  Handshake,
  FileCheck2,
  Smile,
  BookOpen,
  Workflow,
  GraduationCap,
  Newspaper,
  Package,
  Megaphone,
  type LucideIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/ui/page-header";
import { SectionPicker } from "@/components/ui/section-picker";
import { usePages } from "@/components/agent/pages";
import { manage } from "@/server/management/actions";
import {
  managers,
  taskOnly,
  reviewAreas,
  needsTaskConsent,
  levels,
  actions,
  type Policy,
  type Item,
  type Dashboard,
  type Finding,
  type Command,
} from "@/lib/management";
import s from "./management.module.css";

const tabs = [
  { value: "overview", label: "Visão geral", icon: Activity },
  { value: "policies", label: "Gestores", icon: UsersRound },
  { value: "queue", label: "Recomendações", icon: ClipboardCheck },
  { value: "history", label: "Histórico", icon: History },
  { value: "simulation", label: "Simulação", icon: FlaskConical },
] as const;
type Tab = (typeof tabs)[number]["value"];
const icons: Record<string, LucideIcon> = {
  editorial: Newspaper,
  academy: GraduationCap,
  ads: Megaphone,
  services: Package,
  director: Network,
  sales: Target,
  support: LifeBuoy,
  prospecting: Search,
  finance: Wallet,
  productivity: CheckSquare,
  projects: Kanban,
  marketing: ChartColumn,
  relationship: Handshake,
  contracts: FileCheck2,
  success: Smile,
  quality: ShieldCheck,
  knowledge: BookOpen,
  automation: Workflow,
  agenda: CalendarDays,
};
const explanations = [
  "Acompanha indicadores e identifica problemas.",
  "Recomenda intervenções que a equipe realiza manualmente.",
  "Prepara as ações permitidas para aprovação individual.",
  "Executa as ações permitidas a cada ciclo, sem aprovação individual.",
  "Executa as ações permitidas e considera as avaliações ao priorizar a área.",
];
const periods: Record<number, string> = {
  0: "Por evento e a cada 5 minutos",
  5: "A cada 5 minutos",
  15: "A cada 15 minutos",
  60: "A cada hora",
  1440: "Diariamente",
  10080: "Semanalmente",
  43200: "A cada 30 dias",
};
const states = {
  open: "Em aberto",
  done: "Executada",
  dismissed: "Dispensada",
  resolved: "Resolvida",
  undone: "Desfeita",
  failed: "Revisar falha",
};
function LocalStamp({ date }: { date: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <time dateTime={date}>
      {ready
        ? new Date(date).toLocaleString("pt-BR", {
            dateStyle: "short",
            timeStyle: "short",
          })
        : "…"}
    </time>
  );
}
const amount = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const permissions = (Object.keys(actions) as (keyof typeof actions)[]).filter(
  (x) => x !== "review",
);
type Confirmation = { title: string; detail: string; cmd: Command };
function FindingText({ item }: { item: Finding }) {
  return (
    <>
      <div className={s.row}>
        <strong className={s.area}>{managers[item.manager]}</strong>
        <span className={s.badge} data-risk={item.severity}>
          {["", "Baixa", "Média", "Alta"][item.severity]} prioridade
        </span>
      </div>
      <h3>{item.title}</h3>
      <p>{item.detail}</p>
      <div className={s.row}>
        <strong>{actions[item.action]}</strong>
        {/^\/(?![\/\\])/.test(item.href) && (
          <Link href={item.href} className={s.link}>
            Ver no CRM <ArrowUpRight size={15} aria-hidden />
          </Link>
        )}
      </div>
    </>
  );
}
function Setup({
  policy,
  agents,
  close,
  save,
  error,
  busy,
}: {
  policy: Policy;
  agents: Dashboard["agents"];
  close: () => void;
  save: (p: Policy) => void;
  error: string;
  busy: boolean;
}) {
  const [p, set] = useState<Policy>(() =>
    taskOnly(policy.manager)
      ? {
          ...policy,
          allowed:
            !needsTaskConsent(policy) && policy.allowed.includes("task")
              ? ["task"]
              : [],
        }
      : policy,
  );
  const patch = (data: Partial<Policy>) => set((old) => ({ ...old, ...data }));
  return (
    <CrmDialog
      title={managers[p.manager] ?? "Gestor"}
      icon={icons[p.manager] || Network}
      description="Configure o gestor desta área."
      onClose={close}
      busy={busy}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancelar
          </Button>
          <Button form="manager-policy" type="submit" disabled={busy}>
            Salvar gestor
          </Button>
        </>
      }
    >
      <form
        id="manager-policy"
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          save({
            ...p,
            budget: Math.round(Number(fd.get("budget")) * 100),
            limit: Number(fd.get("limit")),
          });
        }}
      >
        <div className={s.between}>
          <strong>Gestor ativo</strong>
          <Switch
            checked={p.enabled}
            onCheckedChange={(enabled) => patch({ enabled })}
            label="Gestor ativo"
          />
        </div>
        <label>
          Agente vinculado
          <select
            value={p.agent}
            onChange={(e) => patch({ agent: e.target.value })}
          >
            <option value="">Sem vínculo</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
            {p.agent && !agents.some((a) => a.id === p.agent) && (
              <option value={p.agent}>Agente indisponível</option>
            )}
          </select>
        </label>
        <label>
          Objetivo
          <textarea
            rows={3}
            maxLength={400}
            placeholder={
              p.manager === "prospecting"
                ? "Ex. Clínicas em Porto Alegre"
                : "Ex. Revisar todas as oportunidades sem retorno."
            }
            value={p.goal}
            onChange={(e) => patch({ goal: e.target.value })}
          />
        </label>
        <label>
          Autonomia
          <select
            value={p.level}
            onChange={(e) => patch({ level: Number(e.target.value) })}
          >
            {levels.map((v, i) => (
              <option key={v} value={i}>
                {v}
              </option>
            ))}
          </select>
          <small>{explanations[p.level]}</small>
        </label>
        <fieldset className={s.checks} disabled={p.level < 2}>
          <legend>Ações permitidas</legend>
          {reviewAreas[p.manager] && <small>{reviewAreas[p.manager]}</small>}
          {permissions
            .filter((k) => !taskOnly(p.manager) || k === "task")
            .map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={p.allowed.includes(k)}
                  onChange={(e) =>
                    patch({
                      ...(k === "task"
                        ? { internalReviews: e.target.checked }
                        : {}),
                      allowed: e.target.checked
                        ? [...p.allowed, k]
                        : p.allowed.filter((v) => v !== k),
                    })
                  }
                />
                {actions[k]}
              </label>
            ))}
        </fieldset>
        <label>
          Frequência de análise
          <select
            value={p.minutes}
            onChange={(e) =>
              patch({ minutes: Number(e.target.value) as Policy["minutes"] })
            }
          >
            {Object.entries(periods).map(([n, v]) => (
              <option key={n} value={n}>
                {v}
              </option>
            ))}
          </select>
          {p.minutes === 0 && (
            <small>
              Analisa também a chegada de uma mensagem, de um lead ou de uma
              reserva.
            </small>
          )}
        </label>
        <div className={s.pair}>
          <label>
            Limite diário de ações
            <input
              required
              type="number"
              name="limit"
              min={1}
              max={100}
              defaultValue={p.limit}
            />
          </label>
          <label>
            Orçamento mensal (R$)
            <input
              required
              type="number"
              name="budget"
              min={0}
              step="0.01"
              max={10000}
              defaultValue={p.budget / 100}
            />
          </label>
        </div>
        <small>
          {p.manager === "prospecting" &&
            "Para filtrar a triagem de empresas já cadastradas, escreva o segmento e a cidade, por exemplo, Clínicas em Porto Alegre. "}
          As regras internas não consomem créditos de IA. Nenhuma dessas
          permissões autoriza mensagens, pagamentos ou exclusões.
        </small>
        <label>
          <span>
            <input
              type="checkbox"
              checked={!!p.dailyBrief}
              onChange={(e) => patch({ dailyBrief: e.target.checked })}
            />{" "}
            Orientação automática com IA
          </span>
          <small>
            Após um ciclo agendado, no máximo uma vez a cada 24 horas. Consome
            créditos e exige agente publicado, nível Consultor ou superior e
            orçamento.
          </small>
        </label>
        {p.enabled && p.level >= 3 && (
          <p className={s.warn}>
            Com a gestão ligada, este gestor poderá alterar registros
            automaticamente nas ações selecionadas.
          </p>
        )}
        {error && (
          <p role="alert" className={s.warn}>
            {error}
          </p>
        )}
      </form>
    </CrmDialog>
  );
}

export function Management({
  initial,
  embedded = false,
}: {
  initial: Dashboard;
  embedded?: boolean;
}) {
  const Wrapper = embedded ? "section" : "main";
  const [data, set] = useState(initial),
    [tab, setTab] = useState<Tab>("overview"),
    [edit, configure] = useState<Policy | null>(null),
    [confirm, ask] = useState<Confirmation | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [area, filter] = useState(""),
    [state, status] = useState("pending"),
    [simulation, preview] = useState(initial.simulation);
  const pending = data.items.filter(
    (i) => i.status === "open" || i.status === "failed",
  );
  const list =
    state === "pending"
      ? pending
      : data.items.filter((i) => !state || i.status === state);
  const page = usePages(
    list.filter((i) => !area || area === i.manager),
    "Recomendações",
  );
  const logs = usePages(data.history, "Histórico");
  const scenarios = usePages(simulation || [], "Resultados simulados");
  const active = data.policies.filter((p) => p.enabled);
  const cost = Object.values(data.usage).reduce((n, row) => n + row.cost, 0);
  function close() {
    configure(null);
    ask(null);
    fail("");
  }
  function navigate(next: Tab) {
    setTab(next);
    fail("");
    tell("");
  }
  async function run(op: Command) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      const result = await manage(op);
      if (result.error || !result.data) {
        fail(result.error || "Não foi possível atualizar os dados.");
        return;
      }
      set(result.data);
      close();
      if (op.kind === "simulate") {
        preview(result.data.simulation || []);
        scenarios.jump(0);
        setTab("simulation");
      } else if (op.kind === "scan") {
        filter("");
        status("pending");
        page.jump(0);
        setTab("queue");
      } else if (op.kind === "save") {
        preview(undefined);
      }
      tell(
        op.kind === "scan"
          ? "Diagnóstico atualizado."
          : op.kind === "simulate"
            ? "Simulação concluída sem alterar registros."
            : op.kind === "load"
              ? "Dados atualizados."
              : op.kind === "save"
                ? "Gestor salvo."
                : "Operação concluída.",
      );
    } catch {
      fail(
        "Não foi possível confirmar a operação. Atualize os dados antes de tentar novamente.",
      );
    } finally {
      wait(false);
    }
  }
  function queue(key: string) {
    filter(key);
    status("pending");
    page.jump(0);
    navigate("queue");
  }
  function approve(i: Item) {
    const p = data.policies.find((a) => a.manager === i.manager);
    return (
      i.status === "open" &&
      i.action !== "review" &&
      p?.enabled &&
      p.level >= 2 &&
      !(i.action === "task" && needsTaskConsent(p)) &&
      p.allowed.includes(i.action)
    );
  }
  const controls = (
    <div className={s.row}>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => run({ kind: "simulate" })}
      >
        <FlaskConical size={15} /> Simular diagnóstico
      </Button>
      <Button size="sm" disabled={busy} onClick={() => run({ kind: "scan" })}>
        <Activity size={15} /> Executar diagnóstico
      </Button>
    </div>
  );
  const pauseControl = (
    <Button
      size="sm"
      disabled={busy}
      variant={data.paused ? "default" : "outline"}
      onClick={() =>
        data.paused
          ? ask({
              cmd: { kind: "pause", paused: false },
              title: "Retomar gestão",
              detail:
                "Os gestores ativos voltarão a analisar a operação. Gestores nos níveis Autônomo e Gestor poderão executar as ações permitidas.",
            })
          : run({ kind: "pause", paused: true })
      }
    >
      {data.paused ? (
        <>
          <Play size={15} /> Retomar gestão
        </>
      ) : (
        <>
          <Pause size={15} /> Pausar gestão
        </>
      )}
    </Button>
  );
  return (
    <Wrapper className={embedded ? s.embedded : s.page}>
      <div className={s.content}>
        {embedded ? (
          <div className={s.between}>
            <h2>
              <Network size={18} />
              Piloto automático
            </h2>
            {pauseControl}
          </div>
        ) : (
          <PageHeader
            icon={Network}
            title="Gestão autônoma"
            description="Acompanhe a operação e defina onde os gestores podem agir."
            actions={
              <>
                <Link
                  href="/agent"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <ArrowLeft size={15} /> Agentes de IA
                </Link>
                {pauseControl}
              </>
            }
          />
        )}
        <div className={s.between}>
          <div className={s.row}>
            <span className={s.badge}>
              {data.paused ? "Gestão pausada" : "Gestão ligada"}
            </span>
            <small>
              {data.lastScan ? (
                <>
                  Última análise em <LocalStamp date={data.lastScan} />
                </>
              ) : (
                "Nenhum diagnóstico registrado"
              )}
            </small>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run({ kind: "load" })}
          >
            <RefreshCw size={14} />
            Atualizar
          </Button>
        </div>
        <div className={s.metrics}>
          {[
            ["Gestores ativos", active.length + " de " + data.policies.length],
            ["Pendências", pending.length],
            ["Alta prioridade", pending.filter((i) => i.severity === 3).length],
            ["IA na gestão · mês", amount(cost)],
          ].map(([label, n]) => (
            <div className={s.card} key={label}>
              <small>{label}</small>
              <b>{n}</b>
            </div>
          ))}
        </div>
        <SectionPicker
          label="Área de gestão"
          options={tabs}
          value={tab}
          onChange={navigate}
        >
          <nav
            className={`${s.nav} wp-section-tabs`}
            aria-label="Área de gestão"
          >
            {tabs.map(({ value, label, icon: Icon }) => (
              <Button
                key={value}
                size="sm"
                variant="ghost"
                aria-pressed={value === tab}
                onClick={() => navigate(value)}
              >
                <Icon size={16} />
                {label}
              </Button>
            ))}
          </nav>
        </SectionPicker>
        <span
          aria-live="polite"
          className={busy || notice ? s.area : "sr-only"}
        >
          {busy ? "Atualizando…" : notice}
        </span>
        {error && !edit && !confirm && (
          <p className={s.warn} role="alert">
            {error}
          </p>
        )}
        {tab === "overview" && (
          <>
            <section className={s.card}>
              <div className={s.between}>
                <h2>
                  <Activity size={18} />
                  Saúde da operação
                </h2>
                {controls}
              </div>
              <p>
                O diagnóstico manual registra recomendações. A simulação permite
                conferir os achados sem gravá-los.
              </p>
              {!active.length && (
                <div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("policies")}
                  >
                    Configurar gestores
                  </Button>
                </div>
              )}
              <small>
                Cada recomendação aberta reduz a nota da área em 5, 10 ou 20
                pontos conforme a prioridade baixa, média ou alta. A nota
                considera uma amostra dos dados acessíveis. A ausência de
                alertas não garante que a área esteja saudável.
              </small>
              <div className={s.grid}>
                {data.policies.map((p) => {
                  const score = data.lastScan
                    ? data.scores[p.manager]
                    : undefined;
                  const count = pending.filter(
                    (i) => i.manager === p.manager,
                  ).length;
                  return (
                    <button
                      key={p.manager}
                      className={s.score}
                      onClick={() => queue(p.manager)}
                    >
                      <div className={s.between}>
                        <strong>{managers[p.manager]}</strong>
                        <span>
                          {typeof score === "number" ? score + "/100" : "—"}
                        </span>
                      </div>
                      {typeof score === "number" && (
                        <progress
                          value={score}
                          max={100}
                          aria-label={managers[p.manager]}
                        />
                      )}
                      <small>
                        {count
                          ? count + (count === 1 ? " pendência" : " pendências")
                          : p.enabled
                            ? data.lastScan
                              ? "Sem pendências"
                              : "Aguardando análise"
                            : "Inativo"}
                      </small>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className={s.card}>
              <div className={s.between}>
                <h2>
                  <Sparkles size={18} />
                  Resumo da direção
                </h2>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || data.paused}
                  onClick={() =>
                    ask({
                      cmd: { kind: "brief" },
                      title: "Gerar resumo com IA",
                      detail:
                        "A análise usa o provedor configurado e o orçamento da direção. A solicitação pode consumir créditos de IA.",
                    })
                  }
                >
                  Gerar resumo com IA
                </Button>
              </div>
              <p style={{ whiteSpace: "pre-wrap" }}>
                {data.brief ||
                  "Ative a direção no nível Consultor ou superior, vincule um agente publicado e defina o orçamento. Execute um diagnóstico e retome a gestão para gerar o resumo."}
              </p>
            </section>
          </>
        )}
        {tab === "policies" && (
          <section className={s.grid}>
            {data.policies.map((p) => {
              const Icon = icons[p.manager] || Goal,
                usage = data.usage[p.manager];
              return (
                <article className={s.card} key={p.manager}>
                  <div className={s.between}>
                    <h2>
                      <Icon size={17} />
                      {managers[p.manager]}
                    </h2>
                    <span className={s.badge}>
                      {p.enabled ? levels[p.level] : "Inativo"}
                    </span>
                  </div>
                  {reviewAreas[p.manager] && <p>{reviewAreas[p.manager]}</p>}
                  {p.manager === "goals" && (
                    <p>
                      Metas → Tarefas · Revise uma vez cada cota abaixo do ritmo
                      esperado.
                    </p>
                  )}
                  {p.manager === "onboarding" && (
                    <p>
                      Funil → Tarefas · Organize a entrega de cada venda ganha
                      nos últimos sete dias.
                    </p>
                  )}
                  <p>{p.goal || explanations[p.level]}</p>
                  <small>
                    {p.agent
                      ? data.agents.find((a) => a.id === p.agent)?.name ||
                        "Agente indisponível"
                      : "Sem agente vinculado"}
                  </small>
                  <div className={s.row}>
                    <Clock size={14} />
                    {periods[p.minutes]}
                  </div>
                  <small>
                    Hoje · {usage?.count || 0} de {p.limit} ações
                    <br />
                    Mês · {amount(usage?.cost || 0)} de {amount(p.budget)}
                  </small>
                  {data.briefs[p.manager] && (
                    <details>
                      <summary className={s.link}>Última orientação</summary>
                      <p style={{ whiteSpace: "pre-wrap" }}>
                        {data.briefs[p.manager]}
                      </p>
                    </details>
                  )}
                  {p.enabled && p.level > 0 && p.agent && p.budget > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || data.paused}
                      onClick={() =>
                        ask({
                          cmd: { kind: "brief", manager: p.manager },
                          title: "Gerar orientação",
                          detail:
                            "A análise de " +
                            managers[p.manager] +
                            " usa o provedor configurado e pode consumir créditos de IA.",
                        })
                      }
                    >
                      <Sparkles size={15} />
                      Gerar orientação com IA
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={"Configurar " + managers[p.manager]}
                    disabled={busy}
                    onClick={() => {
                      fail("");
                      configure(p);
                    }}
                  >
                    <SlidersHorizontal size={15} />
                    Configurar
                  </Button>
                </article>
              );
            })}
          </section>
        )}

        {tab === "queue" && (
          <>
            <div className={s.between}>
              <div className={s.row}>
                <select
                  aria-label="Filtrar por área"
                  value={area}
                  onChange={(e) => {
                    filter(e.target.value);
                    page.jump(0);
                  }}
                >
                  <option value="">Todas as áreas</option>
                  {Object.entries(managers).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por situação"
                  value={state}
                  onChange={(e) => {
                    status(e.target.value);
                    page.jump(0);
                  }}
                >
                  <option value="">Todas as situações</option>
                  <option value="pending">Pendências</option>
                  {Object.entries(states).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {controls}
            </div>
            {!list.length || !page.items.length ? (
              <p className={s.card}>
                Nenhuma recomendação para os filtros selecionados.
              </p>
            ) : (
              page.items.map((i) => {
                const available = approve(i);
                const enabled = data.policies.some(
                  (p) => p.manager === i.manager && p.enabled && p.level > 0,
                );
                return (
                  <article key={i.id} className={s.card}>
                    <div className={s.between}>
                      <small>
                        <LocalStamp date={i.date} />
                      </small>
                      <span className={s.badge}>{states[i.status]}</span>
                    </div>
                    <FindingText item={i} />
                    {i.taskId && (
                      <Link
                        className={s.link}
                        href={"/tarefas/" + encodeURIComponent(i.taskId)}
                      >
                        Abrir tarefa criada{" "}
                        <ArrowUpRight size={15} aria-hidden />
                      </Link>
                    )}
                    {i.note && <p>{i.note}</p>}
                    <div className={s.between}>
                      <div className={s.row}>
                        {available && (
                          <Button
                            size="sm"
                            disabled={busy || data.paused}
                            onClick={() =>
                              ask({
                                title: "Aprovar e executar",
                                detail:
                                  actions[i.action] +
                                  " · " +
                                  i.title +
                                  ". " +
                                  i.detail,
                                cmd: { kind: "approve", id: i.id },
                              })
                            }
                          >
                            Aprovar e executar
                          </Button>
                        )}
                        {enabled &&
                          (i.status === "open" || i.status === "failed") && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  ask({
                                    cmd: { kind: "resolve", id: i.id },
                                    title: "Marcar como resolvida",
                                    detail:
                                      "Confirme que você já tratou esta situação. A ação sugerida não será executada.",
                                  })
                                }
                              >
                                Marcar como resolvida
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  ask({
                                    cmd: { kind: "dismiss", id: i.id },
                                    title: "Dispensar recomendação",
                                    detail: i.title,
                                  })
                                }
                              >
                                Dispensar
                              </Button>
                            </>
                          )}
                        {i.canUndo && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              ask({
                                cmd: { kind: "undo", id: i.id },
                                title: "Desfazer ação",
                                detail: actions[i.action] + " · " + i.title,
                              })
                            }
                          >
                            Desfazer
                          </Button>
                        )}
                      </div>
                      <div className={s.row}>
                        <small>Foi útil?</small>
                        {([1, -1] as const).map((score) => (
                          <Button
                            key={score}
                            variant="outline"
                            size="sm"
                            disabled={busy || i.feedback === score}
                            aria-pressed={i.feedback === score}
                            onClick={() =>
                              run({
                                kind: score === 1 ? "positive" : "negative",
                                id: i.id,
                              })
                            }
                          >
                            {score === 1 ? (
                              <>
                                <ThumbsUp size={14} /> Sim
                              </>
                            ) : (
                              <>
                                <ThumbsDown size={14} /> Não
                              </>
                            )}
                          </Button>
                        ))}
                      </div>
                    </div>
                    {available && data.paused && (
                      <small>Retome a gestão para aprovar ações.</small>
                    )}
                  </article>
                );
              })
            )}
            {page.nav}
          </>
        )}
        {tab === "history" && (
          <section className={s.card}>
            <h2>
              <History size={18} />
              Histórico de operações · últimas 100
            </h2>
            {logs.items.length ? (
              logs.items.map((h, i) => (
                <article className={s.log} key={i}>
                  <div>
                    <strong>{managers[h.manager] || "Gestão autônoma"}</strong>
                    <p>{h.label}</p>
                  </div>
                  <small>
                    <LocalStamp date={h.date} />
                  </small>
                </article>
              ))
            ) : (
              <p>Nenhuma operação registrada até agora.</p>
            )}
            {logs.nav}
          </section>
        )}
        {tab === "simulation" && (
          <>
            <section className={s.card}>
              <div className={s.between}>
                <h2>
                  <FlaskConical size={18} />
                  Simulação local
                </h2>
                {controls}
              </div>
              <p>
                Simule para verificar os achados sem executar ações nem criar
                recomendações. O diagnóstico manual registra os resultados.
              </p>
            </section>
            {simulation?.length === 0 && (
              <p className={s.card}>Nenhum achado nesta simulação.</p>
            )}
            {scenarios.items.map((i, n) => (
              <article key={n} className={s.card}>
                <FindingText item={i} />
              </article>
            ))}
            {scenarios.nav}
          </>
        )}
        {edit && (
          <Setup
            policy={edit}
            agents={data.agents}
            busy={busy}
            error={error}
            close={close}
            save={(policy) => run({ kind: "save", policy })}
          />
        )}
        {confirm && (
          <CrmDialog
            icon={ShieldCheck}
            title={confirm.title}
            onClose={close}
            busy={busy}
            footer={
              <>
                <Button variant="outline" onClick={close} disabled={busy}>
                  Cancelar
                </Button>
                <Button disabled={busy} onClick={() => run(confirm.cmd)}>
                  Confirmar
                </Button>
              </>
            }
          >
            <p>{confirm.detail}</p>
            {error && (
              <p className={s.warn} role="alert">
                {error}
              </p>
            )}
          </CrmDialog>
        )}
      </div>
    </Wrapper>
  );
}

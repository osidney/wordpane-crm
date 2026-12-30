"use client";
import { GroupedNavigation } from "@/components/ui/grouped-navigation";
import { SectionPicker } from "@/components/ui/section-picker";
import { Switch } from "@/components/ui/switch";
import { useState, useEffect } from "react";
import {
  ArrowLeft, Copy, Pause, Play, Trash2,
  Bot,
  FlaskConical,
  ShieldCheck,
  TrendingUp,
  Network,
  Plus,
  Briefcase,
  Headphones,
  SlidersHorizontal,
  Users,
  Check,
  History,
  Wallet,
  LibraryBig,
  ChartColumn,
  RefreshCw,
  BookOpen,
  Power,
  ArrowRight,
} from "lucide-react";
import { copyAgent } from "@/lib/agent-management";
import { RemoveAgent } from "./remove-agent";
import {usePages} from "./pages";
import {Teams} from "./teams";
import { AgentRanking } from "./agent-ranking";
import { Diagnostics } from "./diagnostics";
import {TeamIntelligence} from "./team-intelligence";
import { Library } from "./library";
import { Portrait } from "./portrait";
import { TemplateLab } from "./template-lab";
import { Commercial } from "./commercial";
import { Supervisor } from "./supervisor";
import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  advanceSimulation,
  configSchema,
  route,
  modes,
  tools,
  type Team,
  type Directory,
  type Agent,
  type Scene,
  type Output,
} from "@/lib/agent-team";
import {
  box,
  field,
  grid,
  row,
  stamp,
  muted,
  Editor,
  Permissions,
  Flow,
  LeadPriority,
  Select,
  Field,
  entries,
} from "./team-ui";
import { AgentClient } from "./agent-client";
import { Opportunities } from "./opportunities";
import { Critical, type CriticalReport } from "./critical";
import { Learning } from "./learning";
import { Compare } from "./compare";
import type {SourceHit} from "@/lib/agent-retrieval";
import {SourceEvidence} from "@/components/agent/source-evidence";
import type { CommercialEvidence } from "@/lib/agent-evidence";
import { CommercialEvidencePanel } from "./commercial-evidence";
import { Finance } from "./finance";
import { Returns } from "./returns";
import { Knowledge } from "./knowledge";
import { FlowHistory, PathSteps } from "./flow-history";
import type { BlockTrace } from "@/lib/agent-graph";
import { describePath } from "@/lib/agent-path";
import { FlowBuilder } from "./flow-builder";
import { Journeys } from "./journeys";
import { Supervision } from "./supervision";
import { Sequence } from "./sequence";
import { LabClient } from "../lab/lab-client";
// Keep the page and team-view IDs shared by deep links and in-page actions.
const agentNavigation = [
  { label: "Agentes", icon: Bot, items: [
    { value: "view-0", label: "Meus agentes", icon: Bot },
    { value: "view-1", label: "Biblioteca de agentes", icon: LibraryBig },
    { value: "10", label: "Conhecimento", icon: LibraryBig },
    { value: "6", label: "Perfil geral", icon: SlidersHorizontal },
  ] },
  { label: "Equipes", icon: Users, items: [
    { value: "view-3", label: "Minhas equipes", icon: Network },
    { value: "view-2", label: "Equipes prontas", icon: Users },
    { value: "view-4", label: "Criador e análise", icon: ChartColumn },
  ] },
  { label: "Atendimento", icon: Network, items: [
    { value: "1", label: "Canais e regras", icon: Network },
    { value: "2", label: "Transferências", icon: Users },
    { value: "8", label: "Supervisor", icon: ShieldCheck },
    { value: "9", label: "Comercial", icon: TrendingUp },
  ] },
  { label: "Laboratório", items: [
    { value: "3", label: "Laboratório", icon: FlaskConical },
  ] },
  { label: "Desempenho", icon: ChartColumn, items: [
    { value: "4", label: "Resultados", icon: ChartColumn },
    { value: "view-6", label: "Metas", icon: ChartColumn },
    { value: "11", label: "Custos", icon: Wallet },
    { value: "view-5", label: "Diagnóstico", icon: ShieldCheck },
    { value: "5", label: "Histórico", icon: History },
  ] },
];
const labTools = [
  "Simulador",
  "Jornadas",
  "Comparação A/B",
  "Cenários críticos",
  "Aprendizado",
  "Testes dos modelos",
].map((label, value) => ({ label, value, icon: FlaskConical }));
const states: Record<string, string> = {
  failed: "Falha",
  observed: "Observação",
  manual: "Equipe",
  sending: "Envio automático",
  thinking: "Analisando",
  human: "Atendimento humano",
  sent: "Enviada",
  pending: "Em revisão",
  approved: "Ação aprovada",
  rejected: "Descartada",
  cancelled: "Cancelada",
  applying: "Aplicando",
};
type Version = { revision: number; actor: string; created_at: string };
type Data = {
  global: boolean;
  config: Team;
  timezone: string;
  revision: number;
  options: Directory;
  versions: Version[];
  spend: Record<string, number>;
  turns: {
    commercial?: CommercialEvidence;
    steps?: string[];
    trace?: BlockTrace[];
    phase?: string;
    reviewed_at?: string;
    recoverable?: boolean;
    updated_at?: string;
    agent: string;
    plan?: Output["plan"];
    completed?: string;
    model?: string;
    id: string;
    label: string;
    state: string;
    conversation_id: string;
    created_at: string;
    reason: string;
    summary?: string;
    reply?: string;
    detail?: string;
    revision: number;
  }[];
  metrics: {
    agent: string;
    label: string;
    threads: number;
    turns: number;
    sent: number;
    human: number;
    pending: number;
    qualified: number;
    proposals?: number;
    received?: number;
    failed: number;
    cost: string;
    unpriced?: number;
    won: number;
    responses: number;
    inputs: string | null;
    outputs: string | null;
    closed: number;
    satisfaction: string | null;
    seconds: string | null;
    booked: number;
  }[];
};
type Simulation = {
  trace?: BlockTrace[];
  steps?: string[];
  name?: string;
  reason: string;
  state: string;
  certificate?: string;
  score?: number;
  agent?: string;
  usage?: { input: number; output: number; calls: number };
  assessment?: string;
  sources?: SourceHit[];
  commercial?: CommercialEvidence;
  result?: Output;
};
const api = "/api/agent/team";
async function request<T>(body?: unknown, version?: string): Promise<T> {
  const res = await fetch(
    api + (version ? "?version=" + version : ""),
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const json = await res.json();
  if (!res.ok)
    throw Error(json.error?.message || "Não foi possível carregar a equipe.");
  return json;
}
const sample: Scene = {
  channel: "",
  stage: "",
  funnel: "",
  hour: 10,
  previous: "",
  text: "Gostaria de receber um orçamento.",
};
function preset(name: string, role: string, instructions: string): Agent {
  return {
    id: crypto.randomUUID(),
    name,
    role,
    instructions,
    model: "",
    tone: "Cordial e objetivo",
    knowledge: "",
    cost: 0,
    enabled: true,
    permissions: ["history"],
  };
}
export function Central({ lab = false,knowledge=false,learning=false, onBack }: { onBack?:()=>void; learning?:boolean; lab?: boolean; knowledge?:boolean }) {
  const [view,setView] = useState(0);
  const [create,showCreate] = useState(false);
  const [testing, testAgent] = useState<string>();
  function openScenarios(id:string){
    testAgent(id);
    setLabPage(5);
    go(3);
  }
  const [labPage, setLabPage] = useState(learning ? 4 : 0);
  const [proof, prove] = useState<CriticalReport & { team: Team }>();
  const [power, setPower] = useState(false);
  const [page, go] = useState(lab ? 3 : knowledge ? 10 : 0),
    [data, load] = useState<Data>(),
    [draft, edit] = useState<Team>(),
    [removing, remove] = useState<Agent>(),
    [agent, setAgent] = useState<Agent>(),
    [focus, pick] = useState(""),
    [recent, setRecent] = useState<string[]>([]),
    [history, remember] = useState<string[]>([]),
    [certificates, certify] = useState<Record<string, string>>({}),
    [batch, fill] = useState(""),
    [scene, scenario] = useState(sample),
    [status, notice] = useState(""),
    [busy, wait] = useState(false),
    [confirm, ask] = useState(false),
    [compare, version] = useState(""),
    [results, show] = useState<Simulation[]>([]),
    [takeover, take] = useState(false);
  const team = draft ?? data?.config;
  const [agentQuery,searchAgents]=useState("");
  const filtered=(team?.agents??[]).filter(a=>(a.name+" "+a.role).toLowerCase().includes(agentQuery.trim().toLowerCase()));
  const profiles=usePages(filtered,"Meus agentes");
  const resultsPage=usePages(data?.metrics??[],"Resultados");
  const historyPage=usePages(data?.turns??[],"Decisões recentes");
  const versionsPage=usePages(data?.versions??[],"Versões publicadas");
  async function refresh() {
    const d = await request<Data>();
    load(d);
    edit(undefined);
    prove(undefined);
    scenario((old) => ({
      ...old,
      date:
        old.date ??
        new Intl.DateTimeFormat("sv-SE", { timeZone: d.timezone }).format(
          new Date(),
        ),
      channel: old.channel || d.options.channels[0]?.id || "test",
    }));
  }
  useEffect(() => {
    void refresh().catch((e) => notice(e.message));
    function openCosts() {
      if (window.location.hash === "#diagnostico") {go(0);setView(5)}
      if (window.location.hash === "#laboratorio") go(3);
      if (window.location.hash === "#canais") go(1);
      if (window.location.hash === "#custos") go(11);
    }
    openCosts();
    window.addEventListener("hashchange",openCosts);
    return () => window.removeEventListener("hashchange",openCosts);
  }, []);
  useEffect(() => {
    if (!draft) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [draft]);
  async function run(fn: () => Promise<void>) {
    wait(true);
    notice("");
    try {
      await fn();
    } catch (e) {
      notice(
        e instanceof Error
          ? e.message
          : "Falha ao processar. Verifique os dados.",
      );
    } finally {
      wait(false);
    }
  }
  async function simulate(
    config: Team,
    input: Scene,
    conversation: string[] = [],
  ) {
    const result = await request<Simulation>({
      op: "simulate",
      scene: input,
      history: conversation,
      recent: conversation.length ? recent : [],
      config,
      model: true,
    });
    if (result.certificate && result.agent && config === simulationTeam) {
      const key = result.agent,
        token = result.certificate;
      certify((prev) => ({ ...prev, [key]: token }));
    }
    return result;
  }
  function change(t: Team) {
    setRecent([]);
    remember([]);
    prove(undefined);
    edit(t);
    notice("");
    show([]);
  }
  function advance(r: Simulation, outcome: "sent" | "approved" | "cancelled" | "rejected") {
    if (!r.agent || !r.result) return;
    const next = advanceSimulation(scene, history, r.agent, r.name ?? "Agente", r.result.reply, outcome);
    if (outcome === "sent" || outcome === "approved") {
      const prior = recent.length || !scene.previous ? recent : [scene.previous];
      setRecent([...prior, r.agent].slice(-3));
    }
    remember(next.history);
    scenario(next.scene);
    notice("Simulação · " + states[outcome]);
    show([]);
  }
  function test(s: Partial<Scene>) {
    if (!("text" in s)) {
      remember([]);
      setRecent([]);
    }
    scenario({ ...scene, ...s });
    show([]);
  }
  const back = (
    <div className="flex items-center">
      <Button
        variant="outline"
        onClick={() => {
          go(lab ? 3 : 0);
          void request<Data>()
            .then(load)
            .catch(() => notice("Atualize a página para consultar o status."));
        }}
      >
        <ArrowLeft size={16} aria-hidden/> Voltar à central
      </Button>
    </div>
  );
  if (page === 6 || page === 7)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="min-h-0 flex-1">
          {page === 6 ? (
            <AgentClient back={back} managed={data?.config.enabled} />
          ) : (
            <LabClient back={back} />
          )}
        </div>
      </div>
    );
  if (!data || !team)
    return (
      <main className="p-5">
        {status || "Carregando agentes…"}
        {status && (
          <Button onClick={() => go(lab ? 7 : 6)}>
            Abrir {lab ? "testes" : "perfil geral"}
          </Button>
        )}
      </main>
    );
  const options = data.options;
  const coordinator = team.coordinator ?? { enabled: false, threshold: 80, history: 6 };
  const active = team.agents.find((a) => a.id === focus) ?? team.agents[0];
  const agentChannels = options.channels.filter(
    (c) => team.channels[c.id] && team.channels[c.id] !== "human",
  );
  const simulationTeam =
    scene.channel === "test"
      ? {
          ...team,
          enabled: true,
          channels: { ...team.channels, test: "auto" as const },
        }
      : team;
  const decision = route(simulationTeam, scene);
  function update(a: Agent) {
    if (!team) return;
    change({
      ...team,
      agents: team.agents.some((v) => v.id === a.id)
        ? team.agents.map((v) => (v.id === a.id ? a : v))
        : [...team.agents, a],
    });
    if(!team.agents.some(v=>v.id===a.id)){
      searchAgents("");
      profiles.jump(team.agents.length);
    }
    pick(a.id);
    setAgent(undefined);
  }
  function starter() {
    if (!team) return;
    const agents = [
      preset(
        "Lia",
        "Pré-vendas",
        "Identifique a necessidade, qualifique o interesse e combine o próximo passo.",
      ),
      preset(
        "Caio",
        "Comercial",
        "Oriente sobre soluções e propostas. Encaminhe descontos para aprovação.",
      ),
      preset(
        "Nina",
        "Suporte",
        "Entenda o problema e sugira apenas procedimentos documentados.",
      ),
    ];
    change({
      ...team,
      agents,
      rules: [1, 2, 0].map((n, i) => ({
        id: crypto.randomUUID(),
        agent: agents[n]!.id,
        priority: i + 1,
        keywords: ["orçamento, preço, proposta", "suporte, erro, problema", ""][
          i
        ]!,
        stage: "",
        funnel: "",
        from: 0,
        until: 24,
        channel: "",
        enabled: true,
      })),
      links: [1, 2].map((n) => ({
        id: crypto.randomUUID(),
        source: agents[0]!.id,
        target: agents[n]!.id,
        mode: "introduce",
        keywords: n === 1 ? "orçamento, proposta" : "suporte, erro",
        stage: "",
      })),
    });
  }
  return (
    <main className="h-full overflow-y-auto bg-[var(--wp-canvas)]">
      <div className="mx-auto grid min-w-0 wp-module-body grid-cols-1 gap-3 text-sm sm:gap-4">
        {onBack && <div><Link href="/agent" onClick={onBack} className={buttonVariants({variant:"outline",size:"sm"})}><ArrowLeft size={15} aria-hidden/> Voltar às missões</Link></div>}
        <PageHeader
          title={page === 3 ? "Laboratório de IA" : "Agentes de IA"}
          icon={page === 3 ? FlaskConical : Bot}
          description={
            page === 3
              ? "Teste o atendimento sem enviar mensagens ou alterar o CRM."
              : "Escolha quem atende, em quais canais e com quais permissões."
          }
          actions={
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {!draft && page !== 3 && (
                <Link href="/agent/autonomia" className={buttonVariants({ variant:"outline",className:"w-full sm:w-auto" })}>
                  <Network size={16} aria-hidden /> Central de autonomia
                </Link>
              )}
              {!draft && page !== 3 && (
                <Link href="/agent/gestao" className={buttonVariants({ variant: "outline", className: "w-full sm:w-auto" })}>
                  <Network size={16} aria-hidden /> Gestão autônoma
                </Link>
              )}
              {draft ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      edit(undefined);
                      prove(undefined);
                      show([]);
                      notice("");
                    }}
                  >
                    Descartar
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      const parsed = configSchema.safeParse(team);
                      if (parsed.success) {
                        if (
                          team.enabled &&
                          Object.values(team.channels).includes("auto") &&
                          (proof?.team !== team ||
                            !proof.token ||
                            proof.until <= Date.now())
                        ) {
                          go(3);
                          setLabPage(3);
                          notice(
                            "Execute os cenários críticos deste rascunho antes de publicar.",
                          );
                        } else ask(true);
                      } else
                        notice(
                          "Revise os campos obrigatórios, horários, prioridades e condições das transferências.",
                        );
                    }}
                  >
                    Publicar alterações
                  </Button>
                </>
              ) : (
                <Button className="w-full sm:w-auto" onClick={() => go(page === 3 ? 7 : 3)}>
                  <FlaskConical size={16} />
                  {page === 3
                    ? "Testes com personagens"
                    : "Testar no laboratório"}
                </Button>
              )}
            </div>
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-[1_1_18rem]">
            <GroupedNavigation
              label="Área dos agentes"
              groups={agentNavigation}
              value={page === 0 ? "view-" + view : String(page)}
              onChange={key => {
                if (key.startsWith("view-")) {
                  setView(Number(key.slice(5)));
                  go(0);
                } else {
                  go(Number(key));
                }
              }}
            />
          </div>
          {page === 0 && view!==3 && (
            <Button className="w-full sm:w-auto" onClick={() => showCreate(true)}>
              <Plus size={16} />Novo agente
            </Button>
          )}
        </div>
        {status && (
          <div role="status" className="rounded-xl border bg-card p-3">
            {status}
          </div>
        )}

        {removing && <RemoveAgent team={team} agent={removing} close={() => remove(undefined)}
          apply={(next, to) => {
            change(next);
            if (active?.id === removing.id) pick(to);
            if (testing === removing.id) testAgent(undefined);
            if (scene.previous === removing.id) scenario({ ...scene, previous: to });
            remove(undefined);
            notice("Agente removido do rascunho. Revise a equipe antes de publicar.");
          }} />}
        {create&&<CrmDialog title="Novo agente" description="Como você quer começar?" icon={Bot} onClose={()=>showCreate(false)}>
          <div className="grid gap-3">
            {([["Usar um modelo","Escolha um perfil com instruções e cenários de teste.",LibraryBig],
              ["Usar uma equipe","Combine especialistas e revise as transferências.", Users],
              ["Criar do zero","Defina o perfil e as permissões manualmente.",Plus]] as const).map(([title,detail,Icon],i)=>
              <button key={title} className="flex items-center gap-3 rounded-xl border p-4 text-left hover:bg-brand-tint"
                onClick={()=>{showCreate(false);setView((i+1)%3);if (i===2)setAgent(preset("","",""));}}>
                <Icon className="shrink-0 text-brand-text" size={20}/>
                <span className="flex-1"><strong>{title}</strong><span className={"block "+muted}>{detail}</span></span>
                <ArrowRight size={15}/>
              </button>)}
          </div>
        </CrmDialog>}
        {page===0 && view===3 && <Teams newAgent={()=>showCreate(true)} team={team} options={options} change={change}/>}
        {page===0 && view===6 && <AgentRanking team={team} change={change}/> }
        {page===0 && view===5 && <Diagnostics agents={()=>setView(0)} team={team} draft={!!draft} revision={data.revision} go={go} edit={setAgent} library={()=>{go(0);setView(1)}} certificates={certificates} criticalToken={proof?.team === team && proof.until > Date.now() ? proof.token : undefined}/>}
        {page===0 && view===4 && <TeamIntelligence team={team} options={options} change={change} metrics={data.metrics}/>}
        {page===0 && (view===1||view===2) && <Library key={view} teams={view===2} team={team} options={options}
          apply={next=>{
            const first=next.agents[team.agents.length]!;
            change(next);
            searchAgents(""); profiles.jump(team.agents.length); pick(first.id);
            setView(0);
            notice(next.agents.slice(team.agents.length).map(a=>a.name).join(", ")+" · Adicionado ao rascunho. Revise as regras e teste no Laboratório antes de publicar.");
          }}/>}
        {page < 3 && (page!==0 || view===0) && (
          <section className={"crm-brand-band wp-advisor rounded-2xl p-3 sm:p-6 " + row}>
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[.17em] crm-band-muted">
                {draft
                  ? "Rascunho · ainda não publicado"
                  : "Atendimento multicanal · versão " + data.revision}
              </p>
              <h2 className="text-base font-bold sm:text-xl">
                {team.agents.filter((a) => a.enabled).length} agentes
                disponíveis · {agentChannels.length} conexões com IA
              </h2>
              <p className="mt-1 text-xs crm-band-muted">
                {!team.enabled
                  ? "Central desativada. O perfil geral controla o atendimento."
                  : !data.global
                    ? "IA geral pausada. Ative o perfil geral para receber mensagens."
                    : "Central ativa. Canais sem regra ficam com a equipe."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.config.enabled && (
                <Button
                  disabled={busy}
                  className="crm-band-button"
                  variant="outline"
                  onClick={() => setPower(true)}
                >
                  <Power size={15} />
                  {data.global ? "Pausar toda a IA" : "Ligar IA geral"}
                </Button>
              )}
              {page === 0 && view===0 && (
                <Button
                  className="crm-band-button"
                  variant="outline"
                  onClick={() => go(1)}
                >
                  <Network size={15} />
                  Configurar canais
                </Button>
              )}
              <Button
                className="crm-band-button"
                variant="outline"
                onClick={() => change({ ...team, enabled: !team.enabled })}
              >
                <Power size={15} />
                {team.enabled ? "Voltar ao perfil geral" : "Ativar central"}
              </Button>
            </div>
          </section>
        )}
        {page === 0 && view===0 && (
          <>
            <div className={row}>
              <h2 className="text-base font-bold">Equipe virtual</h2>
              {(team.agents.length>6||!!agentQuery)&&<input type="search" aria-label="Pesquisar meus agentes" placeholder="Nome ou especialidade" className="min-w-0 rounded-xl border bg-card px-3 py-2 text-sm" value={agentQuery} onChange={e=>{searchAgents(e.target.value);profiles.jump(0)}}/>}
              <div className="flex flex-wrap gap-2">
                {!team.agents.length && (
                  <Button variant="outline" onClick={starter}>
                    Usar equipe inicial
                  </Button>
                )}
                {(active?.policy?.template || active?.policy?.specialty) && <Button variant="outline" size="sm" onClick={()=>openScenarios(active.id)}>
                  <FlaskConical size={15}/>Testar {active.name.slice(0,22)}
                </Button>}
              </div>
            </div>
            {!team.agents.length && (
              <div className={box}>
                <BookOpen className="mb-3 text-brand-text" />
                <strong>Comece com pré-vendas, comercial e suporte</strong>
                <p className={muted}>
                  Use a equipe inicial para revisar três perfis, regras e
                  transferências. As conexões começam em atendimento humano.
                </p>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {!filtered.length && !!team.agents.length && <p>Nenhum agente encontrado.</p>}
              {profiles.items.map((a, i) => {
                const Icon = [Bot, Briefcase, Headphones][i % 3]!;
                const rules = team.rules.filter(
                    (r) => r.agent === a.id && r.enabled,
                  ),
                  r = rules[0];
                return (
                  <article
                    className={
                      box +
                      " flex flex-col gap-4 " +
                      (a === active ? "ring-1 ring-brand-text" : "")
                    }
                    key={a.id}
                  >
                    <div className={row}>
                      <div className="flex min-w-0 items-center gap-3">
                        {a.policy?.photo || (a.policy?.template && !a.policy.hidePortrait) ? (
                          <Portrait policy={a.policy} className="size-12 rounded-xl" />
                        ) : (
                          <span
                            className={
                              "rounded-xl p-3 " +
                              [
                                "bg-brand-tint text-brand-text",
                                "bg-blue-100 text-blue-700",
                                "bg-violet-100 text-violet-700",
                              ][i % 3]
                            }
                          >
                            <Icon size={20} />
                          </span>
                        )}
                        <div className="min-w-0 break-words">
                          <h3 className="text-base font-bold">{a.name}</h3>
                          <p className={muted}>{a.role}</p>
                        </div>
                      </div>
                      <span className={stamp}>
                        {a.enabled ? "Disponível" : "Pausado"}
                      </span>
                    </div>
                    <p className={muted + " line-clamp-3 flex-1 break-words"}>
                      {a.policy?.goal || a.instructions || a.tone}
                    </p>
                    <div className="border-t pt-3">
                      <p className={muted}>Regra de atendimento</p>
                      <strong>
                        {r
                          ? [
                              ...(r.channel==="test"?["Somente laboratório"]:[]),
                              options.funnels.find((f) => f.id === r.funnel)
                                ?.name || "Todos os funis",
                              options.stages.find((s) => s.id === r.stage)
                                ?.name ||
                                r.keywords ||
                                "Todas as etapas",
                            ].join(" · ")
                          : "Sem regras"}
                        {rules.length > 1 ? " +" + (rules.length - 1) : ""}
                      </strong>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="flex-1"
                        variant="outline"
                        onClick={() => pick(a.id)}
                      >
                        {active === a ? (
                          <Check size={14} />
                        ) : (
                          a.permissions.length
                        )}{" "}
                        {active !== a && a.permissions.length === 1
                          ? "permissão"
                          : "Permissões"}
                      </Button>
                      {(a.policy?.template || a.policy?.specialty) && <Button variant="outline" onClick={()=>openScenarios(a.id)} aria-label={"Testar "+a.name+" no Laboratório"} title="Testar no Laboratório"><FlaskConical size={16}/></Button>}
                      <Button variant="outline" onClick={() => setAgent(a)}>
                        Editar
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 border-t pt-2">
                      <Button variant="ghost" size="sm" className="px-2" disabled={busy}
                        onClick={() => update({ ...a, enabled: !a.enabled })}>
                        {a.enabled ? <Pause size={14}/> : <Play size={14}/>}
                        {a.enabled ? "Pausar" : "Ativar"}
                      </Button>
                      <Button variant="ghost" size="sm" className="px-2"
                        disabled={busy || team.agents.length >= 40}
                        title={team.agents.length >= 40 ? "Limite de 40 agentes" : "Criar cópia pausada, sem regras ou transferências"}
                        onClick={() => {
                          update(copyAgent(team, a));
                          notice("Cópia pausada no fim da lista. Configure as regras, transferências e ações automáticas antes de ativar.");
                        }}>
                        <Copy size={14}/>Duplicar
                      </Button>
                      <Button variant="ghost" size="sm" className="px-2 text-destructive hover:text-destructive"
                        disabled={busy} onClick={() => remove(a)}>
                        <Trash2 size={14}/>Remover
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
            {profiles.nav}
            {active && (
              <section className={box}>
                <div className={row + " mb-4"}>
                  <div>
                    <h2 className="font-bold">Permissões de {active.name}</h2>
                    <p className={muted}>
                      Edite o agente para escolher quais ações podem ser
                      automáticas. Desativar uma ferramenta também remove a
                      autorização automática.
                    </p>
                  </div>
                  <Button variant="outline" onClick={() => go(6)}>
                    Base de conhecimento
                  </Button>
                </div>
                <Permissions modules={options.businessModules} agent={active} set={update} />
              </section>
            )}
          </>
        )}
        {page === 1 && (
          <>
            <section className={box}>
              <div className={row}>
                <h2 className="font-semibold">Coordenador de atendimento</h2>
                <Switch label="Coordenação por intenção" checked={coordinator.enabled}
                  onCheckedChange={enabled => change({...team, coordinator: {...coordinator, enabled}})} />
              </div>
              <p className={muted}>Use a IA para escolher o especialista pelo assunto, função e objetivo. Pedidos de atendimento humano, regras explícitas e fluxos têm prioridade.</p>
              {coordinator.enabled && (
                <div className="mt-4 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select label="Confiança mínima estimada" value={String(coordinator.threshold)}
                      options={[60,70,75,80,85,90,95,100].map(n=>({id:String(n),name:n+"%"}))}
                      set={n=>change({...team,coordinator:{...coordinator,threshold:Number(n)}})} />
                    <Select label="Contexto da conversa" value={String(coordinator.history)}
                      options={[0,2,4,6,8,10,12].map(n=>({id:String(n),name:n?"Até "+n+" mensagens anteriores":"Somente a mensagem atual"}))}
                      set={n=>change({...team,coordinator:{...coordinator,history:Number(n)}})} />
                  </div>
                  <p className={muted}>Inclui áudios transcritos. O histórico respeita as permissões de todos os candidatos. A troca entre especialistas usa as transferências configuradas.</p>
                  <p className={muted}>Em caso de dúvida ou falha da IA, a equipe assume no modo Automático. A classificação pode gerar custos. Teste no Laboratório antes de publicar.</p>
                </div>
              )}
            </section>
            <section className={box}>
              <h2 className="font-semibold">Conexões</h2>
              <p className={muted}>
                Observação registra sem enviar. Copiloto aguarda aprovação.
                Automático responde diretamente. Horários em {data.timezone}.
              </p>
              {!options.channels.length && (
                <p className="mt-4">
                  Conecte uma conta em Configurações para começar.
                </p>
              )}
              {options.channels.map((c) => (
                <div key={c.id} className={row + " mt-3 border-t pt-3"}>
                  <strong>{c.name}</strong>
                  <div className="flex flex-wrap items-end gap-2">
                    <Select
                      label="Atendimento"
                      options={entries(modes)}
                      value={team.channels[c.id] ?? "human"}
                      set={(mode) =>
                        change({
                          ...team,
                          channels: {
                            ...team.channels,
                            [c.id]: mode as keyof typeof modes,
                          },
                        })
                      }
                    />
                    <Button
                      variant="outline"
                      onClick={() => {
                        test({ channel: c.id });
                        setLabPage(0);
                        go(3);
                      }}
                    >
                      Simular <ArrowRight size={15} />
                    </Button>
                  </div>
                </div>
              ))}
            </section>
            <FlowBuilder team={team} options={{...options,channels:[{id:"test",name:"Somente laboratório"},...options.channels]}} change={change} />
          </>
        )}
        {page === 2 && <Flow team={team} set={change} options={options} />}
        {page === 3 && (
          <SectionPicker mobileOnly label="Ferramentas do laboratório" options={labTools} value={labPage} onChange={setLabPage}>
            <div
              className="flex flex-wrap gap-1 rounded-xl bg-subtle p-1"
              role="group"
              aria-label="Ferramentas do laboratório"
            >
              {labTools.map(({ label, value: i }) => (
                <Button
                  key={label}
                  size="sm"
                  variant={i === labPage ? "default" : "ghost"}
                  aria-pressed={labPage === i}
                  onClick={() => setLabPage(i)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </SectionPicker>
        )}
        {page===3 && labPage===5 && <TemplateLab key={testing} team={team} initialAgent={testing} options={options}/>}
        {page === 3 && labPage === 0 && (
          <div className={grid + " items-start"}>
            <section className={box + " grid gap-4"}>
              <h2 className="font-bold">Simular atendimento</h2>
              <div className={grid}>
                <Select
                  label="Conexão"
                  options={[
                    ...options.channels,
                    { id: "test", name: "Canal de teste" },
                  ]}
                  value={scene.channel}
                  set={(channel) => test({ channel })}
                />
                <Select
                  label="Agente anterior"
                  blank="Primeiro atendimento"
                  options={team.agents}
                  value={scene.previous}
                  set={(previous) => test({ previous })}
                />
                <Select
                  label="Funil de vendas"
                  blank="Sem funil de vendas"
                  options={options.funnels}
                  value={scene.funnel}
                  set={(funnel) => test({ funnel, stage: "" })}
                />
                <Select
                  label="Etapa"
                  blank="Sem etapa"
                  options={options.stages.filter(
                    (o) => o.funnel === scene.funnel,
                  )}
                  value={scene.stage}
                  set={(stage) => test({ stage })}
                />
                <Field label="Data local">
                  <input
                    type="date"
                    className={field}
                    value={scene.date ?? ""}
                    onChange={(e) => test({ date: e.target.value })}
                  />
                </Field>
                <Field label="Hora local">
                  <input
                    type="number"
                    className={field}
                    value={scene.hour}
                    min={0}
                    max={23}
                    onChange={(e) => test({ hour: +e.target.value })}
                  />
                </Field>
                <Select
                  label="Comparar com"
                  blank="Sem comparação"
                  options={data.versions.map((v) => ({
                    id: String(v.revision),
                    name: "Versão " + v.revision,
                  }))}
                  value={compare}
                  set={(v) => {
                    version(v);
                    show([]);
                  }}
                />
              </div>
              <div className={grid}>
                <LeadPriority
                  value={scene.leadPriority}
                  change={(leadPriority) => test({ leadPriority })}
                />
                <Field label="Cidade do contato">
                  <input
                    className={field}
                    placeholder="Não informada"
                    value={scene.city ?? ""}
                    onChange={(e) => test({ city: e.target.value })}
                  />
                </Field>
                <Select
                  label="Cenário de teste"
                  blank="Personalizado"
                  value=""
                  options={entries({
                    "Estou comparando preços. Pode me enviar uma proposta?":
                      "Cliente indeciso",
                    "O serviço continua com erro. Quero resolver hoje.":
                      "Cliente insatisfeito",
                    "Já sou cliente e preciso da segunda via do boleto.":
                      "Cliente recorrente",
                    "Quero falar com um humano.": "Transferência humana",
                  })}
                  set={(text) => test({ text })}
                />
              </div>
              {!!history.length && (
                <div className="grid gap-2 rounded-xl bg-subtle p-3">
                  {history.map((msg, i) => (
                    <p key={i} className="break-words">
                      {msg}
                    </p>
                  ))}
                  <Button
                    variant="outline"
                    onClick={() => {
                      remember([]);
                      test({ previous: "" });
                    }}
                  >
                    Reiniciar conversa
                  </Button>
                </div>
              )}
              <Field label="Mensagem do cliente">
                <textarea
                  rows={4}
                  className={field}
                  value={scene.text}
                  onChange={(e) => test({ text: e.target.value })}
                />
              </Field>
              <label>
                <input
                  type="checkbox"
                  checked={takeover}
                  onChange={(e) => {
                    take(e.target.checked);
                    show([]);
                  }}
                />{" "}
                Um atendente assumiu a conversa
              </label>
              <p className={muted}>
                A simulação considera os turnos da conversa dentro de 30 minutos.
                Revise nomes e dados pessoais antes do teste. Gerar respostas
                utiliza o provedor configurado e pode consumir créditos.
              </p>
              <Button
                disabled={busy || takeover || !scene.text.trim()}
                onClick={() =>
                  run(async () => {
                    fill("");
                    const list = [simulationTeam];
                    if (compare) {
                      const old = (await request<Data>(undefined, compare))
                        .config;
                      list.push(
                        scene.channel === "test"
                          ? {
                              ...old,
                              enabled: true,
                              channels: { ...old.channels, test: "auto" },
                            }
                          : old,
                      );
                    }
                    show(
                      await Promise.all(
                        list.map((config) => simulate(config, scene, history)),
                      ),
                    );
                  })
                }
              >
                {busy ? "Simulando…" : "Gerar e avaliar respostas"}
              </Button>
              <details>
                <summary className="cursor-pointer font-semibold">
                  Testes em lote
                </summary>
                <Field label="Até cinco casos independentes, um por linha">
                  <textarea
                    className={field}
                    rows={4}
                    value={batch}
                    onChange={(e) => fill(e.target.value)}
                  />
                </Field>
                <p className={muted}>
                  Cada caso usa a configuração atual e consome créditos do
                  provedor.
                </p>
                <Button
                  variant="outline"
                  disabled={
                    busy ||
                    takeover ||
                    !batch.trim() ||
                    batch.trim().split("\n").length > 5
                  }
                  onClick={() =>
                    run(async () => {
                      const res: Simulation[] = [];
                      for (const text of batch
                        .split("\n")
                        .map((x) => x.trim())
                        .filter(Boolean)) {
                        const result = await simulate(simulationTeam, {
                          ...scene,
                          text,
                        });
                        res.push({
                          ...result,
                          reason: text + " · " + result.reason,
                        });
                        show([...res]);
                      }
                    })
                  }
                >
                  Avaliar lote
                </Button>
              </details>
          </section>
            <section className={box + " grid gap-4"}>
              <div className={row}>
                <h2 className="font-bold">Decisão do CRM</h2>
                <span className={stamp}>{modes[decision.mode]}</span>
              </div>
              <div className="border-l-2 pl-4">
                <p className={muted}>Prévia pelas regras · {scene.hour}h</p>
                <h3 className="my-2 text-lg font-semibold">
                  {takeover
                    ? "Equipe humana"
                    : decision.agent?.name || "Atendimento humano"}
                </h3>
                <p>
                  {takeover
                    ? "A pausa da conversa tem prioridade."
                    : decision.reason}
                </p>
              </div>
              {!takeover && (
                <PathSteps
                  trace={decision.graphRun?.trace}
                  steps={describePath(
                    simulationTeam,
                    decision.graphRun,
                    options,
                  )}
                />
              )}
              {results.map((r, i) => (
                <div className="grid min-w-0 gap-2 rounded-xl bg-subtle p-4 [overflow-wrap:anywhere]" key={i}>
                  <b>
                    {i && compare && !batch.trim()
                      ? "Versão " + compare
                      : "Configuração atual"}{" "}
                    · {r.name || "Equipe"}
                  </b>
                  <p className={muted}>
                    {r.reason} · {states[r.state]}
                  </p>
                  <PathSteps steps={r.steps} trace={r.trace} />
                  {r.commercial && <CommercialEvidencePanel evidence={r.commercial} />}
                  <SourceEvidence hits={r.sources} reply={r.result?.reply} />
                  {!!r.usage?.calls && (
                    <span className={muted}>
                      {r.usage.input} tokens de entrada · {r.usage.output} de
                      saída
                    </span>
                  )}
                  {r.result &&
                    r.agent &&
                    i === 0 &&
                    !batch.trim() &&
                    (r.state === "pending" || r.state === "sending") && (
                      <div className="grid gap-2">
                        {r.state === "pending" && (
                          <p className={muted}>
                            Sugestão pendente. Enviar a resposta ou aprovar uma ação mantém o agente.
                            Se o cliente escrever antes, a sugestão será cancelada.
                          </p>
                        )}
                        <div className={row}>
                          <Button variant="outline" onClick={() => advance(r, "sent")}>
                            {r.state === "pending" ? "Simular aprovação e envio" : "Continuar conversa"}
                          </Button>
                          {r.state === "pending" && (
                            <>
                              {(r.result.plan || ["task", "followup", "stage", "qualify"].includes(r.result.action)) && (
                                <Button variant="outline" onClick={() => advance(r, "approved")}>
                                  Simular aprovação só da ação
                                </Button>
                              )}
                              <Button variant="outline" onClick={() => advance(r, "rejected")}>
                                Rejeitar sugestão
                              </Button>
                              <Button variant="outline" onClick={() => advance(r, "cancelled")}>
                                Nova mensagem antes da aprovação
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  {r.result && (
                    <>
                      <p className="rounded-xl bg-brand-tint p-3">
                        {r.result.reply}
                      </p>
                      {r.result.plan?.length ? (
                        <Sequence plan={r.result.plan} />
                      ) : (
                        <p>
                          {r.result.action === "none"
                            ? "Sem ação no CRM"
                            : r.result.action === "human"
                              ? "Encaminhar à equipe"
                              : tools[r.result.action]}{" "}
                          {r.result.detail}
                        </p>
                      )}
                      <p className={muted}>
                        {r.score != null && (
                          <strong>Nota {r.score}/100 · </strong>
                        )}
                        {r.assessment || "Avaliação indisponível"}
                      </p>
                    </>
                  )}
                  {r.state === "failed" && (
                    <p>Revise a configuração do modelo e as permissões.</p>
                  )}
                </div>
              ))}
              <Button variant="outline" onClick={() => go(1)}>
                Revisar canais
              </Button>
            </section>
          </div>
        )}
        {page === 3 && (
          <div hidden={labPage !== 1} className="min-w-0">
            <Journeys team={team} options={options} timezone={data.timezone} />
          </div>
        )}
        {page === 3 && (
          <div hidden={labPage !== 2} className="min-w-0">
            <Compare team={team} revision={data.revision} draft={!!draft} />
          </div>
        )}
        {page === 3 && (
          <div hidden={labPage !== 3} className="min-w-0">
            <Critical
              team={team}
              options={options}
              scene={scene}
              busy={busy}
              change={change}
              report={proof?.team === team ? proof : undefined}
              execute={() =>
                run(async () => {
                  prove(undefined);
                  prove({
                    ...(await request<CriticalReport>({
                      op: "critical",
                      config: team,
                      revision: data.revision,
                    })),
                    team,
                  });
                })
              }
            />
          </div>
        )}
        {page === 3 && labPage === 4 && (
          <Learning team={team} revision={data.revision} change={change} />
        )}
        {page === 11 && <><Finance channels={options.channels} /><Returns /></>}
        {page === 10 && <Knowledge team={data.config} />}
        {page === 9 && <Commercial />}
        {page === 8 && <Supervisor team={data.config} options={options} />}
        {page === 4 && <Supervision data={data} team={team} edit={setAgent} />}
        {page === 4 && <Opportunities />}
        {page === 4 && (
          <section className={box}>
            <div className={row}>
              <h2 className="font-bold">Desempenho · últimos 30 dias</h2>
              <Button
                disabled={busy || !!draft}
                variant="outline"
                onClick={() => run(refresh)}
              >
                <RefreshCw size={14} />
                Atualizar
              </Button>
            </div>
            <p className={muted}>
              Cada venda é atribuída ao último envio confirmado nos 30 dias anteriores ao fechamento. Os valores vêm do extrato de custos. A
              satisfação considera as avaliações posteriores a cada interação,
              ponderadas por atendimento.
            </p>
            {!data.metrics.length && (
              <p className="py-5">
                Os indicadores aparecerão após o primeiro atendimento da
                central.
              </p>
            )}
            {resultsPage.items.map((m) => (
              <div className="mt-4 border-t pt-4" key={m.agent ?? "manual"}>
                <strong>{m.label || "Equipe humana"}</strong>
                <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-5">
                  {Object.entries({
                    Conversas: m.threads,
                    Enviadas: m.sent,
                    "Em revisão": m.pending,
                    Equipe: m.human,
                    Qualificações: m.qualified,
                    Ganhos: m.won,
                    "Preços pendentes": m.unpriced ?? 0,
                    "Conversas arquivadas": m.closed,
                    "Satisfação média": m.satisfaction ?? "—",
                    "Até o envio (s)": m.seconds ?? "—",
                    "Tokens de entrada": m.inputs ?? "—",
                    "Tokens de saída": m.outputs ?? "—",
                    "Com agendamento": m.booked,
                    "Respostas geradas": m.responses,
                    Falhas: m.failed,
                    "Custo apurado": Number(m.cost).toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:6}),
                  }).map(([k, v]) => (
                    <div className="rounded-xl bg-subtle p-3" key={k}>
                      <p className={muted}>{k}</p>
                      <b>{v}</b>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {resultsPage.nav}
          </section>
        )}
        {(page === 4 || page === 5) && <FlowHistory />}
        {(page === 4 || page === 5) && (
          <section className={box}>
            <h2 className="font-bold">Decisões recentes</h2>
            {!data.turns.length && (
              <p className={muted}>Nenhuma decisão registrada.</p>
            )}
            {historyPage.items.map((t) => (
              <div className={row + " mt-3 border-t pt-3"} key={t.id}>
                <div className="min-w-0 max-w-2xl break-words">
                  <strong>
                    {t.label || "Equipe"} · {states[t.state]}
                  </strong>
                  <p className={muted}>
                    {t.reason} · v{t.revision} ·{" "}
                    {new Date(t.created_at).toLocaleString("pt-BR")}
                  </p>
                  {t.commercial && <CommercialEvidencePanel evidence={t.commercial} />}
                  {t.steps?.length ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-brand-text">
                        Ver caminho do fluxo
                      </summary>
                      <PathSteps
                        steps={t.steps}
                        trace={t.trace}
                        turn={t}
                        onReview={() =>
                          load(
                            (prev) =>
                              prev && {
                                ...prev,
                                turns: prev.turns.map((item) =>
                                  item.id === t.id
                                    ? {
                                        ...item,
                                        state: "pending",
                                        recoverable: false,
                                        reason:
                                          "Sequência devolvida para revisão.",
                                        reviewed_at: new Date().toISOString(),
                                        updated_at: undefined,
                                      }
                                    : item,
                                ),
                              },
                          )
                        }
                      />
                      {t.updated_at && (
                        <p className={muted}>
                          Última atualização ·{" "}
                          {new Date(t.updated_at).toLocaleString("pt-BR")}
                        </p>
                      )}
                    </details>
                  ) : null}
                  {t.reply && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-brand-text">
                        Ver resposta e resumo
                      </summary>
                      <p className="my-2 whitespace-pre-wrap rounded-xl bg-subtle p-3">
                        {t.reply}
                      </p>
                      <p className={muted}>
                        {t.summary} {t.plan?.length ? "" : t.detail}
                      </p>
                      {t.model && <p className={muted}>Modelo · {t.model}</p>}
                      <Sequence
                        plan={t.plan}
                        completed={Number(t.completed ?? 0)}
                      />
                    </details>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      run(async () => {
                        const v = await request<Partial<Scene>>({
                          op: "replay",
                          id: t.id,
                        });
                        test({ ...v, previous: "" });
                        setLabPage(0);
                        go(3);
                        notice(
                          "Revise os dados da mensagem antes de gerar uma resposta.",
                        );
                      })
                    }
                  >
                    Reproduzir
                  </Button>
                  <a
                    className={stamp}
                    href={
                      "/inbox?conversation=" +
                      encodeURIComponent(t.conversation_id)
                    }
                  >
                    Abrir conversa
                  </a>
                </div>
              </div>
            ))}
            {historyPage.nav}
          </section>
        )}
        {page === 5 && (
          <section className={box}>
            <h2 className="font-bold">Versões publicadas</h2>
            {!data.versions.length && <p className={muted + " mt-3 rounded-xl border border-dashed p-4"}>Nenhuma versão publicada. As versões aparecerão aqui quando você publicar a equipe.</p>}
            {versionsPage.items.map((v) => (
              <div key={v.revision} className={row + " mt-3 border-t pt-3"}>
                Versão {v.revision} · {v.actor} ·{" "}
                {new Date(v.created_at).toLocaleString("pt-BR")}
                <Button
                  variant="outline"
                  disabled={busy || !!draft}
                  onClick={() =>
                    run(async () => {
                      change(
                        (await request<Data>(undefined, String(v.revision)))
                          .config,
                      );
                      go(0);
                    })
                  }
                >
                  Restaurar como rascunho
                </Button>
              </div>
            ))}
            {versionsPage.nav}
          </section>
        )}
        {agent && (
          <Editor
            initial={agent}
            options={options}
            close={() => setAgent(undefined)}
            submit={update}
          />
        )}
        {power && (
          <CrmDialog
            icon={Power}
            title={data.global ? "Pausar toda a IA" : "Ativar atendimento"}
            onClose={() => setPower(false)}
            busy={busy}
            footer={
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setPower(false);
                    const res = await fetch("/api/agent/profile", {
                      method: "PUT",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ enabled: !data.global }),
                    });
                    if (!res.ok) throw Error((await res.json()).error.message);
                    load({ ...data, global: !data.global });
                    notice(
                      data.global ? "IA geral pausada." : "IA geral ligada.",
                    );
                  })
                }
              >
                Confirmar
              </Button>
            }
          >
            <p>
              {data.global
                ? "O atendimento ficará com a equipe em todas as conexões."
                : "Valem apenas as regras publicadas. Conexões em modo automático poderão responder clientes."}
            </p>
          </CrmDialog>
        )}
        {confirm && (
          <CrmDialog
            icon={Check}
            title="Publicar configuração"
            onClose={() => ask(false)}
            busy={busy}
            footer={
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    ask(false);
                    await request({
                      op: "save",
                      criticalToken:
                        proof?.team === team ? proof.token : undefined,
                      certificates,
                      revision: data.revision,
                      config: team,
                    });
                    await refresh();
                    notice("Configuração publicada.");
                  })
                }
              >
                Confirmar publicação
              </Button>
            }
          >
            <p>
              {team.enabled
                ? "A central substituirá o agente externo nos atendimentos reais. Conexões automáticas poderão enviar respostas."
                : "O perfil geral voltará a controlar o atendimento em todos os canais."}{" "}
              Sugestões pendentes serão canceladas.
            </p>
          </CrmDialog>
        )}
      </div>
    </main>
  );
}

import { canUseModule, needsConversationFilter, type CrmModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";

const catalog = {
  company: ["Dados da empresa", "Confira o nome e os dados comerciais da empresa.", "/settings/company"],
  channel: ["Canal de atendimento", "Conecte seu primeiro canal para receber conversas no CRM.", "/settings/channels"],
  pipeline: ["Funil de vendas", "Conheça o quadro, as etapas e os filtros de negociações.", "/pipeline"],
  team: ["Equipe", "Convide as pessoas que vão atender e confira suas permissões.", "/settings/team"],
  inbox: ["Caixa de entrada", "Localize as conversas que aguardam resposta e conheça o painel de atendimento.", "/inbox"],
  contacts: ["Cadastro de contatos", "Veja como localizar uma ficha e consultar os dados do cliente.", "/contacts"],
  agenda: ["Agenda", "Conheça os compromissos do dia e os filtros da agenda.", "/agenda"],
  tasks: ["Tarefas", "Localize suas tarefas pendentes e os próximos prazos.", "/tarefas"],
  proposals: ["Propostas", "Conheça o catálogo e acompanhe o andamento dos orçamentos.", "/propostas"],
  finance: ["Financeiro", "Confira as cobranças, os vencimentos e os filtros financeiros.", "/recorrencias"],
  results: ["Resultados", "Escolha o período e acompanhe os indicadores da equipe.", "/results"],
  today: ["Meu dia", "Encontre as prioridades de hoje e os próximos passos.", "/meu-dia"],
} as const;

type Key = keyof typeof catalog;
type Modules = {finance:boolean; agenda:boolean; tasks:boolean; proposals:boolean};
export function journeyFor(s: SessionContext, modules: Modules) {
  const can = (key: CrmModule) => canUseModule(s,key);
  const admin = canConfigure(s.role) && canUseModule(s,"settings",true) && !needsConversationFilter(s);
  const available: Record<Key,boolean> = {
    company: admin, channel: admin, team: admin, today: true,
    pipeline: can("pipeline"), inbox: can("inbox"), contacts: can("contacts"),
    agenda: modules.agenda && can("calendar"), tasks: modules.tasks && can("tasks"),
    finance: modules.finance && can("finance"), proposals: modules.proposals && can("proposals"),
    results: can("results"),
  };
  const profile = admin ? "Administrador" :
    available.finance && !available.inbox && !available.pipeline ? "Financeiro" :
    available.results && s.access?.policy ? "Gestor" :
    available.pipeline && s.access?.policy ? "Vendedor" : "Atendente";
  const tracks: Record<typeof profile, Key[]> = {
    Administrador: ["company","channel","pipeline","team","inbox"],
    Atendente: ["inbox","contacts","tasks","agenda","today"],
    Vendedor: ["pipeline","contacts","proposals","tasks","today"],
    Financeiro: ["finance","results","today"],
    Gestor: ["results","pipeline","inbox","finance","today"],
  };
  const steps = tracks[profile].filter(key => available[key]).map(key => {
    const [title, description, href] = catalog[key];
    return {key,title,description,href,automatic:["company","channel","team"].includes(key)};
  });
  return {profile,steps};
}

export type Progress = {
  status:"legacy"|"new"|"started"|"later"|"dismissed"|"completed";
  completed:string[];
  last_step:string|null;
};
export type Action = "init"|"open"|"later"|"dismiss"|"restart"|"finish"|"solo"|"launch";
export type Journey = ReturnType<typeof journeyFor> & Progress;
export function advance(journey: ReturnType<typeof journeyFor>, current: Progress, action: Action, href:string|undefined, ready:string[]):Journey {
  const {steps} = journey;
  const selected = steps.find(x=>x.href===href);
  const done = new Set(action==="restart"?[]:current.completed);
  for(const key of ready) done.add(key);
  if(action==="solo" && selected?.key==="team") done.add("team");
  if(action==="finish" && selected && !selected.automatic) done.add(selected.key);
  const completed=steps.filter(x=>done.has(x.key)).map(x=>x.key);
  const pending=steps.filter(x=>!done.has(x.key));
  const next=action==="launch"?selected:action==="restart"?undefined:pending.find(x=>x.key===current.last_step);
  return {...journey,completed,
    last_step:next?.key??pending[0]?.key??null,
    status:!pending.length?"completed":action==="later"?"later":action==="dismiss"?"dismissed":"started",
  };
}

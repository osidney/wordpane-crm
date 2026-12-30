import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Agenda from "@/app/(app)/agenda/page";
import { agendaEntries, type AgendaEntry } from "@/server/agenda/events";
import { agendaModuleKinds } from "@/server/agenda/module-events";
import { googleAgendaForRange } from "@/server/agenda/google-calendar";

vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: async () => ({ organizationId: "org", userId: "user" }) }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: async () => ({ timezone: "America/Sao_Paulo" }) }));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: async () => true }));
vi.mock("@/server/tasks/lists", () => ({ myTaskLists: async () => [{ id: "vendas", name: "Vendas" }] }));
vi.mock("@/server/agenda/events", () => ({ agendaEntries: vi.fn() }));
vi.mock("@/server/agenda/google-calendar", () => ({
  googleAgendaForRange: vi.fn(async () => ({ entries: [], status: "off" })),
}));
vi.mock("@/server/agenda/module-events", () => ({ agendaModuleKinds: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({push: vi.fn()}) }));
vi.mock("@/app/(app)/agenda/cancel", () => ({ RefreshAgenda: () => null, CancelMeeting: () => null, CancelSend: () => null }));

const entry = (day: string, name: string, kind: AgendaEntry["kind"], listId?: string): AgendaEntry =>
  ({ id: name, day, name, kind, time: "09:00", description: "", status: "Pendente", listId });
const events = [
  entry("2026-11-30", "Retornar contato", "task", "vendas"),
  entry("2026-12-01", "Planejar retorno", "task", "vendas"),
  entry("2026-12-01", "Tarefa pessoal", "task"),
  entry("2026-12-02", "Apresentação", "meet"),
];

describe("Google Agenda na programação do CRM", () => {
  const busy: AgendaEntry = {
    ...entry("2026-12-31", "Ocupado", "google"), id: "virada", time: "", allDay: true,
    status: "Ocupado", channel: "Google Agenda", privateEvent: true,
  };
  const timed: AgendaEntry = {
    ...busy, name: "Encontro aberto", time: "11:15", endTime: "12:30", id: "encontro", allDay: false, privateEvent: false,
  };
  beforeEach(() => {
    vi.mocked(agendaModuleKinds).mockResolvedValue(new Set());
    vi.mocked(agendaEntries).mockResolvedValue([
      { ...entry(busy.day, "Tarefa sem hora", "task"), time: "" },
      { ...entry(busy.day, "Reunião local", "meet"), owner: "Ana" },
    ]);
  });
  const render = async (vista: string, params: { responsavel?: string; origem?: string; tipo?: string } = {}) =>
    renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({ vista, data: busy.day, ...params }) }));

  it.each(["dia", "semana", "mes", "ano", "programacao"])("ordena dias inteiros, preserva horários e mantém somente leitura em %s", async (vista) => {
    vi.mocked(googleAgendaForRange).mockResolvedValueOnce({ status: "ok", entries: [timed, busy] });
    const html = await render(vista);
    const timeline = html.split('id="compromissos"')[1]!;
    expect(timeline).toContain("Dia inteiro");
    expect(timeline.indexOf("Ocupado")).toBeLessThan(timeline.indexOf("Tarefa sem hora"));
    expect(timeline.indexOf("Reunião local")).toBeLessThan(timeline.indexOf("Encontro aberto"));
    expect(timeline).toContain("11:15 – 12:30");
    const row = timeline.split('id="google-virada"')[1]!.split("</li>")[0]!;
    expect(row).toContain("Detalhes ocultos");
    expect(row).toContain('aria-label="Google"');
    expect(row).toContain("Somente leitura");
    expect(row).not.toMatch(/<a |<button/);
    expect(html).toContain("Google Agenda (2)");
  });
  it("traz o dia 31 e o dia 1º da mesma semana em uma consulta, sem compromissos do CRM ao selecionar Google", async () => {
    vi.mocked(googleAgendaForRange).mockResolvedValueOnce({
      status: "ok", entries: [busy, { ...busy, id: "ano-novo", day: "2027-01-01" }],
    });
    const html = await render("semana", { tipo: "google" });
    expect(vi.mocked(googleAgendaForRange).mock.calls.at(-1)?.slice(1)).toEqual([
      "2026-12-28", "2027-01-03", { timezone: "America/Sao_Paulo" },
    ]);
    expect(html).toContain('href="#google-virada"');
    expect(html).toContain('href="#google-ano-novo"');
    expect(html).not.toContain("Reunião local");
    expect(html).toContain("data=2027-01-01&amp;tipo=google");
  });
  it.each([{ responsavel: "Ana" }, { origem: "CRM" }])("não atribui eventos externos aos responsáveis do CRM com %o", async (params) => {
    vi.mocked(googleAgendaForRange).mockResolvedValueOnce({ status: "ok", entries: [timed] });
    const html = await render("dia", params);
    expect(html).toContain("Reunião local");
    expect(html).not.toContain("Encontro aberto");
  });
  it("mantém os compromissos locais quando a consulta falha e oculta a origem quando desligada", async () => {
    vi.mocked(googleAgendaForRange).mockResolvedValueOnce({ status: "error", entries: [] });
    const html = await render("semana");
    expect(html).toContain("Não foi possível carregar os eventos do Google Agenda");
    expect(html).toContain("Reunião local");
    expect(await render("semana")).not.toContain("Google Agenda");
  });
});

describe("Agenda diária", () => {
  beforeEach(() => vi.mocked(agendaModuleKinds).mockResolvedValue(new Set()));

  it("carrega a semana que atravessa o mês e exibe apenas o dia selecionado nos totais e na linha do tempo", async () => {
    vi.mocked(agendaEntries).mockResolvedValue(events);
    const html = renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({ vista: "dia", data: "2026-12-01" }) }));
    expect(agendaEntries).toHaveBeenCalledWith("org", "2026-11-30", "2026-12-06", "America/Sao_Paulo", "all", "user", { organizationId: "org", userId: "user" }, new Set());
    expect(html).toMatch(/aria-label="segunda-feira, 30 de novembro[^"]*1 compromisso · Tarefas"/);
    expect(html).toMatch(/aria-label="quarta-feira, 2 de dezembro[^"]*1 compromisso · Reuniões"/);
    expect(html).toContain('aria-label="Tudo" aria-description="2 compromissos no período"');
    expect(html).toContain('aria-label="Tipo de compromisso"');
    expect(html).toContain('Tudo (2)');
    expect(html).toContain('Tarefas (2)');
    expect(html).not.toContain('value="proposal"');
    expect(html).toContain("Planejar retorno");
    expect(html).not.toContain("Apresentação");
  });

  it("exibe o vencimento da proposta com atalho e oculta filtros de módulos indisponíveis", async () => {
    vi.mocked(agendaModuleKinds).mockResolvedValue(new Set(["proposal"]));
    vi.mocked(agendaEntries).mockResolvedValue([
      { ...entry("2026-12-01", "Proposta comercial", "proposal"), time: "", recordHref: "/propostas?id=123", recordLabel: "Abrir proposta" },
      entry("2026-12-01", "Discussão com o cliente", "meet"),
    ]);
    const html = renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({ vista: "dia", data: "2026-12-01", tipo: "proposal" }) }));
    expect(html).toMatch(/aria-label="Propostas" aria-description="1 /);
    expect(html).toContain('href="/propostas?id=123"');
    expect(html).not.toContain('aria-label="Campanhas"');
    expect(html).not.toContain("Discussão com o cliente");
  });

  it("aplica a lista aos indicadores, à navegação e às tarefas detalhadas", async () => {
    vi.mocked(agendaEntries).mockResolvedValue(events);
    const html = renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({ vista: "dia", data: "2026-12-01", tipo: "task", lista: "vendas" }) }));
    expect(html).toMatch(/aria-label="terça-feira, 1 de dezembro[^"]*1 compromisso · Tarefas"/);
    expect(html).toMatch(/aria-label="quarta-feira, 2 de dezembro[^"]*0 compromissos"/);
    expect(html).toContain("data=2026-11-30&amp;tipo=task&amp;lista=vendas");
    expect(html).toContain("Planejar retorno");
    expect(html).not.toContain("Tarefa pessoal");
  });
});

describe("Leitura da agenda", () => {
  beforeEach(() => vi.mocked(agendaModuleKinds).mockResolvedValue(new Set()));

  it.each(["dia", "semana", "mes", "ano"])("mantém a lista vazia acessível em %s", async (vista) => {
    vi.mocked(agendaEntries).mockResolvedValue([]);
    const html = renderToStaticMarkup(await Agenda({searchParams: Promise.resolve({vista, data: "2026-12-16"})}));
    expect(html).toContain('href="#compromissos"');
    expect(html).toContain('id="compromissos" tabindex="-1"');
    expect(html).toContain("Nenhum compromisso neste período");
    expect(html).toMatch(/aria-label="quarta-feira, 16 de dezembro[^"]*data selecionada · 0 compromissos/);
  });

  it.each(["dia", "semana", "mes", "ano"])("preserva os detalhes e as ações em um dia cheio na vista %s", async (vista) => {
    const name = "Confirmar reunião " + "X".repeat(150);
    vi.mocked(agendaEntries).mockResolvedValue(Array.from({ length: 32 }, (_, i) => ({
      ...entry("2026-12-16", name, "task"), id: "t" + i, status: "Atrasada", description: "Revisar contrato",
      conversation: "c-" + i, listName: "Comercial", time: i === 31 ? "" : "09:00",
    })));
    const html = renderToStaticMarkup(await Agenda({searchParams: Promise.resolve({vista, data: "2026-12-16"})}));
    expect(html).toMatch(/data selecionada · 32 compromissos · Tarefas/);
    expect(html).toContain("Sem horário");
    expect(html).toContain("Lista · Comercial");
    expect(html).toContain("Revisar contrato");
    expect(html).toContain("Atrasada");
    expect(html).toContain('href="/tarefas?tarefa=t31"');
    expect(html).toContain('href="/inbox?conversation=c-31"');
    expect(html.split('id="compromissos"')[1]?.split(name).length).toBe(33);
    if (vista === "mes") expect(html).toContain("+30 compromissos");
    if (vista === "semana") expect(html).toContain("+28 compromissos");
  });
});

describe("Programação integrada",()=>{
 it("filtra pelo canal secundário, mantém origem e atravessa o ano",async()=>{
 vi.mocked(agendaModuleKinds).mockResolvedValue(new Set());
 vi.mocked(agendaEntries).mockResolvedValue([{...entry("2026-12-31","Natal","social"),status:"Agendada",automatic:true,recordHref:"/marketing?post=post-1",recordLabel:"Ver publicação",channels:["Instagram","Facebook"]},entry("2026-12-31","Reunião de equipe","meet")]);
 const html=renderToStaticMarkup(await Agenda({searchParams:Promise.resolve({vista:"programacao",data:"2026-12-31",canal:"Facebook"})}));
 expect(vi.mocked(agendaEntries).mock.calls.at(-1)?.slice(1,3)).toEqual(["2026-12-31","2027-01-06"]);
 expect(html).toContain("Natal");expect(html).toContain("/marketing?post=post-1");expect(html).not.toContain("Reunião de equipe");
 expect(html).toContain("canal=Facebook");
 });
 it("preserva trinta dias para contratos e não mistura outros tipos",async()=>{
 vi.mocked(agendaEntries).mockResolvedValue([entry("2026-12-02","Plano ativo","contract"),entry("2026-12-03","Outro compromisso","meet")]);
 const html=renderToStaticMarkup(await Agenda({searchParams:Promise.resolve({vista:"programacao",data:"2026-12-01",prazo:"30",tipo:"contract"})}));
 expect(vi.mocked(agendaEntries).mock.calls.at(-1)?.[2]).toBe("2026-12-30");
 expect(html).toContain("Plano ativo");expect(html).not.toContain("Outro compromisso");
 });
});

it("seleciona no mês sem perder filtros e limita a lateral à data selecionada", async () => {
  vi.mocked(agendaModuleKinds).mockResolvedValue(new Set());
  vi.mocked(agendaEntries).mockResolvedValue(events);
  const html = renderToStaticMarkup(await Agenda({searchParams:Promise.resolve({
    vista:"mes",data:"2026-12-01",tipo:"task",lista:"vendas"
  })}));
  const panel = html.split('id="programacao-dia"')[1]?.split("</aside>")[0];
  expect(panel).toContain("Planejar retorno");
  expect(panel).not.toContain("Retornar contato");
  expect(panel).not.toContain("Tarefa pessoal");
  expect(html).toContain("vista=mes&amp;data=2026-12-02&amp;tipo=task&amp;lista=vendas");
  expect(panel).toContain("vista=dia&amp;data=2026-12-01&amp;tipo=task&amp;lista=vendas");
  expect(html).toContain("Compromissos do mês");
});

describe("Grade semanal da Agenda", () => {
  beforeEach(() => vi.mocked(agendaModuleKinds).mockResolvedValue(new Set()));

  it("mantém horários extremos, eventos simultâneos e itens sem horário acessíveis no fim de semana",async()=>{
    vi.mocked(agendaEntries).mockResolvedValue([
      {...entry("2026-12-19","Abertura","task"),time:"03:15",id:"abertura"},
      {...entry("2026-12-19","Visita","task"),time:"03:30",id:"visita"},
      {...entry("2026-12-20","Sem horário","charge"),time:"",id:"cobranca"},
      {...entry("2026-12-20","Fechamento","message"),time:"23:50",id:"fechamento"},
    ]);
    const html=renderToStaticMarkup(await Agenda({searchParams:Promise.resolve({data:"2026-12-19"})}));
    expect(html).toContain('aria-label="Visão da semana"');
    expect(html).toContain("03:15");
    expect(html).toContain("23:50");
    expect(html).toContain("3 compromissos fora da faixa das 8h às 18h");
    expect(html).toContain('href="#grade-hora-3"');
    expect(html).toContain('id="grade-hora-3"');
    expect(html).toContain('href="#task-abertura"');
    expect(html).toContain('href="#task-visita"');
    expect(html).toContain('href="#charge-cobranca"');
    expect(html).toContain('href="#message-fechamento"');
  });
  it("preserva o filtro da lista ao trocar a data e não inclui a primeira reunião de outro filtro",async()=>{
    vi.mocked(agendaEntries).mockResolvedValue([...events,
      {...entry("2026-12-02","Reunião privada","meet"),isTest:false,canCancel:true,instant:Date.now()+60000}]);
    const html=renderToStaticMarkup(await Agenda({searchParams:Promise.resolve({vista:"semana",data:"2026-12-01",tipo:"task",lista:"vendas"})}));
    expect(html).toContain("vista=semana&amp;data=2026-12-03&amp;tipo=task&amp;lista=vendas");
    expect(html).not.toContain("Reunião privada");
    expect(html).not.toContain("Tarefa pessoal");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Agenda from "@/app/(app)/agenda/page";
import { agendaEntries, type AgendaEntry } from "@/server/agenda/events";
import { agendaModuleKinds } from "@/server/agenda/module-events";

vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: async () => ({ organizationId: "org", userId: "user" }) }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: async () => ({ timezone: "America/Sao_Paulo" }) }));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: async () => true }));
vi.mock("@/server/tasks/lists", () => ({ myTaskLists: async () => [{ id: "vendas", name: "Vendas" }] }));
vi.mock("@/server/agenda/events", () => ({ agendaEntries: vi.fn() }));
vi.mock("@/server/agenda/module-events", () => ({ agendaModuleKinds: vi.fn() }));
vi.mock("@/app/(app)/agenda/list-filter", () => ({ ListFilter: () => null }));
vi.mock("@/app/(app)/agenda/cancel", () => ({ RefreshAgenda: () => null, CancelMeeting: () => null, CancelSend: () => null }));

const entry = (day: string, name: string, kind: AgendaEntry["kind"], listId?: string): AgendaEntry =>
  ({ id: name, day, name, kind, time: "09:00", description: "", status: "Pendente", listId });
const events = [
  entry("2026-11-30", "Retornar contato", "task", "vendas"),
  entry("2026-12-01", "Planejar retorno", "task", "vendas"),
  entry("2026-12-01", "Tarefa pessoal", "task"),
  entry("2026-12-02", "Apresentação", "meet"),
];

describe("Agenda diária", () => {
  beforeEach(() => vi.mocked(agendaModuleKinds).mockResolvedValue(new Set()));

  it("carrega a semana que atravessa o mês e exibe apenas o dia selecionado nos totais e na linha do tempo", async () => {
    vi.mocked(agendaEntries).mockResolvedValue(events);
    const html = renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({ vista: "dia", data: "2026-12-01" }) }));
    expect(agendaEntries).toHaveBeenCalledWith("org", "2026-11-30", "2026-12-06", "America/Sao_Paulo", "all", "user", { organizationId: "org", userId: "user" }, new Set());
    expect(html).toMatch(/aria-label="segunda-feira, 30 de novembro[^"]*1 compromisso · Tarefas"/);
    expect(html).toMatch(/aria-label="quarta-feira, 2 de dezembro[^"]*1 compromisso · Reuniões"/);
    expect(html).toContain('aria-label="Tudo" aria-description="2 compromissos no período"');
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

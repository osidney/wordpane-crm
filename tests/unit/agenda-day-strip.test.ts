import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Agenda from "@/app/(app)/agenda/page";
import { agendaEntries, type AgendaEntry } from "@/server/agenda/events";

vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: async () => ({ organizationId: "org", userId: "user" }) }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: async () => ({ timezone: "America/Sao_Paulo" }) }));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: async () => true }));
vi.mock("@/server/tasks/lists", () => ({ myTaskLists: async () => [{ id: "vendas", name: "Vendas" }] }));
vi.mock("@/server/agenda/events", () => ({ agendaEntries: vi.fn() }));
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
  it("carrega a semana que atravessa o mês e exibe apenas o dia selecionado nos totais e na linha do tempo", async () => {
    vi.mocked(agendaEntries).mockResolvedValue(events);
    const html = renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({ vista: "dia", data: "2026-12-01" }) }));
    expect(agendaEntries).toHaveBeenCalledWith("org", "2026-11-30", "2026-12-06", "America/Sao_Paulo", "all", "user", { organizationId: "org", userId: "user" });
    expect(html).toMatch(/aria-label="segunda-feira, 30 de novembro[^"]*1 compromisso · Tarefas"/);
    expect(html).toMatch(/aria-label="quarta-feira, 2 de dezembro[^"]*1 compromisso · Reuniões"/);
    expect(html).toContain('aria-label="Tudo" aria-description="2 compromissos no período"');
    expect(html).toContain("Planejar retorno");
    expect(html).not.toContain("Apresentação");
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

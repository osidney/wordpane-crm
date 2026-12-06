import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";

const mocks = vi.hoisted(() => ({
  sql: vi.fn(),
  modules: vi.fn(),
  usage: vi.fn(),
  mailboxes: vi.fn(),
  ai: vi.fn(),
  audio: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: () => null }));
vi.mock("@/server/analytics/period", () => ({ businessTimezone: () => "America/Sao_Paulo" }));
vi.mock("@/server/modules/catalog", () => ({ modulesFor: mocks.modules }));
vi.mock("@/server/prospecting/apify", () => ({ apifyUsage: mocks.usage }));
vi.mock("@/server/mailbox/access", () => ({
  mailboxAdmin: () => false,
  mailboxes: mocks.mailboxes,
}));
vi.mock("@/server/ai/settings", () => ({ vistaAjustesIa: mocks.ai }));
vi.mock("@/server/ai/audio-credentials", () => ({ audioSettingsView: mocks.audio }));

import { integrationOverview } from "@/server/settings/integration-overview";

const session: SessionContext = {
  organizationId: "org_our",
  userId: "team_user",
  role: "admin",
  access: {
    memberId: "team_member",
    confidential: false,
    policy: { scope: "all", triage: true, modules: { settings: "read" }, actions: [] },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sql.mockResolvedValue([]);
  mocks.modules.mockResolvedValue([
    { id: "mailbox", active: true },
    { id: "prospecting", active: true },
  ]);
  mocks.ai.mockResolvedValue({
    activa: true,
    credencial: {
      baseUrl: "https://api.openai.com/v1",
      modelo: "gpt-example",
      tokenLast4: "ABCD",
      motivo: "Motivo interno",
    },
  });
  mocks.audio.mockResolvedValue({
    transcript: true,
    summary: true,
    speechModel: "whisper-example",
    summaryModel: "summary-example",
    speechProvider: "openrouter",
    summaryProvider: "openai",
    credentials: { openrouter: { last4: "EFGH", source: "audio" }, openai: null },
  });
});

describe("visão geral das integrações", () => {
  it("mostra o estado e os modelos sem expor detalhes da chave", async () => {
    const result = await integrationOverview(session);
    expect(result.providers[0]?.facts).toContainEqual({ label: "Provedor", value: "OpenAI" });
    expect(result.providers[1]?.state.label).toBe("Chave pendente");
    expect(JSON.stringify(result)).not.toMatch(/ABCD|EFGH|Motivo interno/);
    expect(result.providers.every(card => !card.href)).toBe(true);
    expect(mocks.sql).toHaveBeenCalledWith(expect.anything(), session.organizationId);
  });

  it("usa o escopo da caixa de e-mail e omite a pesquisa sem permissão", async () => {
    const viewer: SessionContext = {
      ...session,
      access: {
        ...session.access!,
        policy: { ...session.access!.policy!, modules: { settings: "read", mailbox: "read" } },
      },
    };
    mocks.mailboxes.mockResolvedValue([
      { canSend: false, syncedAt: "2026-12-06 16:00:00+00", error: "Mensagem interna" },
      { canSend: false, syncedAt: new Date("2026-12-06T15:59:00Z"), error: null },
      { canSend: false, syncedAt: "infinity", error: null },
    ]);
    const result = await integrationOverview(viewer);
    expect(mocks.mailboxes).toHaveBeenCalledWith(viewer);
    expect(mocks.usage).not.toHaveBeenCalled();
    expect(result.research).toEqual([]);
    expect(result.apps).toMatchObject([{
      id: "mailbox",
      href: "/emails",
      state: { tone: "attention" },
      facts: [
        { label: "Contas que você pode acessar", value: "3" },
        { label: "Contas em que você pode enviar", value: "0" },
        { label: "Última sincronização", value: "06/12/2026, 13:00" },
      ],
    }]);
    expect(JSON.stringify(result)).not.toContain("Mensagem interna");
  });

  it("formata a conclusão do briefing retornada como texto pelo banco", async () => {
    const viewer: SessionContext = { ...session, role: "owner" };
    mocks.modules.mockResolvedValue([{ id: "prospecting", active: true }]);
    mocks.usage.mockResolvedValue({ configured: false });
    mocks.sql.mockImplementation((query: TemplateStringsArray) => Promise.resolve(
      query[0]?.includes("from prospect_research_job")
        ? [{ status: "complete", completedAt: "2026-12-06 17:00:00+00" }]
        : [],
    ));
    const result = await integrationOverview(viewer);
    expect(result.research.find(card => card.id === "research")?.facts).toContainEqual({
      label: "Último briefing finalizado", value: "06/12/2026, 14:00",
    });
  });
});

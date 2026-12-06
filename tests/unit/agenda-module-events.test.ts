import { describe, expect, it, vi } from "vitest";
import { moduleEntries } from "@/server/agenda/module-events";

const { legalAgendaRows } = vi.hoisted(() => ({ legalAgendaRows: vi.fn(async () => []) }));
vi.mock("@/server/legal/service", () => ({ legalAgendaRows }));

vi.mock("@/lib/db", () => ({
  getSql: () => async () => [
    {
      id: "campaign-1",
      name: "Campanha de demonstração",
      state: "completed",
      eventAt: "2026-12-05 17:45:00+00",
      started: true,
      hasWindow: false,
    },
  ],
}));

describe("Compromissos comerciais da Agenda", () => {
  it("consulta compromissos jurídicos somente no contexto de um membro", async () => {
    const range = {
      org: "org",
      from: "2026-12-05",
      to: "2026-12-05",
      start: new Date("2026-12-05T03:00:00Z"),
      end: new Date("2026-12-06T03:00:00Z"),
      timezone: "America/Sao_Paulo",
      filter: "legal",
      kinds: new Set(["legal"] as const),
    };
    await expect(moduleEntries(range)).resolves.toEqual([]);
    expect(legalAgendaRows).not.toHaveBeenCalled();

    const viewer = { userId: "advogado", organizationId: "org", role: "member" };
    await moduleEntries({ ...range, viewer, myDay: { team: false, memberId: "member", proposalsThrough: range.to } });
    expect(legalAgendaRows).toHaveBeenCalledWith(viewer, range.start, range.end, range.timezone, true);
  });

  it("converte o horário retornado pelo PostgreSQL para o fuso da agenda", async () => {
    const entries = await moduleEntries({
      org: "org",
      from: "2026-12-05",
      to: "2026-12-05",
      start: new Date("2026-12-05T03:00:00Z"),
      end: new Date("2026-12-06T03:00:00Z"),
      timezone: "America/Sao_Paulo",
      filter: "campaign",
      kinds: new Set(["campaign"]),
    });
    expect(entries).toMatchObject([{
      kind: "campaign",
      day: "2026-12-05",
      time: "14:45",
      status: "Concluída",
      recordHref: "/campanhas?campanha=campaign-1",
    }]);
  });
});

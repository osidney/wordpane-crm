import { describe, expect, it, vi } from "vitest";
import { moduleEntries } from "@/server/agenda/module-events";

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

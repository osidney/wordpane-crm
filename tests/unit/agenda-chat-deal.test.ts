import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { createSessionBooking } from "@/server/agenda/service";

const ctx = vi.hoisted(() => ({
  deals: [] as { id: string; stageId: string }[],
  booking: {} as Record<string, unknown>,
  filter: undefined as SQL | undefined,
  move: vi.fn(),
}));
vi.mock("@/server/agenda/settings", () => ({
  getSettings: async () => ({ slotMinutes: 30, timezone: "UTC", connector: "google" }),
}));
vi.mock("@/server/agenda/availability", () => ({
  findSlot: async (_org: string, startUtc: string) => ({startUtc}),
}));
vi.mock("@/server/agenda/offers", () => ({clearOffers: async () => {}}));
vi.mock("@/server/agenda/connectors", () => ({
  bindConnector: async () => ({ createMeeting: async () => ({joinUrl: "https://meet.test"}) }),
}));
vi.mock("@/server/leads/stage-history", () => ({moveLeadToStage: ctx.move}));
vi.mock("@/server/events/bus", () => ({publish: vi.fn()}));
vi.mock("@/lib/db", async () => {
  const schema = await import("@/lib/db/schema");
  const stages = ["start", "next", "won", "other"].map(id => ({
    id, kind: id === "won" ? "won" : "open", funnelId: "funnel",
  }));
  return { schema, getDb: () => ({
    select: () => ({ from: (table: unknown) => ({ where: (filter: SQL) => {
      if (table === schema.lead) ctx.filter = filter;
      const rows = table === schema.lead ? ctx.deals
        : table === schema.conversation ? [{contactId: "contact", isTest: false}] : [{name: "Teste"}];
      return { limit: (limit: number) => rows.slice(0, limit), orderBy: () => stages };
    }})}),
    insert: () => ({ values: (value: Record<string, unknown>) => ({
      returning: () => [ctx.booking = value],
    })}),
    update: () => ({ set: () => ({where: () => ({returning: () => [ctx.booking]})})}),
  })};
});

const create = (leadId?: string | null) => createSessionBooking({
  organizationId: "org", conversationId: "chat", leadId,
  startUtc: "2026-10-07T15:00:00.000Z", source: "manual", requireOffer: false,
});
describe("agendamentos da conversa por negociação", () => {
  beforeEach(() => {
    ctx.move.mockClear();
    ctx.booking = {};
    ctx.deals = [{id: "site", stageId: "start"}];
    ctx.filter = undefined;
  });
  it("vincula e avança apenas o cartão selecionado no contato e empresa", async () => {
    await create("site");
    const query = new PgDialect().sqlToQuery(ctx.filter!);
    expect(query.params).toEqual(["org", "contact", "site"]);
    expect(query.sql).toContain('"removed_from_funnel_at" is null');
    expect(ctx.booking.leadId).toBe("site");
    expect(ctx.move).toHaveBeenCalledWith(expect.objectContaining({
      leadId: "site", expectedStageId: "start", toStageId: "next",
    }));
  });
  it("rejeita um cartão indisponível sem criar reunião ou usar o principal", async () => {
    ctx.deals = [];
    await expect(create("outro")).rejects.toMatchObject({code: "not_found"});
    expect(ctx.booking).toEqual({});
    expect(ctx.move).not.toHaveBeenCalled();
  });
  it("sem escolha, mantém apenas o contato se houver mais de um cartão", async () => {
    ctx.deals.push({id:"trafego", stageId:"start"});
    await create();
    expect(ctx.booking).toMatchObject({contactId:"contact", leadId:null});
    expect(ctx.move).not.toHaveBeenCalled();
  });
  it("preserva o vínculo automático quando há só um cartão", async () => {
    await create();
    expect(ctx.booking.leadId).toBe("site");
  });
  it("sem permissão para o funil, nem consulta nem movimenta cartões", async () => {
    await create(null);
    expect(ctx.filter).toBeUndefined();
    expect(ctx.booking.leadId).toBeNull();
    expect(ctx.move).not.toHaveBeenCalled();
  });
  it("uma reunião de serviço ganho não reabre a venda", async () => {
    ctx.deals[0]!.stageId = "won";
    await create("site");
    expect(ctx.booking.leadId).toBe("site");
    expect(ctx.move).not.toHaveBeenCalled();
  });
});

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDealSchema, dealSummary } from "@/lib/pipeline-deals";
import { cardOwner } from "@/lib/pipeline-owner";

const stages = [{ id: "talk", kind: "open" }, { id: "sale", kind: "won" }, { id: "lost", kind: "lost" }];
const common = { currency: "BRL", stageId: "talk" };
const deals = [
  { ...common, id: "a", amountCents: 500, stageId: "sale" },
  { ...common, id: "b", amountCents: 350, dealCycle: "monthly" },
  { ...common, id: "c", amountCents: 125, dealCycle: "monthly", stageId: "sale" },
  { ...common, id: "d", amountCents: 350, dealCycle: "once" },
  { ...common, id: "e", amountCents: 120, stageId: "lost" },
  { ...common, id: "f", amountCents: 259, currency: "USD" },
  { ...common, id: "g", amountCents: null },
  { ...common, id: "h", amountCents: 599, dealCycle: "monthly", stageId: "sale", serviceState: "paused" },
] as const;

describe("Negociações do mesmo contato", () => {
  it("mantém o legado pontual, separa recorrência ativa e exclui perda e moeda divergente", () => {
    expect(dealSummary(deals, stages, "BRL")).toEqual({
      open: 4, won: 3, monthlyOpen: 350, monthlyWon: 125, onceOpen: 350, onceWon: 500,
      otherCurrency: 1, unpriced: 1,
    });
  });

  it("simula uma venda sem alterar a carteira ou mover outros serviços", () => {
    const before = structuredClone(deals);
    const simulated = dealSummary(deals, stages, "BRL", "b");
    expect(simulated).toMatchObject({ open: 3, won: 4, monthlyOpen: 0, monthlyWon: 475, onceWon: 500, onceOpen: 350 });
    expect(deals).toEqual(before);
    expect(dealSummary(deals, stages, "BRL", "e")).toEqual(dealSummary(deals, stages, "BRL"));
    expect(dealSummary(deals, stages, "BRL", "d")).toMatchObject({ monthlyOpen: 350, onceWon: 850, onceOpen: 0 });
  });

  it("mostra o responsável da negociação antes do responsável da conversa ou ação", () => {
    expect(cardOwner({ dealOwnerId: "owner", dealOwnerName: "Cris", nextOwner: "task", nextOwnerName: "Ana",
      conversationOwner: "chat", conversationOwnerName: "João" }, { owner: "image" }))
      .toEqual({ name: "Cris", photo: "image", title: "Responsável pela negociação" });
  });

  it("não aceita sobrescrever o principal, organização, moeda ou etapa final por dados extras", () => {
    const valid = { dealRequestId: randomUUID(), contactId: "one", stageId: "talk", funnelId: "sales",
      dealTitle: "Site", serviceName: "Site", dealOwnerId: null, dealCycle: "once", amountCents: 10 };
    expect(createDealSchema.parse(valid)).toEqual(valid);
    for (const update of [
      { isPrimary: false }, { organizationId: "other" }, { kind: "won" }, { currency: "USD" },
      { dealTitle: " " }, { serviceName: "" }, { dealCycle: "other" }, { dealRequestId: "x" },
      { amountCents: 2_147_483_648 }, { amountCents: -10 }, { amountCents: 0.5 },
    ]) {
      expect(createDealSchema.safeParse({ ...valid, ...update }).success).toBe(false);
    }
  });
});

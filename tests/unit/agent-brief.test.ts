import { expect, it } from "vitest";
import { splitBrief, canShareBrief } from "@/lib/agent-brief";
import { integrationEvents, eventLabels } from "@/lib/integration-webhooks";
it("separa só seções reconhecidas sem apagar resumos históricos", () => {
  expect(splitBrief("Objetivo: Venda\nPendências: Confirmar 10:00")).toEqual([
    { label: "Objetivo", value: "Venda" },
    { label: "Pendências", value: "Confirmar 10:00" },
  ]);
  for (const s of [
    "Resumo legado",
    "Objetivo: Teste\nObservação",
    "Objetivo:  ",
    "Objetivo: A\nObjetivo: B",
  ])
    expect(splitBrief(s)).toBeNull();
});
it("permite escolher eventos da IA separadamente dos eventos gerais", () => {
  expect(integrationEvents).toEqual(
    expect.arrayContaining([
      "agent.replied",
      "agent.stage_changed",
      "lead.stage_changed",
    ]),
  );
  for (const k of integrationEvents) expect(eventLabels[k]).toBeTruthy();
});
it("exige o mesmo contexto de origem para transferir um resumo com fontes", () => {
  const scope = {
    memoryDigest: "abc",
    docs: [{ id: "x", version: 1 }],
    business: [{ situacao: "aberto" }],
    catalog: "oferta",
    knowledge: "faq",
  };
  expect(canShareBrief(scope, scope)).toBe(true);
  for (const k of Object.keys(scope))
    expect(canShareBrief(scope, { ...scope, [k]: undefined })).toBe(false);
  expect(
    canShareBrief(scope, { ...scope, docs: [{ id: "x", version: 2 }] }),
  ).toBe(false);
});

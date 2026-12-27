import { expect, it } from "vitest";
import { groupSizes, assignVariants, planExperiment } from "@/server/campaigns/variants";
import { campaign, draftCampaign, emptySegment } from "@/lib/wa-campaign";

const message = { kind: "text", body: "Oferta", actions: false, booking: false };
const base = { name: "Teste", sender: "uaz:principal", filters: emptySegment, first: message, follow: null, hours: 24 };
const recipients = Array.from({ length: 37 }, (_, index) => "contato-" + index);

it("distribui as quantidades exatas com a mesma atribuição mesmo ao reordenar os contatos", () => {
  const sizes = groupSizes(37, [{quantity: 12}, {quantity: 8}, {quantity: 2}, {quantity: 4}]);
  expect(sizes).toEqual([11, 12, 8, 2, 4]);
  const assignments = assignVariants("campanha", recipients, sizes);
  expect(assignments).toEqual(assignVariants("campanha", [...recipients].reverse(), sizes));
  const values = [...assignments.values()];
  expect(sizes.map((_, i) => values.filter((v) => v === i + 1).length)).toEqual(sizes);
  expect(assignVariants("outra campanha", recipients, sizes)).not.toEqual(assignments);
});

it("preserva campanhas antigas em um grupo e identifica falta de destinatários", () => {
  expect(groupSizes(2, [{ quantity: 2 }])).toEqual([0,2]);
  expect([...assignVariants("campanha", recipients, [37]).values()]).toEqual(Array(37).fill(1));
  expect(campaign.safeParse(base).success).toBe(true);
});

it("valida conteúdo, número de variações e quantidades antes de programar", () => {
  const group = { quantity: 1, message };
  expect(campaign.safeParse({...base, alternatives: Array(4).fill(group)}).success).toBe(true);
  expect(campaign.safeParse({...base, alternatives: Array(5).fill(group)}).success).toBe(false);
  for (const quantity of [-1, 0, 0.5])
    expect(campaign.safeParse({...base, alternatives: [{ ...group, quantity }]}).success).toBe(false);
  const draft = {...base, alternatives: [{quantity: 1, message: {...message, body: ""}}]};
  expect(draftCampaign.safeParse(draft).success).toBe(true);
  expect(campaign.safeParse(draft).success).toBe(false);
});

it("sorteia grupos equilibrados com sobras, sem repetir contatos ou alterar os rascunhos anteriores", () => {
  const alternatives = [2, 3, 4].map(i => ({ quantity: i, message: { ...message, body: "Oferta " + i } }));
  const balanced = campaign.parse({ ...base, distribution: "balanced", goal: "sales", alternatives });
  const manual = campaign.parse({ ...base, alternatives });
  expect(draftCampaign.parse(balanced)).toMatchObject({ distribution: "balanced", goal: "sales" });
  expect(planExperiment(37, manual).groups).toEqual([28, 2, 3, 4]);
  const { groups, groupError } = planExperiment(37, balanced);
  expect(groups).toEqual([10, 9, 9, 9]);
  expect(groupError).toBeUndefined();
  const assignments = assignVariants("campanha", recipients, groups);
  expect(assignments.size).toEqual(37);
  expect(assignments).toEqual(assignVariants("campanha", [...recipients].reverse(), groups));
  expect(planExperiment(3, balanced).groupError).toMatch("pelo menos um contato");
});

it("impede variações repetidas e distribuições inválidas antes da confirmação", () => {
  const spec = campaign.parse({ ...base, alternatives: [{ quantity: 4, message }] });
  expect(planExperiment(10, spec).groupError).toMatch("idênticas");
  expect(campaign.safeParse({ ...base, distribution: "all" }).success).toBe(false);
  expect(campaign.safeParse({ ...base, goal: "outro" }).success).toBe(false);
});

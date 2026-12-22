import { it, expect } from "vitest";
import {
  copySchema,
  buildSuggestion,
  suggestionInput,
} from "@/lib/instagram-suggestion";
const stages = [{ id: "s", name: "Novo", funnel_id: "f", funnel: "Principal" }];
const data = {
  name: "Lançamento",
  product: "Curso",
  direct: "Oi! Quer o link?",
  keywords: ["😍", "eu quero"],
  replies: ["Olhe o Direct!", "Enviei 😊"],
  agent: 0,
  stage: 0,
  button: "Conhecer",
};
const agents = [
  { name: "Lia", id: "1", routes: [{ stage: "s", funnel: "f" }] },
];
it("valida destino e impede URLs inventadas pelo modelo", () => {
  expect(
    copySchema.safeParse({ ...data, direct: "Veja https://example.org" })
      .success,
  ).toBe(false);
  for (const link of [
    "http://a.test",
    "https://a:b@a.test",
    "javascript:void(0)",
  ])
    expect(suggestionInput.safeParse({ caption: "Oi", link }).success).toBe(
      false,
    );
  expect(
    buildSuggestion(data, "https://example.org", stages, agents).rule,
  ).toMatchObject({
    agentId: "1",
    publicVariants: ["Enviei 😊"],
    buttonMode: "after_reply",
    buttons: [{ type: "url", url: "https://example.org" }],
  });
});
it("sem link sugere respostas e ignora agente de outro funil", () => {
  const { rule } = buildSuggestion(data, "", stages, [
    { ...agents[0]!, routes: [{ stage: "s", funnel: "outro" }] },
  ]);
  expect(rule.agentId).toBeUndefined();
  expect(rule.buttons?.map((b) => b.type)).toEqual(["reply", "human"]);
  expect(() =>
    buildSuggestion({ ...data, stage: 2 }, "", stages, agents),
  ).toThrow();
});

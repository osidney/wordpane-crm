import type { Agent } from "../../src/lib/agent-team";
import { describe, it, expect } from "vitest";
import { retrieveDocuments } from "../../src/lib/agent-retrieval";

const profile = (...texts: string[]): Agent => ({
  id: "1",
  name: "A",
  role: "Vendas",
  enabled: true,
  permissions: [],
  knowledge: "segredo",
  model: "",
  tone: "",
  cost: 0,
  instructions: "",
  policy: { documents: texts.map((body, i) => ({ name: "doc" + i, body })) },
});
describe("Busca de fontes do agente", () => {
  it("prefere cobertura e frase à repetição, sem diferenciar acentos", () => {
    const matches = retrieveDocuments(
      profile(
        "prazo ".repeat(70),
        "A renovação é imediata e o prazo é de até 7 dias.",
        "Prazo de renovação de 30 dias",
      ),
      "Qual o PRAZO de renovacao?",
    );
    expect(matches.map((m) => m.source)).toEqual(["doc2", "doc1", "doc0"]);
    expect(matches[0]?.matched).toEqual(["prazo", "renovacao"]);
  });
  it("exclui documentos sem correspondência ou fora do perfil", () => {
    const a = profile("crédito online");
    for (const q of ["segredo", "como", "cred", "", "qual é a promoção?"])
      expect(retrieveDocuments(a, q)).toEqual([]);
    expect(retrieveDocuments(profile("outro"), "crédito")).toEqual([]);
  });
  it("limita a oito trechos únicos de até 800 caracteres", () => {
    const a = profile(
      "custo",
      "custo",
      Array.from(
        { length: 14 },
        (_, i) => "custo " + i + " " + "preço ".repeat(110),
      ).join("\n"),
    );
    const matches = retrieveDocuments(a, "custo");
    expect(matches.length).toBe(8);
    expect(new Set(matches.map((m) => m.part)).size).toBe(8);
    expect(matches.every((m) => m.part.length <= 800)).toBe(true);
  });
  it("preserva palavras próximas ao corte e siglas", () => {
    expect(
      retrieveDocuments(
        profile("x ".repeat(397) + "WhatsApp IA" + " dado".repeat(100)),
        "whatsapp ia",
      ).some((m) => m.matched.length === 2),
    ).toBe(true);
  });
});

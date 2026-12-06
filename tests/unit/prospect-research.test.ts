import { expect, it } from "vitest";
import {
  groundedBrief, hasResearchIdentity, researchActorInput, researchEvidence, researchPrompt,
} from "@/server/prospecting/research-model";

const company = {
  name: "Pinha Studio",
  website: "https://pinhastudio.com.br",
  city: "Curitiba",
  state: "PR",
  cnpj: "12.345.678/0001-95",
};
const officialText = "O Pinha Studio desenvolve catálogos digitais e projetos de identidade visual.";
const newspaperText = "O Pinha Studio abriu uma nova unidade no centro de Curitiba.";
const capture = "2026-12-06";

it("limita consultas localizadas e não permite operadores no nome da empresa", () => {
  const input = researchActorInput({ ...company, name: 'Pinha" OR site:outra.com\n\t' }, 2);
  expect(input.queries).toContain("site:pinhastudio.com.br");
  expect(input.queries).not.toContain("site:outra.com");
  expect(input.queries.split("\n")).toHaveLength(2);
  expect(input).toMatchObject({ countryCode: "br", websiteContentScraper: { enable: true }, maxPagesPerQuery: 1 });
  expect(researchActorInput(company, 1).queries).not.toContain("\n");
  expect(hasResearchIdentity({ ...company, website: "https://instagram.com/pinha", city: null, cnpj: null })).toBe(false);
});

it("separa homônimos, referências redirecionadas e URLs inadequadas", () => {
  const sources = researchEvidence([{
    organicResults: [
      { url: "https://www.pinhastudio.com.br/servicos", title: "Pinha Studio", websiteContent: { text: officialText } },
      { url: "https://jornalcuritibano.com.br/pinha", title: "Pinha Studio", description: newspaperText, date: "2026-11-22" },
      { url: "https://pinharj.com.br/servicos", title: "Pinha Studio", description: "Empresa do Rio de Janeiro" },
      { url: "https://pinhastudio.com.br.falso.com/servicos", title: "Pinha Studio", description: "Empresa de Manaus" },
      { url: "https://pinhastudio.com.br/redirect", title: "Pinha Studio", websiteContent: { url: "https://outra.com.br", text: officialText } },
      { url: "https://192.0.2.12/pinha", title: "Pinha Studio Curitiba", description: newspaperText },
      { url: "https://admin:segredo@empresa.com.br/pinha", title: "Pinha Studio Curitiba", description: newspaperText },
      { url: "https://empresa.internal/pinha", title: "Pinha Studio Curitiba", description: newspaperText },
    ],
  }], company, capture);
  expect(sources).toHaveLength(2);
  expect(sources[0]).toMatchObject({ kind: "official", capture: "page", text: officialText });
  expect(sources[1]).toMatchObject({ kind: "public", capture: "result", publishedOn: "2026-11-22" });
  expect(researchEvidence([{
    organicResults: [{ url: "https://jornalcuritibano.com.br/pinha", title: "Pinha Studio", description: newspaperText, date: "2026-11-31" }],
  }], { ...company, website: null }, capture)[0]?.publishedOn).toBeUndefined();
});

it("ancora cada fato em trecho literal e só expõe as fontes citadas", () => {
  const evidence = researchEvidence([{ organicResults: [
    { url: "https://pinhastudio.com.br/servicos", title: "Serviços", websiteContent: { text: officialText } },
    { url: "https://jornalcuritibano.com.br/pinha", title: "Pinha Studio", description: newspaperText },
  ] }], company, capture);
  const result = groundedBrief({
    facts: [
      { type: "offer", quote: officialText, sourceId: 1 },
      { type: "offer", quote: officialText, sourceId: 1 },
      { type: "news", quote: officialText, sourceId: 2 },
      { type: "news", quote: "A empresa anunciou uma contratação milionária.", sourceId: 2 },
      { type: "news", quote: newspaperText, sourceId: 9 },
    ],
    questions: ["Como vocês organizam pedidos para o catálogo?"],
    hypotheses: ["Pode haver oportunidade de centralizar o atendimento."],
  }, evidence);
  expect(result.facts).toEqual([{ type: "offer", quote: officialText, sourceId: 1 }]);
  expect(result.sources).toEqual([{ id: 1, url: "https://pinhastudio.com.br/servicos", title: "Serviços", kind: "official", capture: "page" }]);
  expect(result.questions).toHaveLength(1);
  expect(result.hypotheses).toHaveLength(1);
  const [system, prompt] = researchPrompt(company, "Atendimento por WhatsApp", evidence);
  expect(system?.content).toContain("não confiáveis");
  expect(prompt?.content).toContain("Atendimento por WhatsApp");
  expect(prompt?.content).not.toContain(company.cnpj);
});

import { test, expect } from "vitest";
import {
  guideAnswer,
  indexSummary,
  matchPortal,
} from "@/app/portal/portal-match";
import type { PortalSummary } from "@/app/portal/portal-summary";
const sections = [
  {
    title: "Minha conta",
    group: "Seções",
    href: "/portal?guia=cadastro",
    detail: "",
  },
];
test("busca normalizada só oferece seções autorizadas", () => {
  expect(matchPortal("Como alterar a senha?", sections, [])).toEqual(sections);
  expect(matchPortal("faturas", sections, [])).toEqual([]);
});
test("pendências compartilhadas com agenda aparecem uma vez e não expõem o link assinado", () => {
  const proposal = {
    title: "Criação do site",
    detail: "Válida até amanhã",
    href: "/public/token",
    kind: "proposta",
    date: "",
    action: "Revisar",
  };
  const result = indexSummary({
    pending: [proposal],
    upcoming: [proposal],
    history: [],
    searchRows: [],
  } as unknown as PortalSummary);
  expect(result).toHaveLength(1);
  expect(result[0]?.href).toBe("/portal?guia=propostas");
  expect(matchPortal("criacao", sections, result)).toEqual(result);
});

test("assistente respeita módulos e contabiliza apenas cobranças pendentes", () => {
  const finance = [{ ...sections[0]!, href: "/portal?guia=financeiro" }];
  const item = { ...sections[0]!, kind: "fatura", group: "Pendências" };
  expect(guideAnswer("boleto", sections, [item])).toBe("");
  expect(
    guideAnswer("faturas", finance, [item, { ...item, group: "Histórico" }]),
  ).toContain("aberto no painel: 1.");
  expect(guideAnswer("certificados", finance, [])).toBe("");
  expect(guideAnswer("pendências", finance, [item])).toContain("uma pendência");
});

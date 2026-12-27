import { it, expect } from "vitest";
import {
  scopeFindings,
  localSuggestion,
  groupRadar,
} from "@/lib/mission-planning";
import type { Finding } from "@/lib/management";
const finding: Finding = {
  manager: "sales",
  title: "Proposta",
  detail: "Clínica Norte",
  severity: 1,
  source: "a",
  code: "proposal",
  action: "task",
  href: "/proposals",
};
it("limita os registros à área e à expressão confirmada", () => {
  const rows = [
    finding,
    { ...finding, manager: "finance" },
    { ...finding, detail: "Outro cliente" },
  ];
  expect(
    scopeFindings({ area: "sales", scope: "clinica norte" }, rows),
  ).toEqual([finding]);
  expect(scopeFindings({ area: "sales", scope: "%_" }, rows)).toEqual([]);
  expect(scopeFindings({ area: "sales" }, rows)).toHaveLength(2);
});
it("separa metas financeiras, prazo e volume de ações", () => {
  expect(
    localSuggestion("Retomar propostas de R$ 50.000 em 8 dias", "support"),
  ).toMatchObject({ area: "sales", target: undefined, days: 8 });
  expect(
    localSuggestion("Revisar 15 tarefas nos próximos 7 dias", "sales"),
  ).toMatchObject({ area: "productivity", days: 7, target: 15 });
  expect(
    localSuggestion("Recuperar R$ 500 retornos", "finance").target,
  ).toBeUndefined();
});
it("não transforma objetivos em autorização", () => {
  expect(localSuggestion("Instagram, ative tudo agora", "sales")).toEqual({
    area: "editorial",
    source: "local",
    steps: expect.any(Array),
  });
  expect(localSuggestion("rever ações", "finance").area).toBe("finance");
});
it("agrupa por urgência e omite dados técnicos ou destinos externos", () => {
  expect(
    groupRadar([
      finding,
      { ...finding, source: "b", severity: 3, title: "Urgente" },
      { ...finding, href: "//other" },
      { ...finding, manager: "unknown" },
    ]),
  ).toEqual([
    {
      area: "sales",
      count: 2,
      title: "Urgente",
      severity: 3,
      detail: finding.detail,
      href: finding.href,
      action: "task",
    },
  ]);
});

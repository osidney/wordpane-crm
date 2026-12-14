import { expect, it } from "vitest";
import { agentCostCsv, agentCosts } from "@/lib/agent-costs";
const m = { agent: "lia", label: "Lia", threads: 5, won: 2, cost: "17.50" };
it("separa o mês atual da janela móvel, omite equipe manual e ordena custo por ganho", () => {
  const { total, month, rows } = agentCosts(
    [
      m,
      { ...m, agent: "caio", won: 5, cost: "20" },
      { ...m, agent: "nina", won: 0 },
      { ...m, agent: null },
    ],
    { caio: 15, lia: 8 },
  );
  expect(total).toBe(55);
  expect(month).toBe(23);
  expect(rows.map((r) => r.perWin)).toEqual([4, 8.75, null]);
});
it("não ranqueia perfis sem custo informado nem gera custo negativo ou inválido", () => {
  const { total, month, rows } = agentCosts(
    [
      { ...m, cost: null },
      { ...m, agent: "caio", cost: "NaN" },
    ],
    { caio: -1 },
  );
  expect(total).toBe(0);
  expect(month).toBe(0);
  expect(rows.every((r) => r.perWin === null)).toBe(true);
});
it("escapa aspas, novas linhas e fórmulas e não inclui IDs ou campos extras", () => {
  const input = {
    ...m,
    agent: "id_interno",
    label: '\t\u200b=1+2;"Lia"\n',
    customer: "cliente teste",
  };
  const csv = agentCostCsv(agentCosts([input], {}).rows);
  expect(csv.split("\r\n")).toHaveLength(2);
  expect(csv).toContain('"\'=1+2;""Lia"""' + ";5;2;17,50;8,75;0,00");
  expect(csv).not.toContain("id_interno");
  expect(csv).not.toContain("cliente teste");
});

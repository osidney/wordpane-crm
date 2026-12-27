import { beforeEach, expect, it, vi } from "vitest";
import { compareExperiment, type VariantStats } from "@/lib/campaign-report";
import { suggestNextTest, suggestVariation } from "@/server/campaigns/experiment-ai";

const chat = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai", () => ({ chatJson: chat }));
beforeEach(() => { chat.mockReset(); });

const groups: VariantStats[] = [
  { variant: 1, contacted: 100, recipients: 120, replies: 40, sent: 120, delivered: 80, seen: 60, failed: 0, uncertain: 0 },
  { variant: 2, contacted: 50, recipients: 60, replies: 15, sent: 60, delivered: 50, seen: 40, failed: 0, uncertain: 0 },
];
const outcomes = { currency: "BRL", variants: [
  { variant: 1, sales: 8, pricedSales: 8, cents: 50000 },
  { variant: 2, sales: 5, pricedSales: 5, cents: 15000 },
] };

it("compara taxas por contato, inclusive para grupos desiguais com retornos", () => {
  expect(compareExperiment(groups, outcomes, "replies").leader).toMatchObject({ variant: 1, rate: .4 });
  expect(compareExperiment(groups, outcomes, "sales").leader).toMatchObject({ variant: 2, rate: .1 });
  expect(compareExperiment(groups, outcomes, "revenue").leader).toMatchObject({ variant: 1, rate: 500 });
  expect(compareExperiment(groups, undefined, "sales").metric).toBe("replies");
});

it("evita declarar líder em empate, amostra ausente ou valor parcial", () => {
  const [a, b] = groups;
  expect(compareExperiment([a!, { ...b!, replies: 20 }], outcomes, "replies").leader).toBeUndefined();
  expect(compareExperiment([a!, { ...b!, contacted: 0 }], outcomes, "sales").leader).toBeUndefined();
  expect(compareExperiment(groups, { ...outcomes, variants: [{ ...outcomes.variants[0]!, pricedSales: 7 }] }, "revenue").leader).toBeUndefined();
  expect(compareExperiment(groups, { ...outcomes, variants: [] }, "sales").leader).toBeUndefined();
});

it("envia somente o texto mascarado ao modelo de marketing e restaura os dados literalmente", async () => {
  chat.mockResolvedValue({ ok: true, data: { body: "Oi [ITEM_1], veja [ITEM_2] por [ITEM_3] reais. Dúvidas? [ITEM_4]", reason: "Convite curto" } });
  const result = await suggestVariation("empresa", "Olá {{nome|Ana}}! Acesse https://example.com/?id=1 por 29,90 reais. teste@example.com", "revenue");
  expect(result).toMatchObject({ data: { body: "Oi {{nome|Ana}}, veja https://example.com/?id=1 por 29,90 reais. Dúvidas? teste@example.com" } });
  expect(chat.mock.calls[0]![2]).toMatchObject({ organizationId: "empresa", role: "marketing" });
  expect(chat.mock.calls[0]![1][1].content).not.toMatch(/Ana|example|29,90/);
});

it("descarta variáveis perdidas, links inventados e respostas idênticas, sem vazar falhas do provedor", async () => {
  for (const body of ["Olá!", "Olá, [ITEM_1] https://site.test", "Oi [ITEM_1]"]) {
    chat.mockResolvedValueOnce({ ok: true, data: { body, reason: "Texto direto" } });
    expect(await suggestVariation("org", "Oi {{nome}}", "replies")).toHaveProperty("error");
  }
  chat.mockResolvedValueOnce({ ok: false, error: "not_configured", detail: "privado" });
  const result = await suggestVariation("org", "Oi", "replies");
  expect(result).toHaveProperty("error", expect.stringContaining("Central de IA"));
  expect(JSON.stringify(result)).not.toContain("privado");
});

it("analisa somente os totais permitidos de grupos contatados e nunca envia dados extras", async () => {
  await suggestNextTest("org", groups.slice(0, 1), outcomes, "replies");
  await suggestNextTest("org", groups.map(row => ({ ...row, contacted: 0 })), outcomes, "replies");
  expect(chat).not.toHaveBeenCalled();
  chat.mockResolvedValue({ ok: true, data: { observation: "A teve mais respostas.", nextTest: "Teste outra abertura." } });
  await suggestNextTest("org", groups.map(row => ({ ...row, contact: "teste@privado.com" })), undefined, "sales");
  const payload = JSON.parse(chat.mock.calls[0]![1][1].content);
  expect(payload.objetivo).toBe("Taxa de resposta");
  expect(payload.grupos[0]).toEqual({ versao: "A", contatos: 100, respostas: 40 });
  await suggestNextTest("org", groups, outcomes, "revenue");
  expect(JSON.parse(chat.mock.calls[1]![1][1].content).grupos[0]).toMatchObject({ vendas: 8, receita: 500 });
});

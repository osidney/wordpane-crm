import { expect, it } from "vitest";
import { conversionAudit } from "@/lib/marketing-audit";
import type { MarketingReport } from "@/lib/marketing";
const report = {
  start: "2026-08-01",
  end: "2026-08-14",
  currency: "BRL",
  leads: [{ name: "Dados sensíveis", id: "privado" }],
  unattributed: 1,
  campaigns: [
    {
      id: "000123",
      accountId: "22",
      name: "=SUM(1+1)",
      provider: "amazon",
      leads: 270,
      qualified: 3,
      proposals: 2,
      sales: 1,
      revenue: 52.31,
      paid: 11,
      spend: 3.12,
    },
    { leads: 0, id: "other" },
  ],
} as unknown as MarketingReport;
it("exporta apenas agregados atribuídos, inclusive além da amostra de 250", () => {
  const audit = conversionAudit(report)!;
  expect(audit.rows).toHaveLength(1);
  expect(audit.csv).toContain(
    "Amazon Ads;id:22;id:000123;BRL;270;3;2;1;3,12;52,31;11,00",
  );
  expect(audit.csv).not.toMatch(/privado|SUM|sensíveis|other/);
  expect(conversionAudit({ ...report, currency: "USD" })?.rows[0]?.at(-1)).toBe(
    "",
  );
});
it("bloqueia relatórios vazios e entradas que seriam fórmulas", () => {
  expect(conversionAudit({ ...report, campaigns: [] })).toBeNull();
  expect(
    conversionAudit({
      ...report,
      campaigns: [{ ...report.campaigns[0]!, id: "=SUM(1+1)" }],
    }),
  ).toBeNull();
});

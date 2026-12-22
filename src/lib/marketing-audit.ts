import { isProvider, providerNames, type MarketingReport } from "./marketing";

const headers = [
  "Início",
  "Fim",
  "Plataforma",
  "Conta",
  "Campanha",
  "Moeda",
  "Leads atribuídos",
  "Qualificados",
  "Propostas",
  "Vendas",
  "Investimento",
  "Valor ganho informado",
  "Recebimentos Asaas",
];
const id = /^[a-zA-Z0-9_-]{1,160}$/;
const date = /^\d{4}-\d\d-\d\d$/;
const money = (v: number) => v.toFixed(2).replace(".", ",");
// Only validated, aggregate campaign fields. No free text or individual conversion data.
export function conversionAudit(data: MarketingReport) {
  const records = data.campaigns.filter((c) => c.leads > 0);
  const valid =
    date.test(data.start) &&
    date.test(data.end) &&
    /^[A-Z]{3}$/.test(data.currency) &&
    records.every(
      (c) =>
        isProvider(c.provider) &&
        id.test(c.id) &&
        id.test(c.accountId) &&
        [
          c.leads,
          c.qualified,
          c.proposals,
          c.sales,
          c.spend,
          c.revenue,
          c.paid,
        ].every(Number.isFinite),
    );
  if (!valid || !records.length) return null;
  const rows = records.map((c) => [
    data.start,
    data.end,
    providerNames[c.provider],
    "id:" + c.accountId,
    "id:" + c.id,
    data.currency,
    String(c.leads),
    String(c.qualified),
    String(c.proposals),
    String(c.sales),
    money(c.spend),
    money(c.revenue),
    data.currency === "BRL" ? money(c.paid) : "",
  ]);
  return {
    headers,
    rows,
    csv:
      "\uFEFF" +
      [headers, ...rows].map((row) => row.join(";")).join("\r\n") +
      "\r\n",
  };
}

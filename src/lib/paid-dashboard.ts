import type { MarketingReport, Metrics } from "./marketing";
export type Goals = { budget: number; sales: number; revenue: number };
export type Segment = {
  dimension: "regiao" | "dispositivo";
  label: string;
  clicks: number;
};
export type PaidSetup = { goals?: Goals; segments: Segment[] };
export function rate(m: Metrics, metric: string) {
  const [a, b] =
    metric === "CTR"
      ? [100 * m.clicks, m.impressions]
      : metric === "CPM"
        ? [1000 * m.spend, m.impressions]
        : metric === "CPL"
          ? [m.spend, m.leads]
          : [m.spend, m.clicks];
  return b > 0 ? a / b : null;
}
export function readSegments(text: string, start: string, end: string) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  if (
    lines.shift()?.trim() !== "data;dimensao;categoria;cliques" ||
    !lines.length ||
    lines.length > 5000
  )
    throw Error("Use o modelo CSV com até 5.000 linhas.");
  const seen = new Set<string>();
  return lines.map((line, i) => {
    const [day, dimension, label, value, ...extra] = line
      .split(";")
      .map((s) => s.trim());
    if (
      !day ||
      !/^\d{4}-\d\d-\d\d$/.test(day) ||
      day < start ||
      day > end ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      !(dimension === "regiao" || dimension === "dispositivo") ||
      !label ||
      !/^[\p{L}\d][\p{L}\d .()'’-]{0,49}$/u.test(label) ||
      !value ||
      !/^\d{1,10}$/.test(value) ||
      extra.length
    )
      throw Error(
        "Confira a data, dimensão, categoria e cliques na linha " +
          (i + 2) +
          ".",
      );
    const key = day + dimension + label.toLowerCase();
    if (seen.has(key))
      throw Error("Categoria duplicada na linha " + (i + 2) + ".");
    seen.add(key);
    return { day, dimension, label, clicks: Number(value) };
  });
}
export function campaignCsv(data: MarketingReport) {
  const cell = (s: string) =>
    '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  return (
    "\uFEFF" +
    [
      "Campanha;Canal;Moeda;Investimento;Impressões;Cliques;Leads;Qualificados;Vendas;Receita;Recebido",
      ...data.campaigns.map((c) =>
        [
          cell(c.name),
          cell(c.provider),
          data.currency,
          ...[
            c.spend,
            c.impressions,
            c.clicks,
            c.leads,
            c.qualified,
            c.sales,
            c.revenue,
            c.paid,
          ].map((x) => String(x).replace(".", ",")),
        ].join(";"),
      ),
    ].join("\r\n")
  );
}

type Metric = {
  agent: string | null;
  label: string | null;
  threads: number;
  won: number;
  cost: string | null;
  unpriced?: number;
};
function amount(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
export function agentCosts(metrics: Metric[], spend: Record<string, number>) {
  const rows = metrics
    .flatMap((m) => {
      if (m.agent == null) return [];
      const cost = amount(m.cost);
      return [
        {
          id: m.agent,
          label: m.label || "Agente sem nome",
          threads: m.threads,
          won: m.won,
          cost,
          monthly: amount(spend[m.agent]),
          unpriced: m.unpriced ?? 0,
          perWin: !m.unpriced && m.won > 0 && cost > 0 ? cost / m.won : null,
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.perWin ?? Infinity) - (b.perWin ?? Infinity) ||
        b.won - a.won ||
        a.label.localeCompare(b.label, "pt-BR"),
    );
  return {
    rows,
    total: rows.reduce((sum, v) => sum + v.cost, 0),
    month: Object.values(spend).reduce((sum, n) => sum + amount(n), 0),
  };
}
function safeCell(name: string) {
  const text = name.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim();
  const prefix = /^[=+@\-＝＋＠－]/u.test(text) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}
const decimal = (n: number) => n.toFixed(2).replace(".", ",");
export function agentCostCsv(rows: ReturnType<typeof agentCosts>["rows"]) {
  return (
    "\uFEFF" +
    [
      "Agente;Conversas (30 dias);Ganhos atribuídos (30 dias);Custo parcial em R$ (30 dias);Custo por ganho em R$ (30 dias);Saldo utilizado em R$ (mês atual);Preços pendentes (30 dias)",
      ...rows.map((r) =>
        [
          safeCell(r.label),
          r.threads,
          r.won,
          decimal(r.cost),
          r.perWin === null ? "" : decimal(r.perWin),
          decimal(r.monthly),
          r.unpriced,
        ].join(";"),
      ),
    ].join("\r\n")
  );
}

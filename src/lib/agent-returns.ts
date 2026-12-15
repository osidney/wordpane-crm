export type Summary = {
  agent: string;
  channel: string;
  cost: number;
  events: number;
  pending: number;
  won: number;
  cents: number;
  unknown: number;
};
export type Entry = {
  stale?: boolean;
  reconciled_at: string | null;
  reconciled_by: string | null;
  agent: string;
  channel: string;
  id: string;
  kind: string;
  provider: string;
  model: string;
  cost: string | null;
  estimate: string;
  state: string;
  input_tokens: number;
  output_tokens: number;
  at: string;
};
export type Report = {
  rows: Summary[];
  entries: Entry[];
  agents: { id: string; name: string }[];
  channels: { id: string; name: string }[];
  from: string;
  to: string;
  timezone: string;
};
export function metrics(rows: Summary[]) {
  const total = rows.reduce(
    (t, r) => ({
      cost: t.cost + r.cost,
      events: t.events + r.events,
      pending: t.pending + r.pending,
      won: t.won + r.won,
      cents: t.cents + r.cents,
      unknown: t.unknown + r.unknown,
    }),
    { cost: 0, events: 0, pending: 0, won: 0, cents: 0, unknown: 0 },
  );
  const complete = !total.pending && total.cost > 0;
  return {
    ...total,
    roi:
      complete && !total.unknown
        ? (total.cents / 100 / total.cost - 1) * 100
        : null,
    perWin: complete && total.won ? total.cost / total.won : null,
  };
}
export const entryHeader =
  "Execução;Data local;Agente;Canal;Operação;Provedor;Modelo;Estado;Tokens entrada;Tokens saída;Estimativa BRL;Custo BRL;Preço;Conciliado por;Data da conciliação";
export function csvEntry(e: Entry) {
  const cell = (s: string) => {
    const value = s.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim();
    return (
      '"' +
      (/^[=+@\-＝＋＠－]/u.test(value) ? "'" : "") +
      value.replaceAll('"', '""') +
      '"'
    );
  };
  return [e.id, e.at, e.agent, e.channel, e.kind, e.provider, e.model, e.state]
    .map(cell)
    .concat(
      String(e.input_tokens),
      String(e.output_tokens),
      String(e.estimate).replace(".", ","),
      String(e.cost ?? "").replace(".", ","),
      e.cost === null
        ? "Pendente"
        : e.reconciled_at
          ? "Conciliado"
          : "Registrado",
      cell(e.reconciled_by ?? ""),
      cell(e.reconciled_at ?? ""),
    )
    .join(";");
}

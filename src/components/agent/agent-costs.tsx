"use client";

import { Download, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { agentCosts, agentCostCsv } from "@/lib/agent-costs";
import { box, muted, row, stamp } from "./team-ui";

const real = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const money = (n: number) =>
  n > 0 && n < 0.005 ? "< R$ 0,01" : real.format(n);

export function AgentCosts({
  metrics,
  spend,
}: {
  metrics: Parameters<typeof agentCosts>[0];
  spend: Record<string, number>;
}) {
  const { rows, total, month } = agentCosts(metrics, spend);
  function download() {
    const url = URL.createObjectURL(
      new Blob([agentCostCsv(rows)], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      "custos-dos-agentes-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className={box + " xl:col-span-2"}>
      <div className={row}>
        <h2 className="flex items-center gap-2 font-bold">
          <span className={stamp}>
            <Wallet size={17} />
          </span>
          Custos por agente
        </h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={download}
          disabled={!rows.length}
        >
          <Download size={14} />
          Exportar CSV
        </Button>
      </div>
      <div className="my-4 grid gap-2 sm:grid-cols-2">
        {(
          [
            ["Últimos 30 dias", total],
            ["Mês atual com reservas", month],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-subtle p-3">
            <p className={muted}>{label}</p>
            <strong className="text-lg tabular-nums">{!value && rows.some(r => r.unpriced) ? "Preço pendente" : money(value)}</strong>
          </div>
        ))}
      </div>
      <p className={muted}>
        <strong>Estimativa parcial.</strong> Os últimos 30 dias incluem os
        custos conhecidos no extrato. O saldo mensal inclui as reservas
        pendentes.
      </p>
      <h3 className="mt-4 text-sm font-semibold">
        Menor custo por ganho atribuído · 30 dias
      </h3>
      <p className={muted}>
        Cada venda é atribuída ao último agente que respondeu nos 30 dias
        anteriores ao fechamento. Preços pendentes suspendem a classificação.
      </p>
      {!rows.length && (
        <p className="mt-3 rounded-xl border border-dashed p-4 text-sm text-text-2">
          Os custos aparecerão após os primeiros atendimentos dos agentes.
        </p>
      )}
      <div className="mt-2 max-h-96 overflow-auto">
        {rows.map((r, i) => (
          <div
            key={r.id}
            className="grid gap-2 border-t py-3 text-sm sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr] sm:items-center"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {r.perWin !== null && <span className={stamp}>{i + 1}º</span>}
                <b className="break-all">{r.label}</b>
              </div>
              <p className={muted}>
                Conversas · {r.threads} &nbsp; Ganhos · {r.won}
              </p>
            </div>
            <div className="flex justify-between gap-2 sm:block">
              <span className={muted}>Custo estimado</span>
              <div className="tabular-nums">
                {r.cost ? money(r.cost) : r.unpriced ? "Preço pendente" : "Sem custo registrado"}
              </div>
            </div>
            <div className="flex flex-wrap justify-between gap-2 sm:block sm:text-right">
              <span className={muted}>Por ganho</span>
              <div
                className={
                  r.perWin === null
                    ? muted
                    : "font-bold tabular-nums text-brand-text"
                }
              >
                {r.perWin === null
                  ? r.unpriced
                    ? "Preço pendente"
                    : r.won
                      ? "Sem estimativa"
                      : "Sem ganhos"
                  : money(r.perWin)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useEffect, useState } from "react";
import { Download, ChartNoAxesCombined, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { metrics, type Report } from "@/lib/agent-returns";
import { box, row, field, stamp, muted } from "./team-ui";
const money = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: n && n < 0.01 ? 8 : 2,
      });
const label = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const operations: Record<string, string> = {
  legacy: "Histórico",
  test_evaluation: "Avaliação de teste",
  test_classification: "Classificação de teste",
  test: "Geração de teste",
  index: "Indexação",
  generation: "Geração",
  classification: "Classificação",
  voice: "Voz",
  ocr: "OCR",

  transcription: "Transcrição",
  supervision: "Supervisão",
  lab: "Laboratório",
};
export function Returns() {
  const [report, set] = useState<Report>(),
    [error, fail] = useState(false),
    [busy, wait] = useState(true),
    [reload, refresh] = useState(0);
  const [filters, change] = useState({
    from: "",
    to: "",
    agent: "",
    channel: "",
    page: "1",
  });
  const query = new URLSearchParams(filters).toString();
  useEffect(() => {
    const controller = new AbortController();
    wait(true);
    fail(false);
    fetch("/api/agent/returns?" + query, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data: Report = await r.json();
        if (!controller.signal.aborted) set(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false);
      });
    return () => controller.abort();
  }, [query, reload]);
  const rows = report?.rows ?? [];
  const selected = rows.filter(
    (r) =>
      (!filters.agent || r.agent === filters.agent) &&
      (!filters.channel || r.channel === filters.channel),
  );
  const total = metrics(selected);
  const agents = new Map(report?.agents.map((a) => [a.id, a.name]));
  const channels = new Map(report?.channels.map((a) => [a.id, a.name]));
  const name = (id: string) => agents.get(id) || id || "Sem agente";
  const channel = (id: string) =>
    id === "system" ? "Sistema" : channels.get(id) || id || "Sem canal";
  const page = Number(filters.page);
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <h2 className="flex items-center gap-2 font-bold">
          <span className={stamp}>
            <ChartNoAxesCombined size={17} />
          </span>
          Retorno por agente e canal
        </h2>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => refresh((n) => n + 1)}
        >
          Atualizar
        </Button>
      </div>
      <form
        key={filters.from + filters.to}
        className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          change({
            from: String(data.get("from")),
            to: String(data.get("to")),
            agent: String(data.get("agent")),
            channel: String(data.get("channel")),
            page: "1",
          });
          refresh((n) => n + 1);
        }}
      >
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="min-w-0">
            {k === "from" ? "De" : "Até"}
            <input
              name={k}
              type="date"
              defaultValue={filters[k] || report?.[k]}
              className={field}
            />
          </label>
        ))}
        {(["agent", "channel"] as const).map((k) => (
          <label key={k} className="min-w-0">
            {k === "agent" ? "Agente" : "Canal"}
            <select name={k} className={field} defaultValue={filters[k]}>
              <option value="">Todos</option>
              {[...new Set([...rows.map((r) => r[k]), filters[k]])]
                .filter(Boolean)
                .map((id) => (
                  <option key={id} value={id}>
                    {k === "agent" ? name(id) : channel(id)}
                  </option>
                ))}
            </select>
          </label>
        ))}
        <Button type="submit" disabled={busy}>
          Aplicar
        </Button>
      </form>
      {busy ? (
        <p role="status" className={muted}>
          Consultando o período…
        </p>
      ) : error || !report ? (
        <p role="alert">
          Confira as datas e tente novamente. Selecione até 366 dias.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Valor ganho em reais", money(total.cents / 100)],
              [total.pending ? "Custo parcial" : "Custo registrado", total.pending && !total.cost ? "Preço pendente" : money(total.cost)],
              ["Custo por ganho", money(total.perWin)],
              ["Retorno estimado", label(total.roi)],
            ].map(([title, value]) => (
              <div key={title} className="rounded-xl bg-subtle p-3">
                <p className={muted}>{title}</p>
                <strong className="text-lg tabular-nums">{value}</strong>
              </div>
            ))}
          </div>
          <p className={muted}>
            {total.won} ganhos · {total.unknown} sem valor em reais ·{" "}
            {total.events} execuções · {total.pending} preços pendentes ·{" "}
            {report.timezone}
          </p>
          <details className={muted}>
            <summary className="cursor-pointer font-semibold">
              Como calculamos o retorno
            </summary>
            Cada ganho com data confirmada conta uma vez para o último agente
            que enviou uma resposta nos 30 dias anteriores ao fechamento. Usamos
            o valor atual da negociação ganha em reais, antes de despesas e
            impostos. Do valor ganho subtraímos o custo de IA do período e
            dividimos pelo mesmo custo. Sem custo positivo, com preço pendente
            ou ganho sem valor em reais, o percentual fica oculto. O histórico
            anterior à versão 1.13 tem cobertura parcial. Para envios anteriores
            à 1.13.1, usamos a última atualização registrada como aproximação do
            horário de envio.
          </details>
          {!selected.length ? (
            <p className="rounded-xl border border-dashed p-4 text-sm">
              Nenhum ganho ou consumo encontrado nesse período.
            </p>
          ) : (
            <div className="max-h-80 overflow-auto">
              {selected.map((r) => (
                <div
                  key={JSON.stringify([r.agent, r.channel])}
                  className="grid grid-cols-2 gap-2 border-t py-3 text-sm md:grid-cols-[2fr_1fr_1fr_1fr]"
                >
                  <div className="col-span-2 min-w-0 break-words md:col-span-1">
                    <strong>{name(r.agent)}</strong>
                    <p className={muted}>{channel(r.channel)}</p>
                  </div>
                  <div>
                    <p className={muted}>{r.won} ganhos</p>
                    {money(r.cents / 100)}
                  </div>
                  <div>
                    <p className={muted}>
                      {r.pending ? r.pending + " pendentes" : "Custo"}
                    </p>
                    {r.pending && !r.cost ? "Preço pendente" : money(r.cost)}
                  </div>
                  <div>
                    <p className={muted}>Retorno</p>
                    {label(metrics([r]).roi)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className={row}>
            <h3 className="flex items-center gap-2 font-semibold">
              <ReceiptText size={17} />
              Extrato de consumo
            </h3>
            {!!total.events && (
              <a
                href={"/api/agent/returns?" + query + "&csv=1"}
                download
                className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold hover:bg-subtle"
              >
                <Download size={14} />
                Exportar extrato CSV
              </a>
            )}
          </div>
          <div className="max-h-96 overflow-auto">
            {report.entries.map((e) => (
              <details
                className="border-t py-2 text-sm [overflow-wrap:anywhere]"
                key={e.id}
              >
                <summary className="cursor-pointer">
                  <strong>{operations[e.kind] ?? e.kind}</strong> · {e.provider}{" "}
                  · {e.cost === null ? "Preço pendente" : money(Number(e.cost))}
                  <span className={"block " + muted}>
                    {e.at} · {name(e.agent)} · {channel(e.channel)}
                  </span>
                </summary>
                <p className={muted}>
                  Execução {e.id} ·{" "}
                  {e.state === "reserved"
                    ? e.stale
                      ? "Revisão necessária"
                      : "Reservada"
                    : e.state === "failed"
                      ? e.reconciled_at
                        ? "Encerrada após revisão"
                        : "Falhou"
                      : "Concluída"}{" "}
                  · {e.model} · {e.input_tokens} tokens de entrada e{" "}
                  {e.output_tokens} de saída
                </p>
                {e.reconciled_at && (
                  <p className={muted}>
                    Conciliada em {e.reconciled_at} · {e.reconciled_by}
                  </p>
                )}
                {e.stale && (
                  <p className={muted}>
                    Reserva em aberto há mais de uma hora. Confira a execução no
                    provedor antes de conciliar. Informe zero somente se não
                    houve cobrança. A ação encerra a reserva sem repetir a
                    chamada.
                  </p>
                )}
                {e.cost === null &&
                  (e.state !== "reserved" || e.stale) &&
                  e.kind !== "legacy" && (
                    <Reconcile id={e.id} done={() => refresh((n) => n + 1)} />
                  )}
              </details>
            ))}
          </div>
          {(page > 1 || total.events > 20) && (
            <div className={row}>
              <PageControls page={page}
                previous={<Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => change({ ...filters, page: String(page - 1) })}
              ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button
                size="sm"
                variant="outline"
                disabled={page * 20 >= total.events}
                onClick={() => change({ ...filters, page: String(page + 1) })}
              ><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Reconcile({ id, done }: { id: string; done: () => void }) {
  const [value, set] = useState(""),
    [confirm, ask] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!confirm) {
          ask(true);
          return;
        }
        wait(true);
        fail("");
        try {
          const res = await fetch("/api/agent/returns", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, value, confirmed: true }),
          });
          if (!res.ok) throw Error();
          window.dispatchEvent(new Event("agent-reconciled"));
          done();
        } catch {
          fail(
            "Não foi possível conciliar. Atualize o extrato e confira o valor.",
          );
          wait(false);
        }
      }}
    >
      <label>
        Valor no provedor (R$)
        <input
          readOnly={confirm}
          className={field}
          required
          pattern="[0-9]{1,9}([.,][0-9]{1,8})?"
          inputMode="decimal"
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder="0,00"
        />
      </label>
      {confirm && (
        <Button
          type="button"
          size="sm"
          disabled={busy}
          variant="outline"
          onClick={() => ask(false)}
        >
          Editar
        </Button>
      )}
      <Button type="submit" size="sm" disabled={busy}>
        {confirm ? "Confirmar valor definitivo" : "Conciliar"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

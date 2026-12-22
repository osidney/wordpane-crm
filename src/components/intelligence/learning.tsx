"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  conversion,
  dimensions,
  hypothesis,
  type Dimension,
} from "@/lib/revenue-learning";
import { providerNames } from "@/lib/marketing";
import type { revenueLearning } from "@/server/intelligence/revenue-learning";

type Report = Awaited<ReturnType<typeof revenueLearning>>;
const url = "/api/intelligence/learning";
const box = "min-w-0 rounded-2xl border bg-card p-4 sm:p-5";
const muted = "text-xs leading-5 text-text-2";
const field =
  "mt-1 block w-full min-w-0 rounded-lg border bg-background p-2 text-base sm:text-sm";
const real = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: n > 0 && n < 0.01 ? 6 : 2,
      });
const metric = (n: number | null, suffix = "%") =>
  n === null
    ? "—"
    : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + suffix;
const date = (s: string) => s.split("-").reverse().join("/");
export function RevenueLearning() {
  const [data, setData] = useState<Report>();
  const [error, fail] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (!controller.signal.aborted) setData(d);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [refresh]);
  function retry() {
    fail(false);
    setData(undefined);
    reload((n) => n + 1);
  }
  if (!data)
    return (
      <div className={box} role="status">
        {error ? (
          <>
            Não foi possível carregar a análise.{" "}
            <Button onClick={retry}>Tentar novamente</Button>
          </>
        ) : (
          "Consultando receitas e conversões…"
        )}
      </div>
    );
  const { marketing: m, usage, current: c, previous: p } = data;
  const t = m.totals;
  return (
    <div className="grid min-w-0 gap-4 text-sm [overflow-wrap:anywhere]">
      <section className={box + " grid gap-4"}>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Receita e rentabilidade</h2>
            <p className={muted}>
              Leads criados de {date(m.start)} a {date(m.end)} · {data.timezone}
            </p>
          </div>
          <Button variant="outline" onClick={retry}>
            Atualizar
          </Button>
        </header>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {[
            [
              "Recebido",
              real(c.paid),
              c.payers + " pagantes em " + c.leads + " leads",
            ],
            [
              "Saldo parcial",
              real(data.balance),
              "Margem sobre recebimentos · " + metric(data.margin),
            ],
            [
              "Custo de IA",
              real(usage.cost),
              usage.events + " registros · " + usage.pending + " sem preço",
            ],
            [
              "Retorno associado à IA",
              metric(data.aiReturn, "×"),
              real(c.assistedPaid) +
                " em " +
                c.assisted +
                " leads com envio da IA",
            ],
          ].map(([label, value, hint]) => (
            <div key={label} className="min-w-0 rounded-xl bg-subtle p-3">
              <p>{label}</p>
              <strong className="block text-xl tabular-nums">{value}</strong>
              <p className={muted}>{hint}</p>
            </div>
          ))}
        </div>
        <p className={muted}>
          Recebimentos confirmados no Asaas até agora, inclusive após a venda. O
          saldo desconta mídia sincronizada em reais e uso de IA no período. Não
          inclui produtos, impostos ou outros custos. O retorno divide
          recebimentos associados por custo total de IA. Custos de IA
          incompletos impedem o cálculo. A associação não prova causalidade.
        </p>
        <div>
          <h3 className="font-semibold">Da mídia ao pagamento</h3>
          <p className={muted}>
            Apenas leads com campanha identificada · Investimento de{" "}
            {real(t.spend)}
          </p>
        </div>
        <ol className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {Object.entries({
            Cliques: t.clicks,
            Leads: t.leads,
            Qualificados: t.qualified,
            Vendas: t.sales,
            "Valor ganho": real(t.revenue),
            Recebido: real(t.paid),
          }).map(([label, value]) => (
            <li key={label} className="min-w-0 rounded-xl border p-3">
              <span className={muted}>{label}</span>
              <b className="block">{value}</b>
            </li>
          ))}
        </ol>
        {m.campaigns.length > 0 && (
          <details>
            <summary className="cursor-pointer font-semibold">
              Saldo por campanha ({m.campaigns.length})
            </summary>
            {m.campaigns.map((a, i) => (
              <div key={i} className="mt-3 border-t pt-3">
                <b>
                  {a.name} · {providerNames[a.provider]}
                </b>
                <p>
                  {a.leads} leads · {a.sales} vendas · {real(a.paid)} recebidos
                  − {real(a.spend)} de mídia = {real(a.paid - a.spend)}
                </p>
                <p className={muted}>
                  Retorno de mídia{" "}
                  {metric(a.spend ? a.paid / a.spend : null, "×")} · Custo por
                  venda {real(a.sales ? a.spend / a.sales : null)}
                </p>
              </div>
            ))}
          </details>
        )}
        {m.alerts.length > 0 && (
          <div className={muted}>
            {m.alerts.map((a, i) => (
              <p key={i}>{a}</p>
            ))}
          </div>
        )}
      </section>
      <section className={box + " grid gap-3"}>
        <h2 className="text-lg font-semibold">Aprendizado comercial</h2>
        <p>
          Conversão em pagamento de <b>{metric(conversion(c))}</b> · 30 dias
          anteriores {metric(conversion(p))} ({p.payers} de {p.leads})
        </p>
        <p className={muted}>
          Considere que leads recentes tiveram menos tempo para pagar. Canal e
          horário são do cadastro. Estratégia e agente usam o último envio
          confirmado desde a entrada até o primeiro pagamento (ou emissão se
          faltar a data) ou o encerramento, o que vier primeiro.
        </p>
        <Comparisons data={data} />
      </section>
    </div>
  );
}
function Comparisons({ data }: { data: Report }) {
  const [dimension, setDimension] = useState<Dimension>("channel");
  const [selected, pick] = useState<string>();
  const [agent, setAgent] = useState(data.agents[0]?.id ?? "");
  const [busy, wait] = useState(false);
  const [message, notice] = useState("");
  const rows = data.groups.find((g) => g.dimension === dimension)!.items;
  const item = rows.find((i) => i.key === selected) ?? rows[0];
  const proposal = item && hypothesis(dimension, item);
  const target = dimension === "agent" ? item?.key : agent;
  async function send() {
    if (!item || !proposal || busy) return;
    wait(true);
    notice("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dimension,
          key: item.key,
          end: data.marketing.end,
          leads: item.current.leads,
          payers: item.current.payers,
          agent: target,
          revision: data.revision,
        }),
      });
      notice(
        res.ok
          ? "Hipótese registrada. Compare as respostas no Laboratório antes de aprovar o rascunho."
          : (await res.json()).error.message,
      );
    } catch {
      notice("Confira o Laboratório antes de tentar novamente.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <label className="min-w-0 font-medium">
        Comparar por
        <select
          className={field}
          disabled={busy}
          value={dimension}
          onChange={(e) => {
            setDimension(e.target.value as Dimension);
            pick(undefined);
            notice("");
          }}
        >
          {Object.entries(dimensions).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {!item ? (
        <p>Sem leads para comparar nestes períodos.</p>
      ) : (
        <>
          <div className="grid max-h-72 gap-2 overflow-auto sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((i) => (
              <button
                key={i.key}
                type="button"
                disabled={busy}
                aria-pressed={item === i}
                onClick={() => {
                  pick(i.key);
                  notice("");
                }}
                className={
                  "min-w-0 rounded-xl border p-3 text-left " +
                  (item === i ? "border-primary bg-brand-tint" : "")
                }
              >
                <strong>
                  {i.label} · {metric(conversion(i.current))}
                </strong>
                <span className="block">
                  {i.current.payers} de {i.current.leads} pagaram ·{" "}
                  {real(i.current.paid)}
                </span>
                <span className={muted}>
                  {i.current.won} vendas · Antes{" "}
                  {metric(conversion(i.previous))} ({i.previous.payers} de{" "}
                  {i.previous.leads})
                </span>
              </button>
            ))}
          </div>
          {proposal ? (
            <>
              <h3 className="font-semibold">Hipótese para o Laboratório</h3>
              <p>{proposal.reason}</p>
              <p className="rounded-lg bg-subtle p-3">{proposal.correction}</p>
              {dimension !== "agent" && data.agents.length > 0 && (
                <label className="min-w-0 font-medium">
                  Agente para o teste · versão {data.revision}
                  <select
                    disabled={busy}
                    value={agent}
                    className={field}
                    onChange={(e) => {
                      setAgent(e.target.value);
                      notice("");
                    }}
                  >
                    {data.agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {data.agents.some((a) => a.id === target) ? (
                <div>
                  <Button
                    className="h-auto max-w-full whitespace-normal"
                    disabled={busy}
                    onClick={send}
                  >
                    {busy ? "Registrando…" : "Preparar comparação"}
                  </Button>
                  <p className={muted}>
                    Cria uma sugestão para revisão. A simulação e a publicação
                    exigem ações separadas.
                  </p>
                </div>
              ) : (
                <p>Escolha um agente publicado para testar.</p>
              )}
            </>
          ) : (
            <p className={muted}>
              A partir de 5 leads no grupo atual, você pode propor um teste
              exploratório. Esse mínimo não garante significância estatística.
            </p>
          )}
        </>
      )}
      <p role="status">{message}</p>
      <a
        className="font-medium text-brand-text underline"
        href="/lab?aba=aprendizado"
      >
        Abrir aprendizado no Laboratório
      </a>
    </>
  );
}

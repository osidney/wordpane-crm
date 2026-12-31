"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Target,
  Clock,
  MapPin,
  Smartphone,
  Workflow,
  HandCoins,
  Download,
  Files,
  Sparkles,
  Lightbulb,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chart, Kpis, Head, Bar, currency, num, pct, date } from "./charts";
import type { MarketingReport, Provider } from "@/lib/marketing";
import { campaignCsv, type PaidSetup } from "@/lib/paid-dashboard";
import { savePaidDashboard } from "@/server/marketing/paid-dashboard";
import s from "./marketing.module.css";
import u from "./paid.module.css";
type Props = {
  data: MarketingReport;
  setup: PaidSetup;
  scope: {
    days: 7 | 30 | 90;
    currency: string;
    account?: string;
    provider?: Provider;
  };
};
function download(filename: string, content: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function useSave(scope: Props["scope"]) {
  const [message, tell] = useState(""),
    [busy, set] = useState(false),
    router = useRouter();
  async function save(input: Parameters<typeof savePaidDashboard>[1]) {
    set(true);
    tell("");
    try {
      const error = await savePaidDashboard(scope, input);
      tell(error || "Dados salvos.");
      if (!error) router.refresh();
      return !error;
    } catch {
      tell("Não foi possível salvar. Confira sua conexão e tente novamente.");
      return false;
    } finally {
      set(false);
    }
  }
  return { save, busy, message, tell };
}
export function Targets({ data, setup, scope }: Props) {
  const { save, busy, message } = useSave(scope),
    [edit, toggle] = useState(false),
    g = setup.goals,
    m = data.totals,
    money = currency(data.currency);
  const fields = [
    ["budget", "Verba", m.spend],
    ["sales", "Vendas", m.sales],
    ["revenue", "Receita atribuída", m.revenue],
  ] as const;
  return (
    <section className={s.card}>
      <Head title={"Metas · últimos " + scope.days + " dias"} icon={Target}>
        <Button size="sm" variant="outline" onClick={() => toggle(!edit)}>
          {edit ? "Cancelar" : g ? "Editar metas" : "Definir metas"}
        </Button>
      </Head>
      <small>
        Metas contínuas para o período, a moeda e a seleção de contas atuais. A
        verba é uma referência e não altera os anúncios.
      </small>
      {edit ? (
        <form
          className={s.stack}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            if (
              await save({
                budget: Number(form.get("budget")),
                sales: Number(form.get("sales")),
                revenue: Number(form.get("revenue")),
              })
            )
              toggle(false);
          }}
        >
          <div className={u.fields}>
            {fields.map(([id, title]) => (
              <label className={s.stack} key={id}>
                {title} {id !== "sales" && data.currency}
                <input
                  type="number"
                  name={id}
                  min="0"
                  step={id === "sales" ? 1 : 0.01}
                  defaultValue={g?.[id] ?? 0}
                  required
                />
              </label>
            ))}
          </div>
          <small>Use zero para deixar uma meta sem definição.</small>
          <div>
            <Button type="submit" disabled={busy}>
              Salvar metas
            </Button>
          </div>
        </form>
      ) : (
        g && (
          <div className={u.fields}>
            {fields.map(([id, title, n]) => {
              const format = id === "sales" ? num : money;
              return (
                <div key={id}>
                  <p>{title}</p>
                  {g[id] && !data.campaigns.length ? (
                    <strong>Meta de {format(g[id])}</strong>
                  ) : g[id] ? (
                    <>
                      <strong>
                        {format(n)} de {format(g[id])}
                      </strong>
                      <progress
                        max={g[id]}
                        value={Math.max(0, n)}
                        aria-label={title}
                      />
                      <small>
                        {pct(n, g[id])}{" "}
                        {id === "budget" && n > g[id] ? "· Acima da verba" : ""}
                      </small>
                    </>
                  ) : (
                    <small>Sem meta</small>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
export function PaidTraffic({ data, setup, scope }: Props) {
  const { save, busy, message, tell } = useSave(scope),
    heat = data.heat ?? [],
    peak = Math.max(0, ...heat),
    week = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
    times = ["00–04", "04–08", "08–12", "12–16", "16–20", "20–24"];
  function segment(d: "dispositivo" | "regiao") {
    const list = setup.segments.filter((x) => x.dimension === d),
      sum = list.reduce((n, x) => n + x.clicks, 0);
    return (
      <section className={s.card}>
        <Head
          title={
            d === "regiao" ? "Cliques por região" : "Cliques por dispositivo"
          }
          icon={d === "regiao" ? MapPin : Smartphone}
        />
        {sum > 0 ? (
          <>
            <small>
              {num(sum)} de {num(data.totals.clicks)} cliques com detalhamento
              importado
            </small>
            <div className={u.scroll}>
              {list.map((x) => (
                <Bar
                  key={x.label}
                  name={x.label}
                  value={x.clicks / sum}
                  right={num(x.clicks) + " · " + pct(x.clicks, sum)}
                />
              ))}
            </div>
          </>
        ) : (
          <p>
            Sem detalhamento para esta seleção. Importe o relatório de cliques
            da plataforma.
          </p>
        )}
      </section>
    );
  }
  return (
    <>
      <Kpis data={data} traffic />
      <div className={s.two}>
        <Chart data={data} initial={2} />
        {segment("dispositivo")}
      </div>
      <div className={s.two}>
        <section className={s.card}>
          <Head title="Leads por dia e horário" icon={Clock} />
          {peak ? (
            <>
              <div className={u.heat}>
                <small>Hora</small>
                {week.map((d) => (
                  <small key={d}>{d}</small>
                ))}
                {times.map((t, i) => (
                  <div key={t} style={{ display: "contents" }}>
                    <small>{t}</small>
                    {week.map((d, j) => {
                      const n = heat[7 * i + j] ?? 0;
                      return (
                        <b
                          key={d}
                          title={d + " · " + t + "h · " + n + " leads"}
                          style={{
                            background:
                              "color-mix(in srgb,var(--accent) " +
                              Math.round(6 + (40 * n) / peak) +
                              "%, var(--bg-raised))",
                          }}
                        >
                          {num(n)}
                        </b>
                      );
                    })}
                  </div>
                ))}
              </div>
              <small>
                Criação dos leads atribuídos · {data.timeZone} · Pico de {peak}{" "}
                no intervalo das {times[Math.floor(heat.indexOf(peak) / 7)]}h (
                {week[heat.indexOf(peak) % 7]}).
              </small>
            </>
          ) : (
            <p>Sem leads atribuídos a anúncios neste período.</p>
          )}
        </section>
        {segment("regiao")}
      </div>
      <section className={s.card}>
        <details>
          <summary className="cursor-pointer font-semibold">
            Importar detalhamento de cliques
          </summary>
          <div className={s.stack}>
            <p>
              Selecione uma conta. Use CSV em UTF-8 com data, dimensão
              (dispositivo ou regiao), categoria e cliques. Informe todos os
              cliques do dia para cada dimensão dentro do período selecionado. O
              modelo traz duas linhas de exemplo.
            </p>
            <div className={s.row}>
              <Button
                variant="outline"
                onClick={() =>
                  download(
                    "modelo.csv",
                    "data;dimensao;categoria;cliques\n" +
                      data.start +
                      ";dispositivo;Celular;10\n" +
                      data.start +
                      ";regiao;SP;10",
                  )
                }
              >
                Baixar modelo
              </Button>
              {scope.account ? (
                <input
                  disabled={busy}
                  aria-label="Importar CSV de cliques"
                  type="file"
                  accept=".csv"
                  className="max-w-full"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (f.size > 400000) return tell("Limite de 400 KB.");
                    if (
                      (await askCrm({title:"Importar detalhamentos?", message:"Substituir os detalhamentos da conta para os dias e dimensões deste arquivo?", confirmLabel:"Substituir dados", tone:"warning"}))
                    )
                      await save(await f.text());
                  }}
                />
              ) : (
                <small>Escolha uma conta no filtro acima para importar.</small>
              )}
            </div>
            <p role="status">{message}</p>
          </div>
        </details>
      </section>
    </>
  );
}
export function Funnel({ data }: { data: MarketingReport }) {
  const m = data.totals,
    money = currency(data.currency);
  const steps = [
    ["Impressões", m.impressions],
    ["Cliques", m.clicks],
    ["Leads", m.leads],
    ["Qualificados", m.qualified],
    ["Propostas", m.proposals],
    ["Vendas", m.sales],
  ] as const;
  const ratio = (a: number, b: number) => (b ? money(a / b, true) : "—");
  const financial = [
    ["Custo por lead", ratio(m.spend, m.leads)],
    ["Por lead qualificado", ratio(m.spend, m.qualified)],
    ["Mídia por venda", ratio(m.spend, m.sales)],
    ["Ticket médio", ratio(m.revenue, m.sales)],
    ["Receita atribuída", money(m.revenue)],
    ["Recebimentos vinculados", data.currency === "BRL" ? money(m.paid) : "—"],
  ];
  return (
    <div className={s.two}>
      <section className={s.card}>
        <Head title="Do anúncio ao fechamento" icon={Workflow} />
        <div className={u.stage}>
          <small>Indicador</small>
          <small>Volume</small>
          <small>Razão</small>
        </div>
        {steps.map(([name, n], i) => (
          <div className={u.stage} key={name}>
            <span>{name}</span>
            <strong
              style={{
                marginInline: i * 5 + "%",
                background:
                  "color-mix(in srgb,var(--accent) " +
                  (9 + 6 * i) +
                  "%,var(--bg-raised))",
              }}
            >
              {num(n)}
            </strong>
            <b>
              {i === 0 || i === 4
                ? "—"
                : pct(n, i === 5 ? m.leads : steps[i - 1]![1])}
            </b>
          </div>
        ))}
        <small>
          Razão sobre o indicador anterior, exceto vendas sobre leads. Propostas
          contam documentos dos contatos e podem se repetir. Larguras
          ilustrativas.
        </small>
      </section>
      <section className={s.card}>
        <Head title="Retorno comercial" icon={HandCoins} />
        {financial.map(([t, v]) => (
          <div key={t} className={s.between + " " + s.line}>
            <p>{t}</p>
            <strong>{v}</strong>
          </div>
        ))}
        <small>
          Recebimentos Asaas dos leads do período, disponíveis em reais. O custo
          de mídia exclui despesas comerciais.
        </small>
      </section>
    </div>
  );
}
export function Advisor({
  data,
  ask,
  task,
  goals,
}: {
  data: MarketingReport;
  ask: (q: string) => void;
  task: (q: string) => void;
  goals?: PaidSetup["goals"];
}) {
  const money = currency(data.currency),
    m = data.totals,
    [extra, set] = useState(10);
  const best = data.campaigns
    .filter((x) => x.spend > 0 && x.revenue > 0)
    .sort((a, b) => b.revenue / b.spend - a.revenue / a.spend)[0];
  const check = data.campaigns
    .filter((x) => x.spend > 0 && !x.sales)
    .sort((a, b) => b.spend - a.spend)[0];
  const questions = [
    "Qual campanha tem o menor custo por lead qualificado?",
    "Como melhorar a conversão de leads em vendas?",
    "Quais criativos precisam de revisão?",
  ];
  if (goals?.revenue)
    questions.push(
      "Como atingir a meta de receita de " +
        money(goals.revenue) +
        " neste período?",
    );
  return (
    <div className={s.half}>
      <section className={s.card}>
        <Head title="Decisões de mídia" icon={Lightbulb} />
        {best && (
          <>
            <h3>{best.name} · maior ROAS</h3>
            <p>
              Retorno de {num(best.revenue / best.spend, 2)}x sobre{" "}
              {money(best.spend)} em mídia. Simule a variação do investimento
              para um período equivalente.
            </p>
            <label className={s.stack}>
              Ajuste de {extra}% ·{" "}
              {money((best.spend * (100 + extra)) / 100, true)}
              <input
                aria-label="Simular variação da verba"
                type="range"
                min="-50"
                max="50"
                value={extra}
                onChange={(e) => set(+e.target.value)}
              />
            </label>
            <small>
              Simulação sem alteração de verba ou previsão de receita.
            </small>
          </>
        )}
        {check && (
          <>
            <p>
              {check.name} consumiu {money(check.spend)} sem vendas atribuídas.
              Confira o rastreamento e a qualidade dos leads.
            </p>
            <div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  task(
                    ("Revisar rastreamento e leads de " + check.name).slice(
                      0,
                      150,
                    ),
                  )
                }
              >
                Revisar tarefa
              </Button>
            </div>
          </>
        )}
        {!check && !best && <p>Sem investimento para comparar campanhas.</p>}
        {goals?.revenue ? (
          <small>
            {m.revenue >= goals.revenue
              ? "Meta de receita atingida."
              : "Faltam " +
                money(goals.revenue - m.revenue) +
                " para a meta de receita."}
          </small>
        ) : null}
      </section>
      <section className={s.card}>
        <Head title="Pergunte à equipe" icon={Sparkles} />
        {questions.map((q) => (
          <Button
            key={q}
            variant="outline"
            className="h-auto whitespace-normal text-left justify-start py-3"
            onClick={() => ask(q)}
          >
            {q}
          </Button>
        ))}
        <small>Revise a pergunta antes de consultar a IA.</small>
      </section>
    </div>
  );
}
export function ReportPreview({
  data,
  brand,
  reports,
  emptyState,
  ask,
}: {
  data: MarketingReport;
  brand: string;
  reports: ReactNode;
  emptyState: ReactNode;
  ask: () => void;
}) {
  const m = data.totals,
    money = currency(data.currency);
  return (
    <div className={s.two}>
      <section className={s.card}>
        <Head title="Prévia de desempenho" icon={Files} />
        {emptyState ?? (
          <>
            <div className={u.cover}>
              <b>{brand}</b>
              <div>
                {date(data.start)} – {date(data.end)}
              </div>
              <h2>Resultados de mídia paga</h2>
              {money(m.revenue)} em receita atribuída · {m.sales} vendas · ROAS{" "}
              {m.spend ? num(m.revenue / m.spend, 2) + "x" : "—"}
            </div>
            <h3>Resumo executivo</h3>
            <p>
              Com {money(m.spend)} investidos, as campanhas registraram{" "}
              {num(m.clicks)} cliques e {num(m.leads)} leads atribuídos.{" "}
              {m.leads
                ? "A taxa de qualificação foi de " + pct(m.qualified, m.leads) + "."
                : ""}
            </p>
            <div>
              <Button variant="outline" onClick={ask}>
                <Sparkles size={15} />
                Analisar com IA
              </Button>
            </div>
            <Chart data={data} />
          </>
        )}
      </section>
      <div className={s.stack}>
        <section className={s.card}>
          <Head title="Arquivo e compartilhamento" icon={Files} />
          <p>
            Gere o PDF da seleção atual, consulte o histórico ou crie um link
            privado revogável. O arquivo mensal reúne todas as contas da moeda
            escolhida.
          </p>
          {reports}
          <small>
            A geração mensal não envia mensagens. Gere um link para agendar o
            envio por e-mail ou WhatsApp.
          </small>
        </section>
        <section className={s.card}>
          <Head title="Planilha de campanhas" icon={Download} />
          <p>
            {data.campaigns.length} campanhas · {data.currency} · CSV para Excel
          </p>
          <Button
            variant="outline"
            disabled={!data.campaigns.length}
            onClick={() =>
              download(
                "campanhas-" + data.start + "-" + data.end + ".csv",
                campaignCsv(data),
              )
            }
          >
            Exportar CSV
          </Button>
        </section>
      </div>
    </div>
  );
}

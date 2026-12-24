"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ClipboardCheck,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  providerNames,
  type Campaign,
  type MarketingReport,
  type Provider,
} from "@/lib/marketing";
import { advice, reallocation } from "@/lib/paid-specialist";
import {
  paidGuardState,
  paidDiagnosis,
  setPaidGuard,
} from "@/server/marketing/paid-specialist";
import { createMarketingTask } from "@/server/marketing/actions";
import { CampaignControl } from "./campaign-control";
import { currency, roas, pct } from "./charts";
import type { Account } from "./accounts";
import s from "./marketing.module.css";

type Context = {
  data: MarketingReport;
  accounts: Account[];
  days: number;
  provider?: Provider;
  account?: string;
};
type State = Awaited<ReturnType<typeof paidGuardState>>;
const label: Record<string, string> = {
  armed: "Monitorando",
  expired: "Expirada",
  review: "Requer revisão",
  accepted: "Pausa aceita",
  sending: "Solicitando pausa",
  cancelled: "Cancelada",
};
const stamp = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });

export function PaidSpecialist({
  data,
  accounts,
  days,
  provider,
  account,
}: Context) {
  const [state, setState] = useState<State>(),
    [index, select] = useState(0),
    [error, fail] = useState("");
  const [saving, setSaving] = useState(false),
    [notice, setNotice] = useState("");
  const campaigns = data.campaigns;
  const c = campaigns[index] ?? campaigns[0];
  const conn = accounts.find(
    (a) => a.provider === c?.provider && a.id === c.accountId,
  );
  useEffect(() => {
    let live = true;
    void paidGuardState()
      .then((r) => {
        if (live) setState(r);
      })
      .catch(() => {
        if (live) fail("Não foi possível consultar as proteções.");
      });
    return () => {
      live = false;
    };
  }, []);
  async function save(q?: unknown) {
    setSaving(true);
    fail("");
    setNotice("");
    try {
      if (q) setNotice(await setPaidGuard(q));
      setState(await paidGuardState());
    } catch {
      fail("Atualize o histórico para confirmar o estado da proteção.");
    } finally {
      setSaving(false);
    }
  }
  const changes =
    state?.changes.filter(
      (r) =>
        (!provider || r.provider === provider) &&
        (!account || r.account === account),
    ) ?? [];
  const history =
    state?.history.filter(
      (r) =>
        (!provider || r.provider === provider) &&
        (!account || r.account === account),
    ) ?? [];
  return (
    <div className={s.stack}>
      <section className={"wp-advisor p-5 " + s.between}>
        <div className={s.row}>
          <span
            aria-hidden
            className="mr-2 block h-14 w-14 shrink-0 rounded-full border-2 border-white/30 bg-cover"
            style={{ backgroundImage: "url(/agent-portraits/enzo.webp)" }}
          />
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold uppercase tracking-widest">
              Enzo · Mídia paga
            </span>
            <h2>Especialista em tráfego pago</h2>
            <p>Compare campanhas, planeje testes e monitore o investimento.</p>
          </div>
        </div>
        <Link
          href="/agent?aba=missoes&area=ads"
          className="crm-band-button inline-flex items-center gap-2 px-4 font-semibold"
        >
          <Target size={16} />
          Planejar missão
        </Link>
      </section>
      {c ? (
        <>
          <section className={s.card}>
            <div className={s.between}>
              <h2>Campanha em análise</h2>
              <small>
                Últimos {days} dias · {data.currency}
              </small>
            </div>
            <select
              aria-label="Campanha em análise"
              value={campaigns.indexOf(c)}
              onChange={(e) => {
                select(Number(e.target.value));
                setNotice("");
              }}
              disabled={saving}
            >
              {campaigns.map((a, i) => (
                <option key={i} value={i}>
                  {a.name} · {providerNames[a.provider]} · {a.accountId} ·{" "}
                  {a.id}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ["Investimento", currency(data.currency)(c.spend)],
                ["Qualificados", c.qualified + " de " + c.leads],
                ["Vendas", c.sales],
                ["ROAS", roas(c)],
              ].map(([k, v]) => (
                <div className={s.note} key={k}>
                  <small>{k}</small>
                  <strong className="text-lg">{v}</strong>
                </div>
              ))}
            </div>
            {conn && (
              <small>
                {conn.name} ·{" "}
                {conn.error
                  ? "Falha de sincronização"
                  : conn.syncedAt
                    ? "Sincronizada em " + stamp(conn.syncedAt)
                    : "Sincronização pendente"}
              </small>
            )}
          </section>
          <Analysis
            key={JSON.stringify([c.accountId, c.provider, c.id])}
            c={c}
            data={data}
            conn={conn}
            days={days}
            state={state}
            saving={saving}
            save={save}
          />
        </>
      ) : (
        <section className={s.card}>
          <h2>Prepare sua primeira análise</h2>
          <p>
            {accounts.length
              ? "Sem campanhas para os filtros atuais. Confira a sincronização, o período e a moeda."
              : "Conecte uma conta de anúncios e sincronize os dados para começar."}
          </p>
          <div>
            <Link
              className={buttonVariants({ variant: "outline" })}
              href="/marketing?section=accounts"
            >
              Ver contas <ArrowRight size={15} />
            </Link>
          </div>
        </section>
      )}
      {(error || notice) && (
        <p role="status" className={s.note}>
          {error || notice}
        </p>
      )}
      <section className={s.card}>
        <div className={s.between}>
          <h2>Proteções e histórico</h2>
          <Button
            disabled={saving}
            size="sm"
            variant="outline"
            onClick={() => save()}
          >
            Atualizar
          </Button>
        </div>
        <p>
          O monitoramento acompanha o gasto diário sincronizado da campanha. A
          pausa geral das missões ou da autonomia suspende as próximas
          verificações automáticas.
        </p>
        {!state?.automatic && (
          <small>
            Pausas automáticas desativadas nesta instalação. O simulador local
            não altera campanhas.
          </small>
        )}
        {!history.length && (
          <div className={s.note}>
            {state === undefined
              ? "Consultando proteções…"
              : "Nenhuma proteção encontrada nesta seleção."}
          </div>
        )}
        {history.map((r) => (
          <div key={r.id} className={s.note}>
            <div className={s.between}>
              <strong>{r.name}</strong>
              <span className={s.badge}>{label[r.state]}</span>
            </div>
            <small>
              {r.provider} · Conta {r.account} · Campanha {r.campaign} · Limite{" "}
              {currency(r.currency)(r.threshold)}{" "}
              {r.observed != null
                ? "· Gasto observado " + currency(r.currency)(r.observed)
                : ""}
            </small>
            <p>{r.detail}</p>
            <div className={s.between}>
              <small>
                Autorizada em {stamp(r.approved)} · Atualizada em{" "}
                {stamp(r.changed)}{" "}
                {r.state === "armed" && "· Válida até " + stamp(r.expires)}
              </small>
              {r.state === "armed" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => save({ action: "cancel", id: r.id })}
                >
                  Cancelar proteção
                </Button>
              )}
            </div>
          </div>
        ))}
        {changes.length > 0 && (
          <details>
            <summary className="cursor-pointer font-semibold">
              Alterações assistidas · {changes.length}
            </summary>
            <div className={s.stack}>
              {changes.map((x) => (
                <div className={s.note} key={x.id}>
                  <strong>
                    {x.name} · {x.action}
                  </strong>
                  <small>
                    {x.provider} · Conta {x.account} · Campanha {x.campaign}
                  </small>
                  <span>
                    {x.accepted
                      ? "Aceita pela Zernio"
                      : "Confira o estado na plataforma"}{" "}
                    · {x.actor} · {stamp(x.date)}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}

function Analysis({
  c,
  data,
  conn,
  days,
  state,
  saving,
  save,
}: {
  c: Campaign;
  data: MarketingReport;
  conn?: Account;
  days: number;
  state?: State;
  saving: boolean;
  save: (q: unknown) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [message, show] = useState(""),
    [result, setResult] =
      useState<Awaited<ReturnType<typeof paidDiagnosis>>["result"]>();
  const [percent, adjust] = useState(10),
    [amount, setAmount] = useState(""),
    [confirm, setConfirm] = useState(false);
  const [created, setCreated] = useState(false);
  const money = currency(data.currency),
    sim = reallocation(c, data.campaigns, percent);
  const supported =
    conn?.source === "zernio" &&
    ["x", "meta", "google", "tiktok"].includes(c.provider) &&
    c.id !== "ungrouped";
  const armed = state?.history.some(
    (r) =>
      r.provider === c.provider &&
      r.account === c.accountId &&
      r.campaign === c.id &&
      ["armed", "sending"].includes(r.state),
  );
  const threshold = Math.round(Number(amount.replace(",", ".")) * 100);
  const valid =
    /^\d+([,.]\d{1,2})?$/.test(amount) &&
    threshold >= 1 &&
    threshold <= 10000000000;
  async function analyze(ai: boolean) {
    setBusy(true);
    show("");
    try {
      const r = await paidDiagnosis({
        selection: {
          days,
          currency: data.currency,
          provider: c.provider,
          account: c.accountId,
        },
        campaign: c.id,
        ai,
      });
      if (r.result) setResult(r.result);
      if (r.error) show(r.error);
    } catch {
      show("Não foi possível concluir a análise. Confira a conexão.");
    } finally {
      setBusy(false);
    }
  }
  async function task() {
    setBusy(true);
    show("");
    try {
      const r = await createMarketingTask(
        ("Revisar mídia paga · " + c.name).slice(0, 150),
        [
          providerNames[c.provider] + " · " + c.accountId + " · " + c.id,
          result?.diagnosis ?? advice(c),
          result?.nextStep,
          result?.measurement,
          "/marketing?" +
            new URLSearchParams({
              section: "especialista",
              provider: c.provider,
              account: c.accountId,
              currency: data.currency,
              days: String(days),
            }),
        ]
          .filter(Boolean)
          .join("\n"),
      );
      if (r.ok) setCreated(true);
      show(r.error || "Tarefa criada para sua equipe.");
    } catch {
      show("Confira a lista de tarefas antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.two}>
      <div className={s.stack}>
        <section className={s.card}>
          <div className={s.head}>
            <h2>
              <Sparkles size={17} />
              {result?.source ?? "Leitura dos indicadores"}
            </h2>
          </div>
          <p>{result?.diagnosis ?? advice(c)}</p>
          {result && (
            <div className={s.note}>
              <strong>Próximo passo</strong>
              <p>{result.nextStep}</p>
              <strong>Como medir</strong>
              <p>{result.measurement}</p>
            </div>
          )}
          <div className={s.row}>
            <Button disabled={busy} onClick={() => analyze(true)}>
              <Sparkles size={16} />
              Analisar com Enzo
            </Button>
            <Button variant="outline" disabled={busy || created} onClick={task}>
              <ClipboardCheck size={16} />
              {created ? "Tarefa criada" : "Criar tarefa"}
            </Button>
          </div>
          <small>
            A IA recebe os totais da campanha e dos cinco criativos com maior
            gasto, sem dados pessoais dos contatos. A análise pode consumir
            créditos.
          </small>
          {busy && <p role="status">Processando…</p>}
          {message && <p role="status">{message}</p>}
        </section>
        <section className={s.card}>
          <div className={s.between}>
            <h2>Atendimento por responsável</h2>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => analyze(false)}
            >
              Conferir equipe
            </Button>
          </div>
          <small>
            Responsável atual da conversa mais recente de cada lead atribuído. A
            atribuição de atendimento pode mudar após uma venda.
          </small>
          {result?.team.map((a, i) => (
            <div key={i} className={s.between + " " + s.line}>
              <strong>{a.name}</strong>
              <small>
                {a.leads} leads · {a.qualified} qualificados · {a.sales} vendas
                · {pct(a.sales, a.leads)}
              </small>
            </div>
          ))}
          {result && !result.team.length && (
            <p>Sem leads atribuídos nesta campanha.</p>
          )}
        </section>
        <section className={s.card}>
          <h2>Criativos por investimento</h2>
          {!c.ads.length && (
            <small>A conta não detalhou os anúncios no período.</small>
          )}
          {[...c.ads]
            .sort((a, b) => b.spend - a.spend)
            .slice(0, 5)
            .map((a, i) => (
              <div key={a.id} className={s.between + " " + s.line}>
                <strong>
                  {i + 1}. {a.name}
                </strong>
                <small>
                  {money(a.spend)} · {a.leads} leads · {a.sales} vendas · ROAS{" "}
                  {roas(a)}
                </small>
              </div>
            ))}
        </section>
      </div>
      <div className={s.stack}>
        <section className={s.card}>
          <div className={s.head}>
            <h2>
              <ChartNoAxesCombined size={17} />
              Simular redistribuição
            </h2>
          </div>
          {sim ? (
            <>
              <label className="grid gap-2">
                Parcela do gasto histórico · até {percent}%
                <input
                  type="range"
                  min={1}
                  max={20}
                  value={percent}
                  onChange={(e) => adjust(Number(e.target.value))}
                />
              </label>
              <p>
                Teste {money(sim.amount)} em{" "}
                <strong>{sim.recipient.name}</strong>, que teve ROAS de{" "}
                {roas(sim.recipient)}.
              </p>
              <div className={s.note}>
                <span>
                  {c.name} · {money(sim.source)}
                </span>
                <span>
                  {sim.recipient.name} · {money(sim.destination)}
                </span>
              </div>
              <small>
                Valor total preservado. O aumento simulado é limitado a 20% do
                histórico de destino. Nenhuma verba será alterada.
              </small>
            </>
          ) : (
            <small>
              Sem sugestão segura. A comparação exige pelo menos cinco leads por
              campanha, qualificação na origem e uma alternativa na mesma conta
              com duas vendas, ROAS maior e acima de 1.
            </small>
          )}
        </section>
        <section className={s.card}>
          <div className={s.head}>
            <h2>
              <ShieldCheck size={17} />
              Proteção de investimento
            </h2>
          </div>
          <p>
            Uma única pausa quando o gasto diário sincronizado atingir o limite.
            A campanha permanece pausada até a retomada manual.
          </p>
          <small>
            Válida por 30 dias. Pode haver gasto adicional até a próxima
            sincronização. Configure o orçamento também na plataforma de
            anúncios.
          </small>
          {!supported ? (
            <small>
              Escolha uma campanha da Zernio no Google, Meta, TikTok ou X.
            </small>
          ) : (
            <>
              {state?.manual && <CampaignControl campaign={c} />}
              <label className="grid gap-2 text-sm">
                Limite diário · {data.currency}
                <input
                  className="h-10 min-w-0 rounded-xl border bg-card px-3"
                  inputMode="decimal"
                  value={amount}
                  placeholder="Ex. 250,00"
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <Button
                variant="outline"
                disabled={!valid || armed || saving}
                onClick={() => setConfirm(true)}
              >
                {armed ? "Proteção já configurada" : "Revisar proteção"}
              </Button>
            </>
          )}
        </section>
      </div>
      {confirm && conn && (
        <CrmDialog
          compact
          title="Pausa automática"
          icon={ShieldCheck}
          busy={saving}
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => setConfirm(false)}
              >
                Fechar
              </Button>
              {state?.automatic && (
                <Button
                  disabled={saving}
                  onClick={async () => {
                    await save({
                      action: "arm",
                      approved: true,
                      name: c.name,
                      currency: data.currency,
                      timezone: conn.timezone,
                      provider: c.provider,
                      account: c.accountId,
                      campaign: c.id,
                      threshold,
                    });
                    setConfirm(false);
                  }}
                >
                  Autorizar pausa
                </Button>
              )}
            </>
          }
        >
          <div className={s.stack}>
            <strong>{c.name}</strong>
            <p>
              {providerNames[c.provider]} · Conta {c.accountId} · Campanha{" "}
              {c.id}
            </p>
            <p>
              Pausar uma vez se o gasto sincronizado do dia atingir{" "}
              {money(threshold / 100)} em {conn.timezone}. Autorização por até
              30 dias, sem retomada ou alteração de verba automática.
            </p>
            {!state?.automatic && (
              <strong>
                Prévia apenas. A automação está desativada nesta instalação.
              </strong>
            )}
          </div>
        </CrmDialog>
      )}
    </div>
  );
}

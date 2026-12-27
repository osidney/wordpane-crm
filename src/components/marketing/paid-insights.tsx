"use client";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  ChartNoAxesCombined,
  Route,
  RefreshCw,
  Link2,
  Copy,
  Activity,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SessionPages } from "@/components/ui/page-controls";
import {
  providerNames,
  providers,
  type MarketingReport,
  type Provider,
} from "@/lib/marketing";
import { paidRows, trackingLink, type PaidView } from "@/lib/paid-performance";
import { adsDiagnostics, journeyPage } from "@/server/marketing/paid-journey";
import { JourneyButton } from "./journey-button";
import { currency, Head, num } from "./charts";
import s from "./marketing.module.css";
import css from "./paid-insights.module.css";

export function Profit({
  data,
  view,
}: {
  data: MarketingReport;
  view: PaidView;
}) {
  const [level, set] = useState(view),
    [page, go] = useState(1);
  const rows = paidRows(data, level),
    money = currency(data.currency),
    m = data.totals;
  const detailed = level === "group" || level === "audience";
  const ratio = (v: number, d: number) => (d > 0 ? num(v / d, 2) + "×" : "—");
  return (
    <section className={s.card}>
      <div className={s.between}>
        <Head
          title={
            level === "group"
              ? "Conjuntos de anúncios"
              : level === "audience"
                ? "Públicos"
                : "Rentabilidade da mídia"
          }
          icon={ChartNoAxesCombined}
        />
        {!detailed && (
          <select
            aria-label="Comparar por"
            value={level}
            onChange={(e) => {
              set(e.target.value as PaidView);
              go(1);
            }}
          >
            <option value="channel">Por plataforma</option>
            <option value="campaign">Por campanha</option>
          </select>
        )}
      </div>
      {!detailed && (
        <div className={css.kpis}>
          {[
            ["Investimento", money(m.spend)],
            ["Vendas ganhas", money(m.revenue)],
            ["Recebido · Asaas", data.currency === "BRL" ? money(m.paid) : "—"],
            ["ROAS", ratio(m.revenue, m.spend)],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}
      {rows.length ? (
        <div className={css.scroll}>
          <table>
            <thead>
              <tr>
                {[
                  "Origem",
                  "Investimento",
                  "Leads",
                  "Qualificados",
                  "Vendas",
                  "CAC de mídia",
                  "Vendido",
                  "Recebido",
                  "ROAS",
                ].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice((page - 1) * 10, page * 10).map((r, i) => (
                <tr key={i}>
                  <td>
                    <strong>{r.name}</strong>
                    <small className="block">{r.source}</small>
                  </td>
                  <td>{r.tracked ? money(r.spend) : "—"}</td>
                  <td>{r.leads}</td>
                  <td>{r.qualified}</td>
                  <td>{r.sales}</td>
                  <td>
                    {r.tracked && r.sales
                      ? money(r.spend / r.sales, true)
                      : "—"}
                  </td>
                  <td>{money(r.revenue)}</td>
                  <td>{data.currency === "BRL" ? money(r.paid) : "—"}</td>
                  <td>
                    <span className={s.badge}>{ratio(r.revenue, r.spend)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={css.hint}>
          {detailed
            ? "Sem detalhamento nesta seleção. Sincronize a conta ou use links com o identificador do conjunto e o nome do público."
            : "Nenhum investimento ou lead atribuído no período."}
        </div>
      )}
      <SessionPages
        page={page}
        pages={Math.ceil(rows.length / 10)}
        onChange={go}
      />
      <small>
        {detailed
          ? "Somente dimensões recebidas da plataforma ou informadas no link. Traço indica custo ou razão indisponível. "
          : ""}
        Vendas dos leads captados no período. ROAS usa o valor ganho dividido
        pelo investimento. O recebido considera cobranças liquidadas em reais no
        Asaas. CAC de mídia considera o investimento por cliente ganho e exclui
        custos da equipe.
      </small>
    </section>
  );
}

type Scope = {
  days: number;
  currency: string;
  provider?: Provider;
  account?: string;
};
export function Journeys({ scope }: { scope: Scope }) {
  const [q, change] = useState(""),
    [page, go] = useState(1),
    [data, set] = useState<Awaited<ReturnType<typeof journeyPage>> | null>();
  const { days, currency, provider, account } = scope;
  useEffect(() => {
    let active = true;
    set(undefined);
    const timer = setTimeout(() => {
      journeyPage({ days, currency, provider, account }, q, page - 1)
        .then((d) => {
          if (active) set(d);
        })
        .catch(() => {
          if (active) set(null);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [days, currency, provider, account, q, page]);
  return (
    <section className={s.card}>
      <div className={s.between}>
        <Head title="Jornada dos clientes" icon={Route} />
        <input
          aria-label="Buscar jornada"
          maxLength={120}
          placeholder="Cliente, campanha ou anúncio"
          className="w-full sm:w-72"
          value={q}
          onChange={(e) => {
            change(e.target.value);
            go(1);
          }}
        />
      </div>
      <p role="status">
        {data === null
          ? "Falha ao consultar a jornada. Confira seu acesso."
          : !data
            ? "Pesquisando jornadas…"
            : data.total
              ? num(data.total) + " negociações com origem identificada"
              : "Nenhuma negociação atribuída nesta seleção. Confira os IDs da campanha e a sincronização em Diagnóstico."}
      </p>
      {data?.items.map((l) => (
        <div className={s.line + " " + s.between} key={l.id}>
          <div className="min-w-0 flex-1 basis-48">
            <h3>{l.name}</h3>
            <small>
              {providerNames[l.provider]} · {l.campaign}
              {l.ad && " · " + l.ad}
            </small>
          </div>
          <span className={s.badge}>{l.quality}</span>
          <JourneyButton contact={l.contactId} />
        </div>
      ))}
      {data && (
        <SessionPages
          page={page}
          pages={Math.ceil(data.total / 10)}
          onChange={go}
        />
      )}
    </section>
  );
}

export function Tracking({ data }: { data: MarketingReport }) {
  const [url, input] = useState(""),
    [provider, select] = useState<Provider>(
      data.campaigns[0]?.provider || "meta",
    ),
    [campaign, pick] = useState(""),
    [ad, setAd] = useState(""),
    [group, setGroup] = useState(""),
    [audience, setAudience] = useState(""),
    [notice, warn] = useState("");
  const link = trackingLink(url, provider, campaign, ad, group, audience);
  const options = data.campaigns.filter((c) => c.provider === provider);
  return (
    <section className={s.card}>
      <Head title="Criar link rastreável" icon={Link2} />
      <p>
        Use a página do formulário como destino do anúncio. Páginas externas
        precisam repassar os parâmetros ao CRM.
      </p>
      <div className={css.fields} onChange={() => warn("")}>
        <label>
          Endereço de destino
          <input
            value={url}
            type="url"
            placeholder="https://empresa.com.br/orcamento"
            onChange={(e) => input(e.target.value)}
          />
        </label>
        <label>
          Plataforma
          <select
            value={provider}
            onChange={(e) => {
              select(e.target.value as Provider);
              pick("");
              setAd("");
              setGroup("");
              setAudience("");
            }}
          >
            {providers.map((p) => (
              <option value={p} key={p}>
                {providerNames[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          ID da campanha
          <input
            list="wp-campaigns"
            maxLength={100}
            value={campaign}
            onChange={(e) => {
              pick(e.target.value);
              setAd("");
              setGroup("");
              setAudience("");
            }}
          />
        </label>
        <datalist id="wp-campaigns">
          {options.map((c) => (
            <option key={c.accountId + c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </datalist>
        <label>
          ID do anúncio
          <input
            list="wp-creatives"
            maxLength={100}
            value={ad}
            onChange={(e) => setAd(e.target.value)}
          />
        </label>
        <datalist id="wp-creatives">
          {options
            .filter((c) => c.id === campaign)
            .flatMap((c) =>
              c.ads.map((a) => (
                <option key={c.accountId + a.id} value={a.id}>
                  {a.name}
                </option>
              )),
            )}
        </datalist>
        <label>
          ID do conjunto
          <input
            value={group}
            maxLength={100}
            onChange={(e) => setGroup(e.target.value)}
          />
        </label>
        <label>
          Público
          <input
            placeholder="Ex. Clientes recorrentes"
            maxLength={100}
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
          />
        </label>
      </div>
      <div className={css.hint}>
        {link || "Informe um endereço HTTPS e o ID da campanha."}
      </div>
      <div className={s.between}>
        <small>
          {notice ||
            "Atribuição depende de IDs compatíveis com a conta sincronizada. Use nomes de segmentos sem dados pessoais."}
        </small>
        <Button
          disabled={!link}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              warn("Link copiado.");
            } catch {
              warn("Selecione o link acima para copiar.");
            }
          }}
        >
          <Copy size={15} />
          Copiar link
        </Button>
      </div>
    </section>
  );
}

export function Diagnostics() {
  const [version, refresh] = useState(0),
    [data, set] = useState<Awaited<ReturnType<typeof adsDiagnostics>> | null>();
  useEffect(() => {
    let active = true;
    set(undefined);
    adsDiagnostics()
      .then((d) => {
        if (active) set(d);
      })
      .catch(() => {
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, [version]);
  const c = data?.counts;
  const checks: [boolean, string, string, string][] =
    data && c
      ? [
          [
            !!c.recent && !c.failed,
            "Sincronização das contas",
            c.recent +
              " atualizadas nas últimas 24 h · " +
              c.failed +
              " pendentes",
            "/marketing?section=accounts",
          ],
          [
            !!c.channels,
            "Canais com mensagens",
            c.channels + " canais com entradas em 30 dias",
            "/inbox",
          ],
          [
            !!data.funnels.length && data.funnels.every((f) => !!f.qualified),
            "Etapas de qualificação",
            data.funnels.filter((f) => f.qualified).length +
              " de " +
              data.funnels.length +
              " funis configurados",
            "/pipeline",
          ],
          [
            !!(c.refs + c.clicks),
            "Sinais de origem em 30 dias",
            c.refs +
              " referências de anúncio · " +
              c.clicks +
              " negociações com parâmetros",
            "/marketing?section=rastreamento",
          ],
          [
            data.ctwa,
            "Identificador de clique do WhatsApp",
            data.ctwa
              ? "Captura habilitada"
              : "Captura desativada nesta instalação",
            "/settings",
          ],
          [
            data.zernio && !data.simulator,
            "Envio pela Zernio",
            data.simulator
              ? "Simulador local sem envios"
              : data.zernio
                ? "Revisão manual habilitada"
                : "Somente consulta",
            "/marketing?section=conversions",
          ],
          [
            !c.issues && !c.direct,
            "Problemas de entrega",
            c.direct +
              " falhas do funil · " +
              c.issues +
              " recusas ou entregas incertas pela Zernio",
            "/marketing?section=conversions",
          ],
        ]
      : [];
  return (
    <div className={s.two}>
      <section className={s.card}>
        <div className={s.between}>
          <Head title="Diagnóstico da integração" icon={Activity} />
          <Button
            variant="outline"
            size="sm"
            disabled={data === undefined}
            onClick={() => refresh((v) => v + 1)}
          >
            <RefreshCw size={15} />
            Testar integração
          </Button>
        </div>
        <p role="status">
          {data === null
            ? "Não foi possível consultar. Tente novamente."
            : !data
              ? "Verificando configurações…"
              : "Verificação local de configurações e registros. Não envia eventos e não valida credenciais externas."}
        </p>
        {checks.map(([ok, title, desc, url]) => (
          <Link
            key={title}
            href={url}
            className={s.line + " flex items-center gap-3"}
          >
            {ok ? (
              <CheckCircle2
                aria-label="Verificado"
                className="text-accent-text"
                size={18}
              />
            ) : (
              <CircleDashed
                aria-label="Revisar"
                className="text-warning-text"
                size={18}
              />
            )}
            <div className="flex-1">
              <strong>{title}</strong>
              <small className="block">{desc}</small>
            </div>
            <ArrowUpRight size={15} />
          </Link>
        ))}
      </section>
      <section className={s.card}>
        <Head title="Conversões por funil" icon={Route} />
        <p>
          Escolha a etapa que representa uma oportunidade qualificada. Confira o
          destino antes de habilitar os envios.
        </p>
        {data?.funnels.map((f, i) => (
          <div key={i} className={s.line}>
            <h3>{f.name}</h3>
            <p>{f.qualified || "Sem etapa de qualificação"}</p>
            <div className={s.row}>
              {["Google Ads", "Meta Ads"].map((label, j) => (
                <span className={s.badge} key={label}>
                  {label} · {(j ? f.meta : f.google) ? "Ativo" : "Desativado"}
                </span>
              ))}
            </div>
          </div>
        ))}
        <Link
          className="inline-flex items-center gap-2 font-semibold text-accent-text"
          href="/pipeline"
        >
          Abrir funil de vendas <ArrowUpRight size={15} />
        </Link>
      </section>
    </div>
  );
}

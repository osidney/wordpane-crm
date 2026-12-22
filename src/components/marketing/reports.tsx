"use client";
import { useState, type ReactNode } from "react";
import { CampaignControl } from "./campaign-control";
import Link from "next/link";
import Image from "next/image";
import {
  ChevronRight,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  ExternalLink,
  Megaphone,
  ListFilter,
  Wallet,
  ImageIcon,
  UsersRound,
  Target,
  MessageCircle,
  Eye,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { usePages } from "@/components/agent/pages";
import type {
  Campaign,
  MarketingLead,
  MarketingReport,
  Ad,
} from "@/lib/marketing";
import {
  Brand,
  Head,
  Kpis,
  Bar,
  Ring,
  currency,
  roas,
  num,
  pct,
  green,
  blue,
  teal,
  purple,
  orange,
} from "./charts";
import s from "./marketing.module.css";
export function Agent({
  who = "arthur",
  title,
  text,
  action,
  onClick,
}: {
  who?: string;
  title: string;
  text: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className={s.callout}>
      <Image
        className={s.avatar}
        src={"/agent-portraits/" + who + ".webp"}
        width={44}
        height={44}
        alt=""
      />
      <div>
        <h3 className={s.row}>
          <Sparkles size={16} />
          {title}
        </h3>
        <p>{text}</p>
      </div>
      <Button variant="outline" onClick={onClick}>
        {action}
        <ArrowRight size={15} />
      </Button>
    </div>
  );
}
function Table({
  headers,
  rows,
  label,
}: {
  headers: string[];
  rows: ReactNode[][];
  label: string;
}) {
  const pages = usePages(rows, label);
  return rows.length ? (
    <>
      <table className={s.table} aria-label={label}>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pages.items.map((r, i) => (
            <tr key={i}>
              {r.map((value, j) => (
                <td key={j} data-label={headers[j]}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pages.nav}
    </>
  ) : (
    <p className={s.empty}>
      Nenhum registro neste período para os filtros selecionados.
    </p>
  );
}
export function Campaigns({
  data,
  open,
  all,
}: {
  data: MarketingReport;
  open: (c: Campaign) => void;
  all?: () => void;
}) {
  const [query, search] = useState("");
  const rows = data.campaigns
    .filter((r) => r.name.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => b.spend - a.spend);
  const money = currency(data.currency);
  return (
    <section className={s.card}>
      <Head
        icon={Megaphone}
        title={all ? "Desempenho das campanhas" : "Campanhas · " + rows.length}
      >
        {all ? (
          <Button size="sm" variant="ghost" onClick={all}>
            Ver campanhas <ArrowRight size={15} />
          </Button>
        ) : (
          <div className={s.row}>
            <input
              aria-label="Buscar campanha"
              className="rounded-lg border bg-card px-3 py-2 min-w-0 max-w-full"
              placeholder="Buscar campanha"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
        )}
      </Head>
      <Table
        key={query}
        label="Campanhas"
        headers={[
          "Campanha",
          "Investimento",
          "Leads",
          "CPL",
          "Qualificados",
          "Vendas",
          "Receita",
          "ROAS",
        ]}
        rows={(all ? rows.slice(0, 5) : rows).map((c) => [
          <div key="name">
            <Button variant="ghost" onClick={() => open(c)}>
              {c.name}
              <ChevronRight size={15} />
            </Button>
            <Brand provider={c.provider} />
            {!all && <small>Conta {c.accountId}</small>}
          </div>,
          money(c.spend),
          c.leads,
          c.leads ? money(c.spend / c.leads, true) : "—",
          c.qualified,
          c.sales,
          money(c.revenue),
          <span key="roas" className={s.badge}>
            {roas(c)}
          </span>,
        ])}
      />
    </section>
  );
}
export function Preview({ ad }: { ad: Ad }) {
  const [failed, set] = useState(false);
  return (
    <div className={s.person}>
      {ad.previewUrl && !failed ? (
        <Image
          unoptimized
          referrerPolicy="no-referrer"
          width={70}
          height={70}
          src={ad.previewUrl}
          alt=""
          className={s.creative}
          onError={() => set(true)}
        />
      ) : (
        <ImageIcon size={19} />
      )}
      <div>
        {ad.creativeUrl ? (
          <a
            className="text-brand-text font-semibold hover:underline"
            href={ad.creativeUrl}
            target="_blank"
            rel="noreferrer"
          >
            {ad.name} <ExternalLink className="inline" size={13} />
          </a>
        ) : (
          ad.name
        )}
        <small className="block">
          {ad.status === "ACTIVE" || ad.status === "ENABLED"
            ? "Ativo"
            : ad.status === "PAUSED"
              ? "Pausado"
              : ad.status === "UNKNOWN"
                ? "Estado indisponível"
                : ad.status}
        </small>
      </div>
    </div>
  );
}

export function Detail({
  zernio,
  data,
  c,
  back,
  ask,
  quality,
}: {
  data: MarketingReport;
  c: Campaign;
  zernio?: boolean;
  back: () => void;
  ask: () => void;
  quality: () => void;
}) {
  const money = currency(data.currency);
  return (
    <>
      <div className={s.card}>
        <div className={s.between}>
          <div>
            <Button
              variant="ghost"
              size="sm"
              className="pl-0 text-brand-text"
              onClick={back}
            >
              <ArrowLeft size={15} /> Todas as campanhas
            </Button>
            <h2>{c.name}</h2>
            <div className={s.row}>
              <Brand provider={c.provider} />
              <small>
                Conta {c.accountId} · ID {c.id}
              </small>
            </div>
          </div>
          <Button onClick={ask}>
            <Sparkles size={16} />
            Analisar campanha
          </Button>
        </div>
      </div>
      {zernio && (
        <CampaignControl
          key={JSON.stringify([c.provider, c.accountId, c.id])}
          campaign={c}
        />
      )}
      <Kpis data={data} campaign={c} />
      <div className={s.two}>
        <section className={s.card}>
          <Head icon={ListFilter} title="Funil da campanha">
            {c.leads > 0 && (
              <span className={s.badge}>
                {pct(c.sales, c.leads)} de conversão
              </span>
            )}
          </Head>
          {(
            [
              ["Leads recebidos", c.leads, green],
              ["Qualificados", c.qualified, teal],
              ["Propostas", c.proposals, blue],
              ["Vendas ganhas", c.sales, purple],
            ] as const
          ).map(([name, n, color]) => (
            <Bar
              key={name}
              name={name}
              right={num(n)}
              value={n / Math.max(1, c.leads)}
              color={color}
            />
          ))}
          <div className={s.line + " " + s.between}>
            {[
              ["Impressões", num(c.impressions)],
              ["Cliques", num(c.clicks)],
              ["CTR", pct(c.clicks, c.impressions)],
              ["CPC", c.clicks ? money(c.spend / c.clicks, true) : "—"],
              [
                "CPM",
                c.impressions
                  ? money((c.spend * 1000) / c.impressions, true)
                  : "—",
              ],
              [
                "Custo por lead",
                c.leads ? money(c.spend / c.leads, true) : "—",
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <h3>{value}</h3>
              </div>
            ))}
          </div>
        </section>
        <section className={s.card}>
          <Head icon={Wallet} title="Do funil ao caixa" />
          <div>
            <p>Vendas atribuídas</p>
            <strong className={s.value}>{money(c.revenue)}</strong>
          </div>
          {c.paid > 0 ? (
            <Bar
              name="Recebimentos vinculados"
              right={money(c.paid)}
              value={c.paid / Math.max(c.revenue, 1)}
            />
          ) : (
            <p>
              Sem recebimentos vinculados. A confirmação depende da conciliação
              no Asaas em reais.
            </p>
          )}
          <div className={s.between + " " + s.line}>
            Custo de mídia por venda{" "}
            <b>{c.sales ? money(c.spend / c.sales, true) : "—"}</b>
          </div>
          <div className={s.between + " " + s.line}>
            Retorno sobre o recebido{" "}
            <span className={s.badge}>
              {c.spend && c.paid ? num(c.paid / c.spend, 2) + "x" : "—"}
            </span>
          </div>
          <Button variant="outline" onClick={quality}>
            Qualidade dos leads <ArrowRight size={14} />
          </Button>
        </section>
      </div>
      <section className={s.card}>
        <Head icon={ImageIcon} title="Anúncios e criativos" />
        <Table
          key={c.id}
          label="Anúncios"
          headers={[
            "Criativo",
            "Investimento",
            "Cliques",
            "CTR",
            "Leads",
            "Vendas",
            "ROAS",
          ]}
          rows={c.ads.map((a) => [
            <Preview key={a.id} ad={a} />,
            money(a.spend),
            num(a.clicks),
            pct(a.clicks, a.impressions),
            a.leads,
            a.sales,
            roas(a),
          ])}
        />
        <small>
          Imagens e links aparecem quando fornecidos pela plataforma.
          Investimentos sem identificação individual podem aparecer agrupados.
        </small>
      </section>
    </>
  );
}
export function Quality({
  data,
  ask,
  leads,
}: {
  data: MarketingReport;
  ask: () => void;
  leads: MarketingLead[];
}) {
  const [selected, select] = useState<MarketingLead | null>(null);
  const { totals: m } = data;
  const colors = [green, teal, blue, orange, purple, "#86978f"];
  function count(k: "quality" | "objection") {
    const map = new Map<string, number>();
    for (const l of leads) {
      const v = l[k];
      if (v) map.set(v, (map.get(v) || 0) + 1);
    }
    return [...map].sort((a, b) => b[1] - a[1]);
  }
  const objections = count("objection");
  const bars = usePages(
    data.campaigns
      .filter((c) => c.leads > 0)
      .sort((a, b) => b.qualified / b.leads - a.qualified / a.leads),
    "Taxas de qualificação",
  );
  return (
    <>
      <div className={s.half}>
        <section className={s.card}>
          <Head icon={UsersRound} title="Qualidade dos leads">
            <span className={s.badge}>
              {m.leads} {m.leads === 1 ? "lead" : "leads"}
            </span>
          </Head>
          <div className={s.row}>
            <Ring
              value={pct(m.qualified, m.leads)}
              label="Qualificação"
              fraction={m.qualified / Math.max(1, m.leads)}
            />
            <div>
              <h2>
                {num(m.qualified)}{" "}
                {m.qualified === 1 ? "qualificado" : "qualificados"}
              </h2>
              <p>
                {m.qualified
                  ? currency(data.currency)(m.spend / m.qualified, true)
                  : "—"}{" "}
                por lead qualificado
              </p>
            </div>
          </div>
          <p>Qualificação registrada no funil ou venda ganha.</p>
          <h3 className={s.line}>
            Amostra de {leads.length} {leads.length === 1 ? "lead" : "leads"}
          </h3>
          {count("quality").map(([name, n], i) => (
            <div key={name} className={s.between}>
              <span>
                <i
                  className={s.dot}
                  style={{ background: colors[i % colors.length] }}
                />
                {name}
              </span>
              <b>
                {n} <small>· {pct(n, leads.length)}</small>
              </b>
            </div>
          ))}
          <small>
            As classificações da IA são sugestões para revisão e não alteram as
            negociações.
          </small>
        </section>
        <section className={s.card}>
          <Head icon={Target} title="Qualificação por campanha" />
          {!bars.items.length && <p>Nenhum lead atribuído neste período.</p>}
          {bars.items.map((c, i) => (
            <Bar
              key={i}
              name={c.name}
              value={c.qualified / c.leads}
              right={pct(c.qualified, c.leads)}
              color={c.provider === "google" ? green : blue}
            />
          ))}
          {bars.nav}
          <h3 className={s.line}>Objeções nas conversas</h3>
          <div className={s.row}>
            {objections.length ? (
              objections.slice(0, 6).map(([name, n]) => (
                <span key={name} className={s.badge}>
                  {name} · {n}
                </span>
              ))
            ) : (
              <p>Sem objeções identificadas nesta amostra.</p>
            )}
          </div>
        </section>
      </div>
      <Agent
        title="Sofia · Análise de conversas"
        who="sofia"
        text="Compare as dúvidas dos contatos com a oferta dos anúncios e identifique oportunidades de melhoria."
        action="Analisar com IA"
        onClick={ask}
      />
      <section className={s.card}>
        <Head title="Amostra de conversas" icon={MessageCircle} />
        <Table
          label="Amostra de conversas"
          headers={["Contato", "Campanha", "Classificação", "Ação"]}
          rows={leads.map((l) => [
            l.name,
            l.campaign,
            <span key="q" className={s.badge}>
              {l.quality}
            </span>,
            <Button key="open" onClick={() => select(l)} variant="ghost">
              <Eye size={14} /> Ver análise
            </Button>,
          ])}
        />
      </section>
      {selected && (
        <CrmDialog
          compact
          icon={MessageCircle}
          title={selected.name}
          description={selected.campaign}
          onClose={() => select(null)}
        >
          <div className={s.form}>
            <h3>{selected.quality}</h3>
            <p>{selected.reason || "Nenhuma justificativa registrada."}</p>
            {selected.objection && <p>Objeção · {selected.objection}</p>}
            {selected.nextAction && (
              <div className={s.note}>{selected.nextAction}</div>
            )}
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={
                selected.conversationId
                  ? "/inbox?conversation=" +
                    encodeURIComponent(selected.conversationId)
                  : "/inbox?contact=" + encodeURIComponent(selected.contactId)
              }
            >
              Abrir conversa <ExternalLink size={15} />
            </Link>
          </div>
        </CrmDialog>
      )}
    </>
  );
}

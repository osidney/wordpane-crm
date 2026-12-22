"use client";
import { useState } from "react";
import { Images, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  providerNames,
  type MarketingReport,
  type Campaign,
} from "@/lib/marketing";
import { Preview } from "./reports";
import { Head, currency, pct, roas, num } from "./charts";
import s from "./marketing.module.css";
type Props = { data: MarketingReport; open: (c: Campaign) => void };
export function MediaLibrary({ data, open }: Props) {
  const [search, set] = useState("");
  const [limit, more] = useState(12);
  const [order, sort] = useState<"spend" | "clicks" | "leads" | "sales">(
    "spend",
  );
  const ads = data.campaigns
    .flatMap((c) => c.ads.map((ad) => ({ c, ad })))
    .filter(({ ad, c }) =>
      [c.name, ad.name, ad.id]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => b.ad[order] - a.ad[order]);
  const money = currency(data.currency);
  return (
    <section className={s.card}>
      <Head title="Biblioteca de criativos" icon={Images} />
      <div className={s.between}>
        <input
          aria-label="Pesquisar criativos"
          type="search"
          placeholder="Anúncio, campanha ou ID"
          value={search}
          onChange={(e) => {
            set(e.target.value);
            more(12);
          }}
        />
        <select
          aria-label="Ordenar criativos"
          value={order}
          onChange={(e) => sort(e.target.value as typeof order)}
        >
          <option value="spend">Maior investimento</option>
          <option value="clicks">Mais cliques</option>
          <option value="leads">Mais leads</option>
          <option value="sales">Mais vendas</option>
        </select>
      </div>
      {!ads.length ? (
        <p>
          {search
            ? "Nenhum resultado para a busca."
            : "Nenhum anúncio individual disponível. Algumas contas fornecem dados apenas por campanha."}
        </p>
      ) : (
        <div className={s.two}>
          {ads.slice(0, limit).map(({ ad, c }) => (
            <article
              key={JSON.stringify([c.provider, c.accountId, c.id, ad.id])}
              className={s.card}
            >
              <small>
                {providerNames[c.provider]} · {c.name}
              </small>
              <Preview ad={ad} />
              <div className={s.between}>
                <strong>{money(ad.spend, true)}</strong>
                <span>
                  {num(ad.clicks)} cliques · CTR{" "}
                  {pct(ad.clicks, ad.impressions)}
                </span>
              </div>
              <div className={s.between}>
                <span>
                  Leads · {ad.leads}　Vendas · {ad.sales}
                </span>
                <Button size="sm" variant="outline" onClick={() => open(c)}>
                  Ver campanha
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      {limit < ads.length && (
        <Button variant="outline" onClick={() => more(limit + 12)}>
          Mostrar mais
        </Button>
      )}
    </section>
  );
}
export function Attribution({ data, open }: Props) {
  const t = data.totals,
    money = currency(data.currency);
  return (
    <section className={s.card}>
      <Head icon={HandCoins} title="Retorno financeiro" />
      <p>
        Vendas dos leads captados no período. O retorno sobre anúncios (ROAS)
        usa o valor das vendas, mesmo que o pagamento ainda não tenha sido
        recebido.
      </p>
      <div className={s.two}>
        {[
          ["Investimento", money(t.spend, true)],
          ["Vendas atribuídas", money(t.revenue, true)],
          ["ROAS", roas(t)],
          ["Custo por venda", t.sales ? money(t.spend / t.sales, true) : "—"],
        ].map(([k, v]) => (
          <div key={k} className={s.card}>
            <small>{k}</small>
            <b className={s.value}>{v}</b>
          </div>
        ))}
      </div>
      <p>
        {data.currency === "BRL"
          ? "Recebimentos vinculados no Asaas · " + money(t.paid, true)
          : "Recebimentos do Asaas disponíveis apenas em BRL."}
      </p>
      <p>
        Sem vínculo comprovado na empresa · Leads {data.unattributed} · Vendas{" "}
        {data.unattributedSales}
      </p>
      {data.alerts.map((a) => (
        <small key={a}>{a}</small>
      ))}
      {data.campaigns.map((c) => (
        <div
          className={s.between + " " + s.line}
          key={JSON.stringify([c.provider, c.accountId, c.id])}
        >
          <div>
            <h3>{c.name}</h3>
            <small>
              {providerNames[c.provider]} · {c.accountId}
            </small>
          </div>
          <div>
            Investido · {money(c.spend, true)}
            <br />
            Vendido · {money(c.revenue, true)}
          </div>
          <span className={s.badge}>ROAS {roas(c)}</span>
          <Button size="sm" variant="outline" onClick={() => open(c)}>
            Ver campanha
          </Button>
        </div>
      ))}
    </section>
  );
}

import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { getBranding } from "@/server/branding";
import { getMarketingReport } from "@/server/marketing/analytics";
import { accountList, marketingEnabled } from "@/server/marketing/access";
export async function MarketingDay({ org }: { org: string }) {
  try {
    if (!(await marketingEnabled(org))) return null;
    const accounts = await accountList(org);
    if (!accounts.length) return null;
    const { currency } = await getBranding(org);
    const selected = accounts.some((x) => x.currency === currency)
      ? currency
      : accounts[0]!.currency;
    const {
      totals: t,
      alerts,
      recommendations,
    } = await getMarketingReport(org, 1, selected, true);
    const cost = new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: selected,
    });
    return (
      <details className="my-[1.125rem] rounded-2xl border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-semibold">
          <TrendingUp size={17} className="mx-1 inline text-accent" /> Marketing
          de ontem · {cost.format(t.spend)} · {t.leads}{" "}
          {t.leads === 1 ? "lead" : "leads"} · {t.sales}{" "}
          {t.sales === 1 ? "venda" : "vendas"}{" "}
          {alerts.length > 0 && (
            <span className="ml-2 text-text-2">
              ({alerts.length} {alerts.length === 1 ? "alerta" : "alertas"})
            </span>
          )}
        </summary>
        <p className="mt-3">
          Receita atribuída aos leads de ontem · {cost.format(t.revenue)} · ROAS{" "}
          {t.spend
            ? (t.revenue / t.spend).toFixed(2).replace(".", ",") + "x"
            : "indisponível"}
        </p>
        {alerts.slice(0, 2).map((a, i) => (
          <p key={i} className="my-2 text-text-2">
            {a}
          </p>
        ))}
        <p className="my-2">{recommendations[0]}</p>
        <Link
          className="font-semibold text-accent"
          href={"/marketing?currency=" + selected}
        >
          Ver desempenho das campanhas →
        </Link>
      </details>
    );
  } catch {
    return (
      <Link href="/marketing" className="my-[1.125rem] block text-sm">
        Resumo indisponível · Verificar Marketing →
      </Link>
    );
  }
}

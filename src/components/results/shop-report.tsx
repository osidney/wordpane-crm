import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Link2,
  MousePointerClick,
  PackageCheck,
  ShoppingBag,
  Store,
  Wallet,
} from "lucide-react";
import {
  BusinessSection,
  BusinessWorkspace,
} from "@/components/ui/business-workspace";
import { PageHeader } from "@/components/ui/page-header";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { buttonVariants } from "@/components/ui/button";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getBranding } from "@/server/branding";
import { businessTimezone } from "@/server/analytics/period";
import { canManageCatalog } from "@/server/shop-orders/catalog-settings";
import { shopResults } from "@/server/shop-orders/results";

export async function StoreReport({
  viewer,
  days,
}: {
  viewer: SessionContext;
  days: number;
}) {
  const [{ currency }, timeZone] = await Promise.all([
    getBranding(viewer.organizationId),
    businessTimezone(viewer.organizationId),
  ]);
  const {
    summary: s,
    products,
    recent,
  } = await shopResults(viewer, days, currency);
  const money = (v: string) =>
    Number(v).toLocaleString("pt-BR", { style: "currency", currency });
  const stamp = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <BusinessWorkspace>
      <Link
        className={buttonVariants({
          variant: "outline",
          size: "sm",
          className: "w-fit",
        })}
        href="/results"
      >
        <ArrowLeft size={16} />
        Resultados
      </Link>
      <PageHeader
        title="Lojas integradas"
        description="Vendas após o envio de links na Caixa de entrada"
        icon={Store}
        actions={
          <div className="flex flex-wrap gap-1" aria-label="Período">
            {[7, 30, 90].map((n) => (
              <Link
                key={n}
                href={"/results?tab=stores&days=" + n}
                aria-current={days === n ? "page" : undefined}
                className={buttonVariants({
                  variant: days === n ? "default" : "outline",
                  size: "sm",
                })}
              >
                {n} dias
              </Link>
            ))}
          </div>
        }
      />
      <MetricGrid>
        <Metric label="Links enviados" value={s.sends} icon={Link2} tone="blue">
          {s.ai} pela IA
        </Metric>
        <Metric
          label="Links com clique"
          value={s.clicked}
          icon={MousePointerClick}
          tone="violet"
        >
          Um registro por envio
        </Metric>
        <Metric
          label="Pedidos pagos"
          value={s.orders}
          icon={PackageCheck}
          tone="teal"
        >
          {canUseModule(viewer, "pipeline")
            ? s.linked + " envios vinculados ao funil"
            : "Pedidos identificados"}
        </Metric>
        <Metric
          label="Receita associada"
          value={money(s.revenue)}
          icon={Wallet}
          tone="brand"
        >
          {s.other
            ? s.other + " sem valor na moeda da empresa"
            : "Total dos pedidos"}
        </Metric>
      </MetricGrid>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1.2fr_1fr]">
        <BusinessSection
          title="Produtos em destaque"
          actions={
            canManageCatalog(viewer) ? (
              <Link
                className={buttonVariants({ variant: "outline", size: "sm" })}
                href="/settings/modules/shop_orders?guia=catalogo"
              >
                Gerenciar lojas
              </Link>
            ) : null
          }
        >
          {products.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-9 text-center">
              <span className="rounded-xl bg-brand/10 p-3 text-brand-text">
                <ShoppingBag size={22} />
              </span>
              <h3 className="font-semibold">
                Nenhum link enviado neste período
              </h3>
              <p className="max-w-sm text-sm text-muted-foreground">
                Na conversa, digite /produto para escolher um item do catálogo e
                compartilhar com o cliente.
              </p>
              <Link
                href="/inbox"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Abrir Caixa de entrada
                <ArrowUpRight size={15} />
              </Link>
            </div>
          ) : (
            <ol className="divide-y">
              {products.map((p, i) => (
                <li key={i} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="break-words text-sm font-semibold [overflow-wrap:anywhere]">
                      {p.title}
                    </h3>
                    <strong className="text-sm tabular-nums text-brand-text">
                      {money(p.revenue)}
                    </strong>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.store_name} · {p.sends} envios · {p.clicked} com clique ·{" "}
                    {p.orders} pedidos
                  </p>
                  <div className="h-1.5 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: (p.sends * 100) / s.sends + "%" }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </BusinessSection>
        <BusinessSection title="Envios recentes">
          {recent.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Os envios vão aparecer aqui com um atalho para a conversa de
              origem.
            </p>
          ) : (
            <div className="divide-y">
              {recent.map((r) => (
                <Link
                  key={r.id}
                  className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-muted"
                  href={
                    "/inbox?conversation=" +
                    encodeURIComponent(r.conversation_id)
                  }
                >
                  {r.ai ? <Bot size={16} /> : <Link2 size={16} />}
                  <div className="min-w-0 flex-1 text-sm">
                    <b className="block truncate">{r.customer}</b>
                    <span className="block truncate">{r.title}</span>
                    <small className="text-muted-foreground">
                      {stamp.format(new Date(r.sent_at))} ·{" "}
                      {r.first_click
                        ? "Com clique"
                        : r.provider === "mercadolivre"
                          ? "Anúncio direto"
                          : "Enviado"}
                    </small>
                  </div>
                  <ArrowUpRight size={16} />
                </Link>
              ))}
            </div>
          )}
        </BusinessSection>
      </div>
      <details className="rounded-2xl border bg-card p-4 text-sm">
        <summary className="font-semibold">
          Como os resultados são calculados
        </summary>
        <p className="mt-3 leading-relaxed text-muted-foreground">
          Cada pedido pago entra uma única vez, ligado ao último envio de um
          produto do pedido para o mesmo contato e a mesma loja nos sete dias
          anteriores à compra. A análise parte dos envios do período. O valor
          inclui o pedido inteiro na moeda da empresa. Pedidos sem identificação
          do produto, cancelados ou reembolsados ficam de fora.
        </p>
        <p className="mt-2 text-muted-foreground">
          O vínculo indica uma possível influência do atendimento. Um clique não
          é necessário para o vínculo. Prévias automáticas podem afetar os
          cliques. Links diretos do Mercado Livre não registram cliques.
        </p>
      </details>
    </BusinessWorkspace>
  );
}

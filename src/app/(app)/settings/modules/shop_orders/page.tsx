import { digitalShopProviders } from "@/lib/shop-orders";
import { listDigitalConnections } from "@/server/shop-orders/digital/service";
import { origenPublico } from "@/server/api-v1/docs";
import { DigitalShopConnectionForm, DigitalWebhookUrl, HotmartHistoryForm } from "./digital-forms";
import { ArrowLeft, ChartNoAxesCombined, ShoppingBag } from "lucide-react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { BusinessNavigation, BusinessSection, BusinessWorkspace } from "@/components/ui/business-workspace";
import { TechnicalHero } from "@/components/settings/technical-heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { shopProviders } from "@/lib/shop-orders";
import { listShopConnections, shopOrdersEnabled } from "@/server/shop-orders/service";
import { activateModule, deactivateModule } from "../actions";
import { ShopConnectionForm, ShopSyncForm } from "./forms";
import { z } from "zod";
import { canManageCatalog, listCatalogSettings } from "@/server/shop-orders/catalog-settings";
import { shopCatalogProviders } from "@/lib/shop-catalog";
import { CatalogSettings } from "./catalog";

const filters = z.object({
  guia: z.enum(["catalogo", "digital"]).optional().catch(undefined),
  connection: z.uuid().optional().catch(undefined),
  conversation: z.string().min(1).max(160).optional().catch(undefined),
});

function CatalogLink({id}: {id: string}) {
  return <Link href={"/settings/modules/shop_orders?guia=catalogo&connection=" + id}
    className={buttonVariants({variant:"outline", size:"sm", className:"w-fit"})}>Configurar catálogo</Link>;
}

export default async function ShopSettings({searchParams}:{searchParams:Promise<Record<string, string | string[] | undefined>>}) {
  const actor = await getSessionOrNull();
  if (!actor || !canConfigure(actor.role) || !canUseModule(actor,"settings",true) || needsConversationFilter(actor)) notFound();
  const active = await shopOrdersEnabled(actor.organizationId);
  const {guia, conversation, connection} = filters.parse(await searchParams);
  const digital = guia === "digital", catalog = guia === "catalogo";
  const manage = canManageCatalog(actor);
  if (active && catalog && !manage) notFound();
  const catalogs = active && catalog ? await listCatalogSettings(actor.organizationId) : [];
  const shops = active&&!digital&&!catalog ? await listShopConnections(actor.organizationId) : [];
  const digitalShops=active&&digital ? await listDigitalConnections(actor.organizationId) : [];
  const format = new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
  return <BusinessWorkspace>
    <TechnicalHero icon={ShoppingBag} title="Lojas integradas" description="Escolha o que sua equipe pode consultar nas conversas."
      actions={active && catalog && <>
        {canUseModule(actor,"results") && <Link href="/results?tab=stores" className={buttonVariants({variant:"outline",size:"sm"})}>
          <ChartNoAxesCombined size={15} aria-hidden/>Ver resultados
        </Link>}
        {conversation && <Link href={"/inbox?" + new URLSearchParams({conversation,loja:connection ?? "1"})} className={buttonVariants({variant:"outline",size:"sm"})}>
          <ArrowLeft size={15} aria-hidden/>Voltar à conversa
        </Link>}
      </>}/>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Link href="/settings/modules" className={buttonVariants({variant:"outline",size:"sm"})}>Voltar aos módulos</Link>
      {active&&<form action={deactivateModule.bind(null,"shop_orders")}><Button size="sm" variant="outline">Desativar módulo</Button></form>}
    </div>
    {active&&<BusinessNavigation label="Tipos de integração">
      <Link href="/settings/modules/shop_orders" aria-current={!digital&&!catalog?"page":undefined}>Lojas</Link>
      <Link href="/settings/modules/shop_orders?guia=digital" aria-current={digital?"page":undefined}>Produtos digitais</Link>
      {manage && <Link href="/settings/modules/shop_orders?guia=catalogo" aria-current={catalog?"page":undefined}>Catálogo</Link>}
    </BusinessNavigation>}
    {active && catalog ? <CatalogSettings initial={catalogs} connection={connection} conversation={conversation}
      agent={canUseModule(actor,"agent",true)}/> : active && digital ? <>
      <BusinessSection title="Plataformas conectadas">
        {digitalShops.length?<ul className="grid gap-3">{digitalShops.map(shop=><li key={shop.id} className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h3 className="font-semibold">{shop.name}</h3><p className="text-xs text-text-2">{digitalShopProviders[shop.provider].name} · {shop.account}</p></div>
            <span className="rounded-full bg-subtle px-2.5 py-1 text-xs">{shop.last_sync?"Recebendo eventos":"Aguardando primeiro evento"}</span>
          </div>
          <p className="text-sm text-text-2">{shop.orders} compras · {shop.unlinked} sem vínculo{shop.last_sync&&" · Último evento em "+format.format(new Date(shop.last_sync))}</p>
          {manage && shop.provider==="hotmart" && <CatalogLink id={shop.id}/>}
          <DigitalWebhookUrl url={origenPublico()+"/api/webhooks/shop-digital/"+shop.id}/>
          {shop.provider==="hotmart"&&<HotmartHistoryForm id={shop.id}/>}
        </li>)}</ul>:<p className="text-sm text-text-2">Nenhuma plataforma de produtos digitais conectada.</p>}
      </BusinessSection>
      <BusinessSection title="Conectar plataforma">
        <p className="text-sm text-text-2">As compras recebidas aparecem em Detalhes da conversa quando o comprador corresponde a um único contato. Use o mesmo identificador para atualizar a credencial de uma conta.</p>
        <DigitalShopConnectionForm/>
      </BusinessSection>
    </> : active ? <>
      <BusinessSection title="Lojas conectadas">
        <p className="text-sm text-text-2">A sincronização usa credenciais com acesso aos pedidos. A primeira consulta pega pedidos recentes. No atendimento, o vínculo automático usa o telefone quando a plataforma o informa e existe um único contato correspondente.</p>
        {shops.length ? <ul className="divide-y">{shops.map(shop=><li key={shop.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
          <div className="min-w-0 space-y-1">
            <h3 className="font-semibold">{shop.name}</h3>
            <p className="text-sm text-text-2">{shopProviders[shop.provider].name} · {shop.account}</p>
            <p className="text-xs text-text-2">{shop.last_sync?"Última sincronização · "+format.format(new Date(shop.last_sync)):"Aguardando primeira sincronização"}</p>
            {shop.sync_error&&<p className="text-sm text-danger-text">{shop.sync_error}</p>}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {manage && shopCatalogProviders.some(provider => provider===shop.provider) && <CatalogLink id={shop.id}/>}
            <ShopSyncForm id={shop.id}/>
          </div>
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma loja conectada.</p>}
      </BusinessSection>
      <BusinessSection title="Conectar loja">
        <p className="text-sm text-text-2">Use o mesmo identificador de loja para atualizar uma conexão existente.</p>
        <ShopConnectionForm/>
      </BusinessSection>
    </> : <BusinessSection title="Ative o módulo para configurar as lojas">
      <form action={activateModule.bind(null,"shop_orders")}><Button>Ativar módulo</Button></form>
    </BusinessSection>}
  </BusinessWorkspace>;
}

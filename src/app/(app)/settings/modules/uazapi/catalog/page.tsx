import Link from "next/link";
import { notFound } from "next/navigation";
import { Package } from "lucide-react";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { listUazAccounts,uazEnabled } from "@/server/uazapi/settings";
import { verticalActive } from "@/server/verticals/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { PageHeader } from "@/components/ui/page-header";
import { BusinessSection,BusinessWorkspace } from "@/components/ui/business-workspace";
import { buttonVariants } from "@/components/ui/button";
import { UazapiNativeCatalog } from "@/components/settings/uazapi-native-catalog";

export default async function CatalogPage({ searchParams }: {searchParams:Promise<{produto?:string}>}) {
  const actor = await getSessionOrNull();
  if (!actor || actor.role !== "owner" || !canUseModule(actor,"settings",true) || !uazEnabled()) notFound();
  const org = actor.organizationId;
  const [accounts, {produto}, proposals, foods] = await Promise.all([
    listUazAccounts(org), searchParams, proposalsEnabled(org), verticalActive(org,"food"),
  ]);
  const sql = getSql();
  type CatalogItem = {id:string;name:string;imageUrl:string;source:"proposals"|"food"};
  const [commercial,menu] = await Promise.all([
    proposals ? sql<CatalogItem[]>`
    select p.id,p.name,'proposals'::text as source,coalesce(a.image_url,'') as "imageUrl"
    from proposal_product p left join agro_catalog_item a on a.organization_id=p.organization_id and a.product_id=p.id
    where p.organization_id=${org} and p.archived_at is null order by p.name,p.id` : [],
    foods ? sql<CatalogItem[]>`select p.id,p.name||' · '||s.name as name,p.photo as "imageUrl",'food'::text as source
      from food_product p join food_shop s on s.organization_id=p.organization_id and s.id=p.shop_id
      where p.organization_id=${org} and p.available order by s.name,p.name,p.id` : [],
  ]);
  const products = [...commercial,...menu];
  return <BusinessWorkspace>
    <PageHeader icon={Package} title="Catálogo do WhatsApp" description="Consulte o catálogo da conexão Uazapi e publique os produtos do CRM."
      actions={<Link href="/settings/modules/uazapi" className={buttonVariants({variant:"outline"})}>Conexões Uazapi</Link>}/>
    <BusinessSection title="Catálogo da conexão">
      <UazapiNativeCatalog accounts={accounts} products={products} initial={produto}/>
    </BusinessSection>
  </BusinessWorkspace>;
}

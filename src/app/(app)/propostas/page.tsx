import { proposalTemplate } from "@/components/proposals/directory";
import { uazEnabled } from "@/server/uazapi/settings";
import { agroProductUnit, quoteProperty } from "@/server/agro/service";
import { canReadContact } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
import { verticalActive } from "@/server/verticals/access";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { proposalsEnabled } from "@/server/proposals/access";
import {
  listProposals,
  listProducts,
  proposalDetail,
  ProposalError,
} from "@/server/proposals/service";
import { ProposalWorkspace } from "@/components/proposals/workspace";
import { ProposalEditor } from "@/components/proposals/editor";
import { ProposalDetail } from "@/components/proposals/detail";
import { todayInBrazil } from "@/server/asaas/types";
import { z } from "zod";
export const dynamic = "force-dynamic";
type Query = {
  nova?: string;
  base?: string;
  contactId?: string;
  leadId?: string;
  ver?: string;
  id?: string;
  proposalId?: string;
  editar?: string;
  catalogo?: string;
  agro?: string;
  produto?: string;
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canUseModule(session, "proposals")) notFound();
  const showDeals = canUseModule(session, "pipeline") && canUseModule(session, "contacts");
  const canEdit = canUseModule(session,"proposals",true);
  const canCreateDeal = showDeals && canUseModule(session,"pipeline",true);
  const permissions = { canSelectDeal: showDeals, canCreateDeal };
  const org = session.organizationId;
  if (!(await proposalsEnabled(org))) {
    if (canConfigure(session.role)) redirect("/settings/modules/proposals");
    notFound();
  }
  const q = await searchParams,
    id = q.id || q.proposalId;
  if ((q.nova === "1" || q.editar === "1") && !canEdit) notFound();
  if (q.contactId && !await canReadContact(session,q.contactId)) notFound();
  if (q.leadId && (!q.contactId || !showDeals)) notFound();
  const copy = !id && q.nova === "1" && q.base;
  if (copy || id) {
    const source = copy || id;
    if (!source || !z.uuid().safeParse(source).success) notFound();
    const result = await proposalDetail(org, source, showDeals).catch((error) => {
      if (error instanceof ProposalError && error.status === 404) notFound();
      throw error;
    });
    if (!await canReadContact(session,result.proposal.contactId)) notFound();
    if (copy) return <ProposalEditor {...permissions} key={"copy-" + copy} template={proposalTemplate(result.proposal)}
      products={await listProducts(org)} today={todayInBrazil()} />;
    if (q.editar === "1" && result.proposal.status === "draft")
      return (
        <ProposalEditor
          key={id}
          initial={result.proposal}
          {...permissions}
          products={await listProducts(org)}
          today={todayInBrazil()}
        />
      );
    return (
      <ProposalDetail
        canEdit={canEdit}
        {...result}
        canManage={canConfigure(session.role)}
        canCreateProject={canUseModule(session,"projects",true) && await verticalActive(org,"projects")}
        today={todayInBrazil()}
      />
    );
  }
  if (q.nova === "1") {
    const products = await listProducts(org);
    const product = products.find(item => item.id === q.produto);
    const agro = canUseModule(session,"agro") && canUseModule(session,"contacts") &&
      (q.agro || q.produto) && await verticalActive(org,"agro");
    const property = agro && q.contactId && z.uuid().safeParse(q.agro).success
      ? await quoteProperty(org,q.agro!,q.contactId) : undefined;
    const unit = agro && product ? await agroProductUnit(org,product.id) : "";
    return <ProposalEditor key={JSON.stringify([q.contactId,q.leadId,q.produto,q.agro])} contactId={q.contactId}
      leadId={q.leadId} {...permissions}
      products={products} today={todayInBrazil()}
      starterItem={product ? { ...product, productId: product.id, quantity: 1,
        description: (unit ? [product.description,"Unidade de venda: "+unit].filter(Boolean).join("\n") : product.description).slice(0,1200) } : undefined}
      agroQuote={property ? { id:q.agro!, title:("Cotação · "+property.name).slice(0,180),
        description:[property.name,property.municipality,property.season && "Safra "+property.season].filter(Boolean).join(" · ") } : undefined}
    />;
  }
  const [list, products] = await Promise.all([
    listProposals(org, q.contactId || null, undefined, { showDeals, leadId: q.leadId, session }),
    listProducts(org),
  ]);
  return (
    <ProposalWorkspace
      list={list}
      products={products}
      contactId={q.contactId}
      leadId={q.leadId}
      selectedId={q.ver}
      canEdit={canEdit}
      catalog={q.catalogo === "1"}
      canPublishToWhatsApp={session.role === "owner" && uazEnabled()}
      today={todayInBrazil()}
    />
  );
}

import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { verticalActive } from "@/server/verticals/access";
import { requireCrmPage } from "@/server/access/page";
import { followupEnabled } from "@/server/followup/access";
import { mayManageRules } from "@/server/followup/service";
import { PipelineClient } from "@/components/pipeline/pipeline-client";

export const dynamic = "force-dynamic";

export default async function PipelinePage({searchParams}:{searchParams:Promise<{oferta?:string;contato?:string;nota?:string;entrada?:string}>}) {
  const actor=await requireCrmPage("pipeline");
  const legal=canUseModule(actor,"legal",true)&&canUseModule(actor,"contacts")&&await verticalActive(actor.organizationId,"legal");
  const followupRules=mayManageRules(actor)&&await followupEnabled(actor.organizationId);
  const {oferta,contato,nota,entrada} = await searchParams;
  const canRename = canConfigure(actor.role) && canUseModule(actor,"settings",true) && !needsConversationFilter(actor);
  return <PipelineClient canDeal={canUseModule(actor, "pipeline", true)} canCreate={canUseModule(actor,"pipeline",true) && canUseModule(actor,"contacts",true) && !needsConversationFilter(actor)} canRename={canRename} legal={legal} followupRules={followupRules} key={entrada ?? nota ?? oferta ?? contato} initialContact={contato} initialLead={oferta ?? null}/>;
}

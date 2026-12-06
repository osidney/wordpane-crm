import { canUseModule } from "@/lib/auth/crm-access";
import { verticalActive } from "@/server/verticals/access";
import { requireCrmPage } from "@/server/access/page";
import { PipelineClient } from "@/components/pipeline/pipeline-client";

export const dynamic = "force-dynamic";

export default async function PipelinePage({searchParams}:{searchParams:Promise<{oferta?:string;nota?:string}>}) {
  const actor=await requireCrmPage("pipeline");
  const legal=canUseModule(actor,"legal",true)&&canUseModule(actor,"contacts")&&await verticalActive(actor.organizationId,"legal");
  const {oferta,nota} = await searchParams;
  return <PipelineClient legal={legal} key={nota} initialLead={oferta ?? null}/>;
}

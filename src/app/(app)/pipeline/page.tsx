import { requireCrmPage } from "@/server/access/page";
import { PipelineClient } from "@/components/pipeline/pipeline-client";

export const dynamic = "force-dynamic";

export default async function PipelinePage({searchParams}:{searchParams:Promise<{oferta?:string;nota?:string}>}) {
  await requireCrmPage("pipeline");
  const {oferta,nota} = await searchParams;
  return <PipelineClient key={nota} initialLead={oferta ?? null}/>;
}

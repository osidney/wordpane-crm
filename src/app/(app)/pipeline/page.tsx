import { requireCrmPage } from "@/server/access/page";
import { PipelineClient } from "@/components/pipeline/pipeline-client";

export const dynamic = "force-dynamic";

export default async function PipelinePage({searchParams}:{searchParams:Promise<{oferta?:string}>}) {
  await requireCrmPage("pipeline");
  return <PipelineClient initialLead={(await searchParams).oferta??null}/>;
}

import { PipelineClient } from "@/components/pipeline/pipeline-client";

export const dynamic = "force-dynamic";

export default async function PipelinePage({searchParams}:{searchParams:Promise<{oferta?:string}>}) {
  return <PipelineClient initialLead={(await searchParams).oferta??null}/>;
}

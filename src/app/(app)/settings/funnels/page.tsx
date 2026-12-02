import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { funnelSettings } from "@/server/funnels/settings";
import { FunnelSettings } from "@/components/settings/funnel-settings";
export const dynamic="force-dynamic";
export default async function Page(){
  const s=await requireSession();if(!canConfigure(s.role))notFound();
  const [funnels,stages]=await Promise.all([funnelSettings(s.organizationId),getSql()<{id:string;name:string;funnel_id:string}[]>`SELECT id,name,funnel_id FROM pipeline_stage WHERE organization_id=${s.organizationId} AND kind='open' ORDER BY position`]);
  return <FunnelSettings funnels={funnels} stages={stages}/>;
}

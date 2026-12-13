import { desc,isNull } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getDb,getSql,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { teamDirectory } from "@/server/team/directory";
import { FormsClient } from "@/components/settings/forms-client";

export const dynamic="force-dynamic";
export default async function FormsSettings() {
  const session=await getSessionOrNull();
  if(!session)redirect("/login");
  if(!canConfigure(session.role))notFound();
  const h=schema.formHook;
  const [team,hooks]=await Promise.all([teamDirectory(session.organizationId,session.userId),
    getDb().select({id:h.id,name:h.name,owner:h.ownerId,entryStage:h.entryStage,minutes:h.minutes,mapping:h.mapping}).from(h)
      .where(scoped(h.organizationId,session.organizationId,isNull(h.draft))).orderBy(desc(h.createdAt))]);
  const stages=await getSql()<{id:string;name:string;funnel:string}[]>`SELECT s.id,s.name,f.name AS funnel FROM pipeline_stage s JOIN sales_funnel f ON f.id=s.funnel_id AND f.organization_id=s.organization_id WHERE s.organization_id=${session.organizationId} AND s.kind='open' ORDER BY f.name,s.position`;
  return <FormsClient stages={stages} team={team} hooks={hooks}/>;
}

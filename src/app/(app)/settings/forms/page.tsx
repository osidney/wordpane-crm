import { desc } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getDb,schema } from "@/lib/db";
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
    getDb().select({id:h.id,name:h.name,owner:h.ownerId,minutes:h.minutes}).from(h)
      .where(scoped(h.organizationId,session.organizationId)).orderBy(desc(h.createdAt))]);
  return <FormsClient team={team} hooks={hooks}/>;
}

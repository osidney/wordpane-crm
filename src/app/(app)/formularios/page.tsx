import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { formsActive } from "@/server/forms/studio";
import { teamDirectory } from "@/server/team/directory";
import type { RecordForm } from "@/lib/form-studio";
import { Studio } from "@/components/forms/studio";
import FormsSettings from "../settings/modules/forms-settings";
export default async function Page() {
  const u = await getSessionOrNull();
  if (!u || !canConfigure(u.role)) notFound();
  const org = u.organizationId;
  if (!(await formsActive(org))) redirect("/settings/modules/forms");
  const sql = getSql();
  const [team, items, stages] = await Promise.all([
    teamDirectory(org, u.userId),
    sql<
      RecordForm[]
    >`select h.id,h.draft,h.published is not null as live,h.views,h.revision,(select count(*)::int from form_answer a where a.organization_id=h.organization_id and a.hook_id=h.id) as total from form_hook h where h.organization_id=${org} and h.draft is not null order by h.created_at desc`,
    sql<
      { id: string; name: string; funnel: string; fid: string }[]
    >`select s.id,s.name,f.id fid,f.name funnel from pipeline_stage s join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id where s.organization_id=${org} and s.kind='open' order by f.name,s.position`,
  ]);
  return (
    <Studio initial={items} stages={stages} team={team}>
      <FormsSettings />
    </Studio>
  );
}

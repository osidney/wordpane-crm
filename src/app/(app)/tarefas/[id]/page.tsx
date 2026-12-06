import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { asaasEnabled } from "@/server/asaas/access";
import { agendaEnabled } from "@/server/agenda/flag";
import { tasksEnabled } from "@/server/tasks/access";
import { getSettings } from "@/server/agenda/settings";
import { teamDirectory } from "@/server/team/directory";
import { TaskPage } from "@/components/tasks/task-dialog";

export default async function Page({params}: {params: Promise<{id:string}>}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!await tasksEnabled(session.organizationId)) notFound();
  const [{id},settings,team] = await Promise.all([params,getSettings(session.organizationId),teamDirectory(session.organizationId,session.userId)]);
  return <TaskPage id={id} team={team} timezone={settings.timezone} canDelete={canUseModule(session,"tasks",true)} canBook={agendaEnabled()} canCharge={asaasEnabled() && canConfigure(session.role)} />;
}

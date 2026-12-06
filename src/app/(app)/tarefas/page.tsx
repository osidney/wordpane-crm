import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { asaasEnabled } from "@/server/asaas/access";
import { agendaEnabled } from "@/server/agenda/flag";
import { tasksEnabled } from "@/server/tasks/access";
import { getSettings } from "@/server/agenda/settings";
import { teamDirectory } from "@/server/team/directory";
import { TaskWorkspace } from "@/components/tasks/workspace";
import { linkKinds, type LinkKind } from "@/components/tasks/model";

export const dynamic = "force-dynamic";
type Query = {
  nova?: string;
  tipo?: string;
  origem?: string;
  titulo?: string;
  tarefa?: string;
};
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!(await tasksEnabled(session.organizationId))) {
    if (canConfigure(session.role)) redirect("/settings/modules/tasks");
    notFound();
  }
  const [params, settings, team] = await Promise.all([
    searchParams,
    getSettings(session.organizationId),
    teamDirectory(session.organizationId, session.userId),
  ]);
  const { tipo, origem, nova, tarefa, titulo } = params;
  if (typeof tarefa === "string" && tarefa) redirect("/tarefas/" + encodeURIComponent(tarefa));
  const origin =
    typeof tipo === "string" &&
    Object.hasOwn(linkKinds, tipo) &&
    typeof origem === "string" &&
    origem.length > 0 &&
    origem.length <= 6000
      ? {
          link: { kind: tipo as LinkKind, id: origem },
          title: typeof titulo === "string" ? titulo.slice(0, 250) : "",
        }
      : null;
  return (
    <TaskWorkspace
      key={JSON.stringify([tarefa, nova, origin])}
      team={team}
      canDelete={canUseModule(session, "tasks", true)}
      canBook={agendaEnabled()}
      canCharge={asaasEnabled() && canConfigure(session.role)}
      timezone={settings.timezone}
      initialNew={nova === "1"}
      origin={origin}
    />
  );
}

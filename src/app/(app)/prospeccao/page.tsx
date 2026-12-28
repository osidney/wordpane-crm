import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import { mailboxEnabled } from "@/server/mailbox/access";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";

import { canConfigure } from "@/lib/auth/roles";
import { prospectingEnabled } from "@/server/prospecting/access";
import { enabled as campaignsEnabled } from "@/server/campaigns/service";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { teamDirectory } from "@/server/team/directory";
import { ProspectingWorkspace } from "@/components/prospecting/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ empresa?: string; aba?: string }>;
}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const manage = canConfigure(session.role);
  if (!(await prospectingEnabled(session.organizationId))) {
    if (manage) redirect("/settings/modules/prospecting");
    notFound();
  }
  const { empresa, aba } = await searchParams;
  const company =
    typeof empresa === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(empresa)
      ? empresa
      : "";
  const write = canUseModule(session, "prospecting", true);
  return (
    <ProspectingWorkspace
      key={company || aba || "search"}
      initialCompany={company}
      initialArea={aba}
      write={write}
      commercial={write && canUseModule(session, "contacts", true)}
      canExport={
        write &&
        canUseModule(session, "contacts") &&
        hasPermission(session, "exportContacts")
      }
      initialReports={aba === "resultados"}
      manage={manage}
      mailbox={
        canUseModule(session, "mailbox", true) &&
        (await mailboxEnabled(session.organizationId))
      }
      campaigns={manage && (await campaignsEnabled(session.organizationId))}
      billing={manage && asaasEnabled()}
      agenda={agendaEnabled()}
      team={await teamDirectory(session.organizationId, session.userId)}
    />
  );
}

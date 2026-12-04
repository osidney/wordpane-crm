import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { prospectingEnabled } from "@/server/prospecting/access";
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
  return (
    <ProspectingWorkspace
      key={company || aba || "search"}
      initialCompany={company}
      initialReports={aba === "resultados"}
      manage={manage}
      team={await teamDirectory(session.organizationId, session.userId)}
    />
  );
}

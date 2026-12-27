import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { enabled } from "@/server/campaigns/service";
import { CampaignWorkspace } from "@/components/campaigns/workspace";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ rascunho?: string; campanha?: string }>;
}) {
  const s = await getSessionOrNull();
  if (!s || !canUseModule(s, "campaigns")) notFound();
  if (!(await enabled(s.organizationId)))
    redirect("/settings/modules/campaigns");
  const params = await searchParams;
  const target = params.rascunho || params.campanha;
  return (
    <CampaignWorkspace
      key={target}
      canEdit={canUseModule(s, "campaigns", true)}
      canSuggest={canUseModule(s, "campaigns", true) && canUseModule(s, "agent")}
      canCompareSales={canUseModule(s, "pipeline") && canUseModule(s, "results")}
      initialId={typeof target === "string" ? target : undefined}
    />
  );
}

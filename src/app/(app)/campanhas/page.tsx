import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { enabled } from "@/server/campaigns/service";
import { CampaignWorkspace } from "@/components/campaigns/workspace";
export default async function Page() {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  if (!(await enabled(s.organizationId)))
    redirect("/settings/modules/campaigns");
  return <CampaignWorkspace />;
}

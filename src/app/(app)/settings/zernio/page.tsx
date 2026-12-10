import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { ZernioSettings } from "@/components/settings/zernio-settings";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";
export default async function ZernioPage() {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !await extraInboxEnabled(session.organizationId))
    notFound();
  const enabled = await enabledChannelsForOrg(session.organizationId);
  const native = (["instagram", "messenger", "tiktok"] as const).filter(
    (channel) => enabled.has(channel),
  );
  return (
    <ZernioSettings
      accounts={await listedAccounts(session.organizationId)}
      native={native}
    />
  );
}

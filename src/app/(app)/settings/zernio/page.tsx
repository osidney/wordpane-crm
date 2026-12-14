import { savedKeys } from "@/server/zernio/saved-keys";
import { zernioConnectionsOfOrg } from "@/server/zernio/conexiones";
import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { ZernioSettings } from "@/components/settings/zernio-settings";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";
export default async function ZernioPage() {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !(await extraInboxEnabled(session.organizationId)))
    notFound();
  const enabled = await enabledChannelsForOrg(session.organizationId);
  const native = (["instagram", "messenger", "tiktok"] as const).filter((channel) => enabled.has(channel));
  const owner = session.role === "owner";
  const [keys, connected] = await Promise.all([
    owner ? savedKeys(session.organizationId) : [],
    zernioConnectionsOfOrg(session.organizationId),
  ]);
  return (
    <ZernioSettings
      accounts={await listedAccounts(session.organizationId)}
      native={native}
      owner={owner}
      keys={keys.map(({ id, label }) => ({ id, label }))}
      connected={connected.map((c) => ({
        accountId: c.accountRef,
        platform: c.channel,
        name: c.name || c.channel,
      }))}
    />
  );
}

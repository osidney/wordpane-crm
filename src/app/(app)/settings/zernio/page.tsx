import { canUseModule } from "@/lib/auth/crm-access";
import { accountList, marketingEnabled } from "@/server/marketing/access";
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
  const adsEnabled = owner && canUseModule(session, "marketing", true) && await marketingEnabled(session.organizationId);
  const ads = adsEnabled ? await accountList(session.organizationId) : [];
  const [keys, connected] = await Promise.all([
    owner ? savedKeys(session.organizationId) : [],
    zernioConnectionsOfOrg(session.organizationId),
  ]);
  return (
    <ZernioSettings
      accounts={await listedAccounts(session.organizationId, true)}
      adsEnabled={adsEnabled}
      ads={ads.filter(a => a.source === "zernio").map(a => ({
        provider:a.provider, name:a.name, id:a.id, currency:a.currency, synced:!!a.syncedAt, error:!!a.error
      }))}
      direct={ads.filter(a => a.source === "direct").map(a => a.provider + ":" + a.id)}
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

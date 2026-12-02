import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { ZernioSettings } from "@/components/settings/zernio-settings";
import { isChannelEnabled } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";
export default async function ZernioPage() {
  const session = await getSessionOrNull();
  if (!extraInboxEnabled() || !session || !canConfigure(session.role))
    notFound();
  const native = (["instagram", "messenger", "tiktok"] as const).filter(
    isChannelEnabled,
  );
  return (
    <ZernioSettings
      accounts={await listedAccounts(session.organizationId)}
      native={native}
    />
  );
}

import { extraInboxEnabled } from "@/server/zernio/module";
import { canConfigure } from "@/lib/auth/roles";
import { notFound } from "next/navigation";
import { ChannelsClient } from "@/components/settings/channels-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { ZERNIO_CHANNELS } from "@/server/zernio/conexiones";
import { wameSettingsAccess } from "../wame/access";

export const dynamic = "force-dynamic";

export default async function ChannelsSettingsPage() {
  const session = await getSessionOrNull();
  const wame = wameSettingsAccess(session);
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  if (!wame && !ZERNIO_CHANNELS.some((c) => enabled.has(c))) notFound();
  return (
    <ChannelsClient
      wame={wame}
      central={Boolean(
        session && canConfigure(session.role) && (await extraInboxEnabled(session.organizationId)),
      )}
    />
  );
}

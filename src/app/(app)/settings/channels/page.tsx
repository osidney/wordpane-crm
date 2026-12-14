import { extraInboxEnabled } from "@/server/zernio/module";
import { canConfigure } from "@/lib/auth/roles";
import { notFound } from "next/navigation";
import { ChannelsClient } from "@/components/settings/channels-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { ZERNIO_CHANNELS } from "@/server/zernio/conexiones";

export const dynamic = "force-dynamic";

export default async function ChannelsSettingsPage() {
  // Con WhatsApp solo esta pantalla no existe en esta instancia (ADR-001).
  const session = await getSessionOrNull();
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  if (!ZERNIO_CHANNELS.some((c) => enabled.has(c))) notFound();
  return (
    <ChannelsClient
      central={Boolean(
        session && canConfigure(session.role) && (await extraInboxEnabled(session.organizationId)),
      )}
    />
  );
}

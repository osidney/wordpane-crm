import { Activity } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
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
    <div className="max-w-3xl space-y-4">
      <PageHeader variant="featured" icon={Activity} title="Canais de atendimento" />
      <ChannelsClient />
    </div>
  );
}

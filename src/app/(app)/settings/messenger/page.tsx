import { Messenger } from "@/components/channel-icons";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { MessengerClient } from "@/components/settings/messenger-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default async function MessengerSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  const session = await getSessionOrNull();
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  if (!enabled.has("messenger")) notFound();
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Gerencie o atendimento da sua página do Facebook."
        icon={Messenger}
        title="Messenger"
      />
      <MessengerClient />
    </div>
  );
}

import { TikTok } from "@/components/channel-icons";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { TiktokClient } from "@/components/settings/tiktok-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default async function TiktokSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  const session = await getSessionOrNull();
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  if (!enabled.has("tiktok")) notFound();
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Gerencie as mensagens da sua conta comercial."
        icon={TikTok}
        title="TikTok"
      />
      <TiktokClient />
    </div>
  );
}

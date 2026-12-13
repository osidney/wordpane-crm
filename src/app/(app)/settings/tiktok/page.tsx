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
    <div className="max-w-3xl space-y-4">
      <PageHeader variant="featured" icon={TikTok} title="TikTok" />
      <TiktokClient />
    </div>
  );
}

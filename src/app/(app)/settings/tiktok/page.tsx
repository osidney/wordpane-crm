import { Music2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { TiktokClient } from "@/components/settings/tiktok-client";
import { isChannelEnabled } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default function TiktokSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  if (!isChannelEnabled("tiktok")) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader variant="featured" icon={Music2} title="TikTok" />
      <TiktokClient />
    </div>
  );
}

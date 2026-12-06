import { MessageCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { MessengerClient } from "@/components/settings/messenger-client";
import { isChannelEnabled } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default function MessengerSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  if (!isChannelEnabled("messenger")) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader variant="featured" icon={MessageCircle} title="Messenger" />
      <MessengerClient />
    </div>
  );
}

import { Bot } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { AiClient } from "@/components/settings/ai-client";

export const dynamic = "force-dynamic";

export default function AiSettingsPage() {
  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader variant="featured" icon={Bot} title="Inteligência artificial" />
      <AiClient />
    </div>
  );
}

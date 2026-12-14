import { Bot } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { AiClient } from "@/components/settings/ai-client";

export const dynamic = "force-dynamic";

export default function AiSettingsPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Configure o provedor, os modelos e as respostas por voz."
        icon={Bot}
        title="Inteligência artificial"
      />
      <AiClient />
    </div>
  );
}

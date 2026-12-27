import { AiCenter } from "@/components/settings/ai-center";
import { Bot } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { AiClient } from "@/components/settings/ai-client";

export const dynamic = "force-dynamic";

export default async function AiSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  const { aba } = await searchParams;
  if (aba !== "voz") return <AiCenter initial={aba} />;
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Configure o provedor, os modelos e as respostas por voz."
        icon={Bot}
        title="Áudio e voz"
      />
      <AiClient tab={aba} />
    </div>
  );
}

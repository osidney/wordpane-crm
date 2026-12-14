import { Bot } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { AiClient } from "@/components/settings/ai-client";

export const dynamic = "force-dynamic";

export default async function AiSettingsPage({searchParams}:{searchParams:Promise<{aba?:string}>}) {
 const {aba}=await searchParams
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Configure o provedor, os modelos e as respostas por voz."
        icon={Bot}
        title={aba==="voz"?"Áudio e voz":aba==="modelos"?"Modelos de IA":"Provedores de IA"}
      />
      <AiClient tab={aba}/>
    </div>
  );
}

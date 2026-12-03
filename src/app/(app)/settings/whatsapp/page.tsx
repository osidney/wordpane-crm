import Link from "next/link";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { uazEnabled } from "@/server/uazapi/settings";
import { WhatsappWizard } from "@/components/settings/whatsapp-wizard";

export const dynamic = "force-dynamic";

export default async function WhatsappSettingsPage() {
  return (
    <>
      {uazEnabled() && canConfigure((await getSessionOrNull())?.role) && (
        <Link
          href="/settings/modules/uazapi"
          className="mb-4 inline-block text-sm text-brand-text underline"
        >
          Gerenciar conexões Uazapi em Módulos
        </Link>
      )}
      <WhatsappWizard />
    </>
  );
}

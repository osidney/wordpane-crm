import { WhatsApp } from "@/components/channel-icons";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { uazEnabled } from "@/server/uazapi/settings";
import { WhatsappWizard } from "@/components/settings/whatsapp-wizard";

export const dynamic = "force-dynamic";

export default async function WhatsappSettingsPage() {
  const canManage = uazEnabled() && canConfigure((await getSessionOrNull())?.role);
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Gerencie seu número na API oficial da Meta."
        icon={WhatsApp}
        title="WhatsApp oficial"
        actions={
          canManage && (
            <Link
              href="/settings/modules/uazapi"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Gerenciar conexões Uazapi
            </Link>
          )
        }
      />
      <WhatsappWizard />
    </div>
  );
}

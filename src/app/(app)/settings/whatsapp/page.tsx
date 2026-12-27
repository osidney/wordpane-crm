import { WhatsApp } from "@/components/channel-icons";
import { canUseSalvy } from "@/server/salvy/connection";
import { MessagesSquare, Smartphone } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { uazEnabled } from "@/server/uazapi/settings";
import { WameDiagnostic } from "@/components/settings/wame-diagnostic";
import { wameDiagnosticEnabled } from "@/server/wame/instance";
import { canUseModule } from "@/lib/auth/crm-access";
import { wameSettingsAccess } from "../wame/access";
import { WhatsappWizard } from "@/components/settings/whatsapp-wizard";

export const dynamic = "force-dynamic";

export default async function WhatsappSettingsPage() {
  const session = await getSessionOrNull();
  const canManage = canConfigure(session?.role);
  const diagnostic = session && canUseModule(session, "settings", true) && wameDiagnosticEnabled();
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Gerencie seu número na API oficial da Meta."
        icon={WhatsApp}
        title="WhatsApp oficial"
        actions={
          canManage && (
            <>
              {canUseSalvy(session) && (
                <Link
                  href="/settings/whatsapp/salvy"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Smartphone size={15} aria-hidden /> Números Salvy
                </Link>
              )}
              {wameSettingsAccess(session) === "manage" ? (
                <Link
                  href="/settings/wame"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <MessagesSquare size={15} aria-hidden /> Gerenciar WAME
                </Link>
              ) : diagnostic && <WameDiagnostic />}
              {uazEnabled() && (
                <Link
                  href="/settings/modules/uazapi"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Gerenciar conexões Uazapi
                </Link>
              )}
            </>
          )
        }
      />
      <WhatsappWizard />
    </div>
  );
}

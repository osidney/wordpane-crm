import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Network } from "lucide-react";
import { ConnectionPermissions } from "@/components/settings/connection-permissions";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { hasPermission } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { connectionAccessSettings } from "@/server/channels/connection-access";
import { mailboxAdmin } from "@/server/mailbox/access";

export default async function TeamConnectionsPage() {
  const session=await getSessionOrNull();
  if (!session || !hasPermission(session,"managePermissions")) notFound();
  const settings=await connectionAccessSettings(session.organizationId);
  return <div className="grid gap-5">
    <Link href="/settings/team" className={buttonVariants({variant:"outline",size:"sm",className:"justify-self-start"})}><ArrowLeft size={15}/> Equipe</Link>
    <PageHeader
      variant="featured"
      icon={Network}
      title="Acesso às conexões"
      description="Defina quem visualiza e responde às conversas de cada conta. O proprietário tem acesso a todas as conexões."
      actions={mailboxAdmin(session) && (
        <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/settings/modules/mailbox">
          <Mail size={15} /> Gerenciar caixas de e-mail
        </Link>
      )}
    />
    <ConnectionPermissions {...settings}/>
  </div>;
}

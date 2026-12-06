import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";
import { ConnectionPermissions } from "@/components/settings/connection-permissions";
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
    <header className="rounded-2xl border bg-surface p-5">
      <h1 className="text-2xl font-semibold">Acesso às conexões</h1>
      <p className="mt-2 text-sm text-text-2">Defina quem visualiza e responde às conversas de cada conta. O proprietário tem acesso a todas as conexões.</p>
      {mailboxAdmin(session)&&<Link className={buttonVariants({variant:"outline",size:"sm",className:"mt-4"})} href="/settings/modules/mailbox"><Mail size={15}/> Gerenciar caixas de e-mail</Link>}
    </header>
    <ConnectionPermissions {...settings}/>
  </div>;
}

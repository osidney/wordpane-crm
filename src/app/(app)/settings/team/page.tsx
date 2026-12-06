import Link from "next/link";
import { Network, ShieldCheck, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import styles from "@/components/settings/customization.module.css";
import { getSessionOrNull } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/crm-access";
import { buttonVariants } from "@/components/ui/button";
import { TeamClient } from "@/components/settings/team-client";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const session = await getSessionOrNull();
  return <div className={styles.page}>
    <PageHeader variant="featured" icon={Users} title="Equipe" description="Gerencie membros, convites e os acessos ao CRM."
      actions={session && hasPermission(session,"managePermissions") ? <>
        <Link className={buttonVariants({ variant:"outline" })} href="/settings/team/permissions">
          <ShieldCheck size={16} aria-hidden /> Permissões
        </Link>
        <Link className={buttonVariants({ variant:"outline" })} href="/settings/team/connections">
          <Network size={16} aria-hidden /> Acesso às conexões
        </Link>
      </> : undefined} />
    <TeamClient />
  </div>;
}

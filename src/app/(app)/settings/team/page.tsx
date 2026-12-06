import Link from "next/link";
import { getSessionOrNull } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/crm-access";
import { buttonVariants } from "@/components/ui/button";
import { TeamClient } from "@/components/settings/team-client";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const session = await getSessionOrNull();
  return <div className="space-y-4">
    {session && hasPermission(session, "managePermissions") && (
      <div className="flex flex-wrap gap-2">
        <Link className={buttonVariants({ variant:"outline" })} href="/settings/team/permissions">Permissões</Link>
        <Link className={buttonVariants({ variant:"outline" })} href="/settings/team/connections">Acesso às conexões</Link>
      </div>
    )}
    <TeamClient />
  </div>;
}

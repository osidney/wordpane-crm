import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/crm-access";
import { TeamPermissions } from "@/components/settings/team-permissions";

export default async function PermissionsPage({searchParams}:{searchParams:Promise<{membro?:string}>}) {
  const session = await getSessionOrNull();
  if (!session || !hasPermission(session, "managePermissions")) notFound();
  return <TeamPermissions initialMember={(await searchParams).membro} />;
}

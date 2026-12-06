import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/crm-access";
import { TeamPermissions } from "@/components/settings/team-permissions";

export default async function PermissionsPage() {
  const session = await getSessionOrNull();
  if (!session || !hasPermission(session, "managePermissions")) notFound();
  return <TeamPermissions />;
}

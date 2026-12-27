import { notFound, redirect } from "next/navigation";
import { WamePanel } from "@/components/settings/wame-panel";
import { hasPermission } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { wameSettingsAccess } from "./access";

export const dynamic = "force-dynamic";

export default async function WameSettingsPage({ searchParams }: {
  searchParams: Promise<{ instancia?: string }>;
}) {
  const session = await getSessionOrNull();
  const access = wameSettingsAccess(session);
  if (!session || !access) notFound();
  if (access === "read") redirect("/settings/channels");
  const { instancia } = await searchParams;
  return <WamePanel key={instancia} initialId={instancia} canManageAccess={hasPermission(session, "managePermissions")} />;
}

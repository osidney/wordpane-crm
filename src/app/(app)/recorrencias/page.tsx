import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { asaasEnabled } from "@/server/asaas/access";
import { RecurringDashboard } from "@/components/asaas/recurring-dashboard";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  if (!asaasEnabled() || !canUseModule(s, "finance")) notFound();
  return (
    <RecurringDashboard
      initialSubscriptions={(await searchParams).aba === "assinaturas"}
    />
  );
}

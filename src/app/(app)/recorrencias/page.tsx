import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { asaasEnabled } from "@/server/asaas/access";
import { RecurringDashboard } from "@/components/asaas/recurring-dashboard";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  if (!asaasEnabled() || !canConfigure(s.role)) notFound();
  return (
    <RecurringDashboard
      initialSubscriptions={(await searchParams).aba === "assinaturas"}
    />
  );
}

import { verticalActive } from "@/server/verticals/access";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { asaasEnabled } from "@/server/asaas/access";
import { financeStates } from "@/lib/finance-ledger";
import { RecurringDashboard } from "@/components/asaas/recurring-dashboard";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; vencimento?: string; situacao?: string; busca?: string; ate?: string }>;
}) {
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  if (!asaasEnabled() || !canUseModule(s, "finance")) notFound();
  const { aba, vencimento, situacao, busca, ate } = await searchParams;
  const status = typeof situacao === "string" && (situacao === "pendentes" || Object.hasOwn(financeStates, situacao))
    ? situacao : "all";
  const through = typeof ate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ate) ? ate : undefined;
  return (
    <RecurringDashboard
      food={canUseModule(s,"food")&&await verticalActive(s.organizationId,"food")}
      initialSubscriptions={aba === "assinaturas"}
      ledgerFilters={{
        status,
        period: vencimento === "hoje" ? "today" : "all",
        query: typeof busca === "string" ? busca.slice(0, 150) : "",
        through,
      }}
    />
  );
}

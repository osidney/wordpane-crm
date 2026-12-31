import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";
import { asaasEnabled } from "@/server/asaas/access";
import { interEnabled } from "@/server/inter/flag";
import { financeStates } from "@/lib/finance-ledger";
import { chargeOrigins } from "@/lib/finance-overview";
import { RecurringDashboard } from "@/components/asaas/recurring-dashboard";

type Param =
  "aba" | "vencimento" | "situacao" | "busca" | "ate" | "origem" | "cobranca" | "assinatura";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Partial<Record<Param, string>>>;
}) {
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  if (!asaasEnabled() || !canUseModule(s, "finance")) notFound();
  const { aba, vencimento, situacao, busca, ate, origem, cobranca, assinatura } =
    await searchParams;
  const canWrite = canUseModule(s, "finance", true);
  const reminders = commerceAdmin(s);
  if ((aba === "vinculos" && !canWrite) || (aba === "lembretes" && !reminders)) notFound();
  const status =
    typeof situacao === "string" &&
    (situacao === "pendentes" || Object.hasOwn(financeStates, situacao))
      ? situacao
      : "all";
  const through = typeof ate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ate) ? ate : undefined;
  const initialTab =
    aba === "assinaturas" || aba === "lembretes" || aba === "vinculos"
      ? aba
      : aba === "cobrancas" || situacao || busca || vencimento || through || origem || cobranca
        ? "cobrancas"
        : "inicio";
  return (
    <RecurringDashboard
      inter={await interEnabled(s.organizationId)}
      canWrite={canWrite}
      canCancel={hasPermission(s, "cancelBilling")}
      fiscal={reminders && (await fiscalEnabled(s.organizationId))}
      reminders={reminders}
      initialTab={initialTab}
      initialDetail={typeof cobranca === "string" ? cobranca.slice(0, 150) : undefined}
      subscriptionId={typeof assinatura === "string" ? assinatura.slice(0, 150) : undefined}
      ledgerFilters={{
        status,
        through,
        origin: chargeOrigins.find((name) => name === origem),
        period: vencimento === "hoje" ? "today" : vencimento === "mes" ? "month" : "all",
        query: typeof busca === "string" ? busca.slice(0, 150) : "",
      }}
    />
  );
}

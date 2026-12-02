import { notFound, redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { asaasEnabled } from "@/server/asaas/access";
import { view } from "@/server/asaas/charges";
import { BillingError } from "@/server/asaas/client";
import { BillingPanel } from "@/components/asaas/billing-panel";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!asaasEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canConfigure(session.role)) notFound();
  const { id } = await params;
  try {
    return (
      <BillingPanel
        key={id}
        leadId={id}
        initial={await view(session.organizationId, id)}
      />
    );
  } catch (err) {
    if (err instanceof BillingError && err.status === 404) notFound();
    throw err;
  }
}

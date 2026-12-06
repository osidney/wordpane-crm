import { readableLead } from "@/server/access/authorize";
import {getSql} from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { asaasEnabled } from "@/server/asaas/access";
import { view } from "@/server/asaas/charges";
import { BillingError } from "@/server/asaas/client";
import { BillingPanel } from "@/components/asaas/billing-panel";
export const dynamic = "force-dynamic";
export default async function Page({
  params,searchParams,
}: {
  searchParams: Promise<{proposta?:string}>;
  params: Promise<{ id: string }>;
}) {
  if (!asaasEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canUseModule(session, "finance")) notFound();
  const { id } = await params;
  if (!await readableLead(session, id)) notFound();
  try {
    const proposal=(await searchParams).proposta;
    const [accepted]=proposal && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(proposal)?await getSql()`select title,cents from sales_share where id=${proposal} and organization_id=${session.organizationId} and lead_id=${id} and kind='proposal' and accepted_at is not null`:[];
    return (
      <BillingPanel
        key={id}
        accepted={accepted?{title:accepted.title,cents:accepted.cents}:undefined}
        leadId={id}
        initial={await view(session.organizationId, id)}
      />
    );
  } catch (err) {
    if (err instanceof BillingError && err.status === 404) notFound();
    throw err;
  }
}

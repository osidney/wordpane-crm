import { BillingReminders } from "@/components/asaas/reminders";
import { notFound, redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { asaasEnabled } from "@/server/asaas/access";
import { AsaasSettings } from "@/components/asaas/settings";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!asaasEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canConfigure(session.role)) notFound();
  return <><AsaasSettings /><BillingReminders/></>;
}

import { canReadContact } from "@/server/access/scope";
import { config, binding } from "@/server/clientfence/service";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { checkContact, readProfile } from "@/server/asaas/profile";
import { asaasEnabled } from "@/server/asaas/access";
import { BillingError } from "@/server/asaas/client";
import { ProfileForm } from "@/components/asaas/profile-form";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSessionOrNull();
  if (!asaasEnabled() || !session || !canUseModule(session, "finance")) notFound();
  const { id } = await params;
  if (!await canReadContact(session, id)) notFound();
  try {
    await checkContact(session.organizationId, id);
  } catch (err) {
    if (err instanceof BillingError) notFound();
    throw err;
  }
  const portal = await config(session.organizationId);
  const linkedPortal = Boolean(
    portal?.enabled &&
      (await binding(session.organizationId, id, portal.baseUrl))
  );
  return (
    <main className="mx-auto max-w-xl space-y-4 overflow-auto p-6">
      <Link href="/contacts">Voltar aos contatos</Link>
      <h1 className="text-xl font-bold">Dados de faturamento</h1>
      <ProfileForm
        linkedPortal={linkedPortal}
        contactId={id}
        initial={await readProfile(session.organizationId, id)}
      />
    </main>
  );
}

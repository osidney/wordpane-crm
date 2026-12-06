import { ArrowLeft, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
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
    <div className="h-full overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader
          variant="featured"
          icon={ReceiptText}
          title="Dados de faturamento"
          actions={<Link href="/contacts" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft size={15} aria-hidden /> Voltar aos contatos
          </Link>}
        />
        <ProfileForm
          linkedPortal={linkedPortal}
          contactId={id}
          initial={await readProfile(session.organizationId, id)}
        />
      </div>
    </div>
  );
}

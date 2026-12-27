import { verticalActive } from "@/server/verticals/access";
import { ContactsClient } from "@/components/contacts/contacts-client";

export const dynamic = "force-dynamic";

import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import { canReadContact } from "@/server/access/scope";
import { requireCrmPage } from "@/server/access/page";
import { asaasEnabled } from "@/server/asaas/access";
import { getContactById, serializeContact } from "@/server/contacts";
export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ contato?: string }>;
}) {
  const session = await requireCrmPage("contacts");
  const id = (await searchParams).contato;
  const selected =
    typeof id === "string" && await canReadContact(session, id)
      ? await getContactById(session.organizationId, id)
      : null;
  return (
    <ContactsClient
      canEdit={canUseModule(session, "contacts", true)}
      canSeeChat={canUseModule(session, "inbox")}
      canStartChat={canUseModule(session, "inbox", true)}
      canSeeStages={canUseModule(session, "pipeline")}
      canRestore={canUseModule(session, "pipeline", true)}
      intelligence={session.role === "owner"}
      key={selected?.id ?? "list"}
      initialContact={selected ? serializeContact(selected, null, null) : null}
      food={canUseModule(session,"food")&&await verticalActive(session.organizationId,"food")}
      billing={asaasEnabled() && canUseModule(session, "finance")}
      canExport={hasPermission(session, "exportContacts")}
    />
  );
}

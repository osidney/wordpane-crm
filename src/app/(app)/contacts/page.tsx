import { ContactsClient } from "@/components/contacts/contacts-client";

export const dynamic = "force-dynamic";

import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { asaasEnabled } from "@/server/asaas/access";
import { getContactById, serializeContact } from "@/server/contacts";
export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ contato?: string }>;
}) {
  const session = await getSessionOrNull();
  const id = (await searchParams).contato;
  const selected =
    session && typeof id === "string"
      ? await getContactById(session.organizationId, id)
      : null;
  return (
    <ContactsClient
      key={selected?.id ?? "list"}
      initialContact={selected ? serializeContact(selected, null, null) : null}
      billing={asaasEnabled() && canConfigure(session?.role)}
    />
  );
}

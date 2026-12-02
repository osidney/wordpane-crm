import { ContactsClient } from "@/components/contacts/contacts-client";

export const dynamic = "force-dynamic";

import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { asaasEnabled } from "@/server/asaas/access";
export default async function ContactsPage() {
  return (
    <ContactsClient
      billing={asaasEnabled() && canConfigure((await getSessionOrNull())?.role)}
    />
  );
}

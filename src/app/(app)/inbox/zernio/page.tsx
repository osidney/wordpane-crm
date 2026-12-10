import { allowedConnections } from "@/server/channels/connection-access";
import { hasConversationPolicy } from "@/lib/auth/crm-access";
import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { ZernioInbox } from "@/components/inbox/zernio-inbox";

export const dynamic = "force-dynamic";
export default async function ZernioInboxPage() {
  const session = await getSessionOrNull();
  if (!session || !await extraInboxEnabled(session.organizationId) || hasConversationPolicy(session)) notFound();
  return (
    <ZernioInbox
      accounts={await allowedConnections(session,await listedAccounts(session.organizationId),account=>"zernio:"+account.accountId)}
      canConfigure={canConfigure(session.role)}
    />
  );
}

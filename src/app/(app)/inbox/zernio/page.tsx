import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { ZernioInbox } from "@/components/inbox/zernio-inbox";

export const dynamic = "force-dynamic";
export default async function ZernioInboxPage() {
  const session = await getSessionOrNull();
  if (!extraInboxEnabled() || !session) notFound();
  return (
    <ZernioInbox
      accounts={await listedAccounts(session.organizationId)}
      canConfigure={canConfigure(session.role)}
    />
  );
}

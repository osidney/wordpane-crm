import { notFound } from "next/navigation";
import { TeamInbox } from "@/components/inbox/team-inbox";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function TeamInboxPage() {
  const session = await getSessionOrNull();
  if (!session || !canUseModule(session, "inbox")) notFound();
  return <TeamInbox key={session.organizationId + ":" + session.userId}
    canInvite={session.role === "owner"} canSend={canUseModule(session, "inbox", true)} />;
}

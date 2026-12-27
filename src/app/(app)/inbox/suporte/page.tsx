import { notFound } from "next/navigation";
import { SupportInbox } from "@/components/inbox/support-inbox";
import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function SupportInboxPage() {
  const session = await getSessionOrNull();
  if (!session || !canUseModule(session, "inbox") || !hasPermission(session, "platformSupport")) notFound();
  return <SupportInbox key={session.organizationId + ":" + session.userId} />;
}

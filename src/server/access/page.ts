import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter, type CrmModule } from "@/lib/auth/crm-access";

export async function requireCrmPage(module: CrmModule) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if ((session.access?.policy || needsConversationFilter(session)) && !canUseModule(session, module)) notFound();
  return session;
}

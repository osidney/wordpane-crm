import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { portalEnabled } from "./access";

export async function portalStaff() {
  const user = await getSessionOrNull();
  if (!user || !canUseModule(user, "inbox") || needsConversationFilter(user) ||
      !await portalEnabled(user.organizationId)) notFound();
  return user;
}

export function canManagePortal(user: Awaited<ReturnType<typeof portalStaff>>) {
  return canConfigure(user.role) && canUseModule(user, "settings", true) && canUseModule(user, "contacts", true);
}

import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { wameEnabled } from "@/server/wame/settings";

/** A autorização das rotas continua a cargo de withAuth e wameHandler. */
export function wameSettingsAccess(session: SessionContext | null) {
  if (!session || !canConfigure(session.role) || !wameEnabled() ||
      needsConversationFilter(session) || !canUseModule(session, "settings")) return null;
  return canUseModule(session, "settings", true) ? "manage" : "read";
}

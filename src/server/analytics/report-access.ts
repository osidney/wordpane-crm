import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { agendaEnabled } from "@/server/agenda/flag";

export function legacyResultsAccess(session:SessionContext,report:"sales"|"ads"|"bot"|"hygiene") {
  if (needsConversationFilter(session) || !canUseModule(session,"results")) return false;
  if (report === "bot") return canUseModule(session,"inbox") && canUseModule(session,"agent") &&
    (!agendaEnabled() || canUseModule(session,"calendar"));
  return canUseModule(session,"pipeline") && (report === "sales" || canUseModule(session,"inbox"));
}

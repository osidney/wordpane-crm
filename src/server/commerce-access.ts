import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";

async function enabled(org: string, id: "commerce" | "fiscal") {
  return !!(
    await getSql()`select 1 from settings_module where organization_id=${org} and module=${id}`
  )[0];
}
export const commerceEnabled = (org: string) => enabled(org, "commerce");
export const fiscalEnabled = (org: string) => enabled(org, "fiscal");
export function commerceAdmin(s: SessionContext) {
  return (
    canConfigure(s.role) &&
    !needsConversationFilter(s) &&
    canUseModule(s, "settings", true) &&
    canUseModule(s, "finance", true)
  );
}

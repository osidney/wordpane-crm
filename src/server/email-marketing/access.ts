import { canUseModule, hasPermission, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { readCrmAccess } from "@/server/access/scope";

export function marketingAccess(session: SessionContext) {
  return (
    !needsConversationFilter(session) &&
    canUseModule(session, "campaigns", true) &&
    canUseModule(session, "contacts", true) &&
    hasPermission(session, "launchCampaigns")
  );
}
export function salesAccess(s: SessionContext) {
  return marketingAccess(s) && canUseModule(s, "results") && canUseModule(s, "pipeline");
}
export async function canRunMarketing(org: string, userId: string) {
  const [member] = await getSql()<{ role: string }[]>`select role from member where user_id=${userId}
    and organization_id=${org} and not team_invitation_pending`;
  if (!member) return false;
  return marketingAccess({
    organizationId: org,
    userId,
    role: member.role,
    access: member.role === "owner" ? undefined : await readCrmAccess(org, userId),
  });
}

import { canUseModule, hasPermission, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { emailMarketingEnabled } from "./module";
import { readCrmAccess } from "@/server/access/scope";

export function marketingAccess(s: SessionContext) {
  return !needsConversationFilter(s) && canUseModule(s, "emailMarketing") && canUseModule(s, "contacts", true);
}

export async function hasEmailMarketing(s: SessionContext) {
  return marketingAccess(s) && await emailMarketingEnabled(s.organizationId);
}

export function marketingPermissions(s: SessionContext) {
  const access = marketingAccess(s);
  const write = access && canUseModule(s, "emailMarketing", true);
  return {
    create: write && hasPermission(s, "createEmailCampaigns"),
    edit: write && hasPermission(s, "editEmailCampaigns"),
    send: write && hasPermission(s, "sendEmailCampaigns"),
    analyze: access && hasPermission(s, "analyzeEmailCampaigns"),
    configure: write && canUseModule(s, "settings", true),
  };
}

export function canSendMarketing(s: SessionContext) {
  return marketingPermissions(s).send;
}

export function salesAccess(s: SessionContext) {
  return marketingPermissions(s).analyze && canUseModule(s, "results") && canUseModule(s, "pipeline");
}

export async function canRunMarketing(org: string, userId: string) {
  const [member] = await getSql()<{ role: string }[]>`select role from member where user_id=${userId}
    and organization_id=${org} and not team_invitation_pending`;
  if (!member || !(await emailMarketingEnabled(org))) return false;
  return canSendMarketing({
    organizationId: org,
    userId,
    role: member.role,
    access: member.role === "owner" ? undefined : await readCrmAccess(org, userId),
  });
}

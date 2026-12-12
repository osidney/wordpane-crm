import { getSql } from "@/lib/db";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import type { InstagramRuleSettings } from "@/lib/instagram-automations";
import type { InstagramCredentials } from "./credentials";

export const instagramAutomationModule = "instagram_automations";

export async function instagramAutomationsEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module=${instagramAutomationModule}`;
  return Boolean(row);
}

export function canManageInstagramAutomations(actor: SessionContext) {
  return canConfigure(actor.role) && !needsConversationFilter(actor) &&
    canUseModule(actor, "settings", true) && canUseModule(actor, "inbox", true) && canUseModule(actor, "pipeline", true);
}

export async function showInstagramAutomations(actor: SessionContext) {
  return canManageInstagramAutomations(actor) && instagramAutomationsEnabled(actor.organizationId);
}

export function instagramConnectionKey(credentials: InstagramCredentials) {
  return credentials.source + ":" + (credentials.source === "zernio" ? credentials.accountRef : credentials.igUserId);
}

export type InstagramRule = { id: string; name: string; post_id: string | null; connection_key: string; settings: InstagramRuleSettings; active_since: string | null };

export function listInstagramRules(org: string) {
  return getSql()<InstagramRule[]>`select id,name,post_id,connection_key,settings,active_since::text
    from instagram_automation where organization_id=${org} order by updated_at desc,id desc`;
}

export type InstagramStage = { color?: string | null; id: string; name: string; funnel: string; funnel_id: string };

export function listInstagramStages(org: string) {
  return getSql()<InstagramStage[]>`select s.id,s.name,s.color,f.name funnel,f.id funnel_id
    from pipeline_stage s join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id
    where s.organization_id=${org} and s.kind='open'
    order by f.name,s.position,s.id`;
}

export async function validInstagramStages(org: string, settings: InstagramRuleSettings) {
  const stages = await listInstagramStages(org);
  const entry = stages.find(stage => stage.id === settings.entryStageId && stage.funnel_id === settings.funnelId);
  const source = !settings.fromStageId || stages.some(stage => stage.id === settings.fromStageId);
  const next = !settings.continuation || stages.some(stage => stage.id === settings.continuation?.toStageId &&
    stage.id !== settings.entryStageId && stage.funnel_id === settings.funnelId);
  return Boolean(entry && source && next);
}

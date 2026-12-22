import { getSql } from "@/lib/db";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import type { InstagramRuleSettings } from "@/lib/instagram-automations";
import type { InstagramCredentials } from "./credentials";

export const instagramAutomationModule = "instagram_automations";

export async function instagramAutomationsEnabled(org: string) {
  const [row] =
    await getSql()`select 1 from settings_module where organization_id=${org} and module=${instagramAutomationModule}`;
  return Boolean(row);
}

export function canManageInstagramAutomations(actor: SessionContext) {
  return (
    canConfigure(actor.role) &&
    !needsConversationFilter(actor) &&
    canUseModule(actor, "settings", true) &&
    canUseModule(actor, "inbox", true) &&
    canUseModule(actor, "pipeline", true)
  );
}

export async function showInstagramAutomations(actor: SessionContext) {
  return (
    canManageInstagramAutomations(actor) &&
    instagramAutomationsEnabled(actor.organizationId)
  );
}

export function instagramConnectionKey(credentials: InstagramCredentials) {
  return (
    credentials.source +
    ":" +
    (credentials.source === "zernio"
      ? credentials.accountRef
      : credentials.igUserId)
  );
}

export type InstagramRule = {
  updated_at?: string;
  clicks?: number;
  downloads?: number;
  id: string;
  name: string;
  post_id: string | null;
  connection_key: string;
  settings: InstagramRuleSettings;
  active_since: string | null;
};

export function listInstagramRules(org: string) {
  return getSql()<
    InstagramRule[]
  >`select a.id,a.name,a.post_id,a.connection_key,a.settings,a.active_since::text,a.updated_at::text,
    count(d.id) filter(where d.kind='link')::int clicks,count(d.id) filter(where d.kind='download')::int downloads
    from instagram_automation a left join instagram_delivery d on d.organization_id=a.organization_id and d.automation_id=a.id and d.first_access is not null
    where a.organization_id=${org} group by a.id order by a.updated_at desc,a.id desc`;
}

export type InstagramStage = {
  color?: string | null;
  id: string;
  name: string;
  funnel: string;
  funnel_id: string;
};

export function listInstagramStages(org: string) {
  return getSql()<
    InstagramStage[]
  >`select s.id,s.name,s.color,f.name funnel,f.id funnel_id
    from pipeline_stage s join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id
    where s.organization_id=${org} and s.kind='open'
    order by f.name,s.position,s.id`;
}

export async function validInstagramStages(
  org: string,
  settings: InstagramRuleSettings,
) {
  const stages = await listInstagramStages(org);
  const entry = stages.find(
    (stage) =>
      stage.id === settings.entryStageId &&
      stage.funnel_id === settings.funnelId,
  );
  const source =
    !settings.fromStageId ||
    stages.some((stage) => stage.id === settings.fromStageId);
  const next =
    !settings.continuation ||
    stages.some(
      (stage) =>
        stage.id === settings.continuation?.toStageId &&
        stage.id !== settings.entryStageId &&
        stage.funnel_id === settings.funnelId,
    );
  const files = new Set<string>();
  for (const step of settings.steps ?? []) {
    if (step.type === "file") files.add(step.fileId);
    if (
      step.type === "move" &&
      !stages.some(
        (s) => s.id === step.toStageId && s.funnel_id === settings.funnelId,
      )
    )
      return false;
  }
  if (files.size) {
    const sql = getSql();
    const assets =
      await sql`select id from media_asset where organization_id=${org} and id in ${sql([...files])}
      and payload->>'source'='instagram-library' and fetch_status='available'`;
    if (assets.length !== files.size) return false;
  }
  if (settings.agentId) {
    const { instagramAgents } = await import("./automation-agent");
    if (
      !(await instagramAgents(org)).some(
        (a) =>
          a.id === settings.agentId &&
          a.routes.some(
            (r) =>
              (!r.funnel || r.funnel === settings.funnelId) &&
              (!r.stage || r.stage === settings.entryStageId),
          ),
      )
    )
      return false;
  }
  return Boolean(entry && source && next);
}

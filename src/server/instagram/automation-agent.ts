import { getSql } from "@/lib/db";
import { accounts, published } from "@/server/ai/team-store";

export async function instagramAgents(org: string) {
  const [{ config }, channels] = await Promise.all([
    published(org),
    accounts(org),
  ]);
  const channel = channels.find((a) => a.key === "instagram" && a.allowed);
  if (
    !config.enabled ||
    !channel ||
    (config.channels[channel.id] ?? "human") === "human"
  )
    return [];
  return config.agents.flatMap((a) => {
    if (!a.enabled) return [];
    const routes = config.rules
      .filter(
        (r) =>
          r.enabled &&
          !r.graph &&
          !r.keywords &&
          r.agent === a.id &&
          (!r.channel || r.channel === channel.id),
      )
      .map(({ funnel, stage }) => ({ funnel, stage }));
    return routes.length ? [{ id: a.id, name: a.name, routes }] : [];
  });
}

export async function handoffInstagram(org: string, conversationId: string) {
  await getSql()`update conversation set ai_enabled=false,handoff_at=now(),handoff_reason='cliente',updated_at=now()
 where organization_id=${org} and id=${conversationId} and channel='instagram' and handoff_at is null`;
}

// Only the latest confirmed private reply on the current connection can suggest a specialist.
export async function instagramPreference(org: string, contact: string) {
  const [row] =
    await getSql()`select r.settings->>'agentId' agent, r.settings->>'product' product from contact p
 join instagram_credentials i on i.organization_id=p.organization_id and i.status='connected'
 join instagram_automation_event e on e.organization_id=p.organization_id
 and e.connection_key=case when i.source='zernio' then 'zernio:'||i.account_ref else 'meta:'||i.ig_user_id end
 and 'ig:'||e.direct_recipient_id=p.wa_identity
 join settings_module m on m.organization_id=p.organization_id and m.module='instagram_automations'
 left join instagram_automation r on r.organization_id=e.organization_id and r.id=e.automation_id and r.connection_key=e.connection_key and r.active_since<=e.received_at
 where p.organization_id=${org} and p.id=${contact} and e.kind='comment' and e.comment_deleted_at is null
 and e.direct_sent_at>=now()-interval '24 hours' order by e.direct_sent_at desc,e.id desc limit 1`;
  return row
    ? {
        agent: row.agent as string | null,
        product: row.product as string | null,
      }
    : undefined;
}

import { readContactProfile } from "@/server/contact-profile";
import { calendarModuleActive } from "@/server/agenda/module-active";
import { getSql } from "@/lib/db";
import {
  empty,
  configSchema,
  type Team,
  type Directory,
} from "@/lib/agent-team";
import { agentConnectionKey } from "@/lib/channel-connections";
import { CHANNEL_LABEL } from "@/lib/channels";
import { listWameAccounts } from "@/server/channels/wame";
import { isUazGroup } from "@/lib/uaz-account";
import { uazEnabled } from "@/server/uazapi/settings";
import { businessTimezone } from "@/server/analytics/period";
import { funnelDirectory } from "@/server/funnels/settings";

export async function published(org: string, revision?: number) {
  const pg = getSql();
  const [row] = await pg<
    { config: unknown; revision: number }[]
  >`select config,revision from agent_team_version where organization_id=${org} ${revision ? pg`and revision=${revision}` : pg``} order by revision desc limit 1`;
  return row
    ? { config: configSchema.parse(row.config), revision: row.revision }
    : { config: empty, revision: 0 };
}
export async function save(
  org: string,
  actor: string,
  revision: number,
  config: Team,
) {
  const pg = getSql();
  return pg.begin(async (tx) => {
    await tx`select id from organization where id=${org} for update`;
    const [row] =
      await tx`select max(revision) rev from agent_team_version where organization_id=${org}`;
    if (Number(row?.rev) !== revision) return false;
    await tx`insert into agent_team_version(organization_id,actor,revision,config) values(${org},${actor},${revision + 1},${JSON.stringify(config)}::text::jsonb)`;
    await tx`update agent_turn set state='cancelled',updated_at=now() where organization_id=${org} and state='pending'`;
    return true;
  });
}
export async function accounts(org: string) {
  const pg = getSql();
  const native = await pg<{ id: string; name: string; key: string; allowed: boolean }[]>`
 select 'wa:'||account_key||':'||instance_id id,'WhatsApp · '||instance_name name,'wa:'||account_key key,
 (connected and (sync_policy is null or sync_policy->>'mode'='full' or sync_policy->>'ai'='true')) allowed
 from uazapi_credentials where organization_id=${org} and active and ${uazEnabled()}
 union all select 'meta:'||phone_number_id,'WhatsApp oficial · '||coalesce(verified_name,display_phone_number,phone_number_id),'wa:principal',status='connected' from meta_credentials where organization_id=${org}
 union all select 'ig:'||ig_user_id,'Instagram · '||coalesce(username,ig_user_id),'instagram',status='connected' from instagram_credentials where organization_id=${org}
 union all select 'fb:'||coalesce(page_id,account_ref,id),'Messenger · '||coalesce(page_name,page_id,'Página'),'messenger',status='connected' from messenger_credentials where organization_id=${org}
 union all select 'tt:'||account_ref,'TikTok · '||coalesce(username,'Conta'),'tiktok',status='connected' from tiktok_credentials where organization_id=${org}`;
  const wame = await listWameAccounts(org);
  return [...native, ...wame.map(a => ({
    id: a.key,
    key: a.key,
    name: `${CHANNEL_LABEL[a.channel]} · WAME · ${a.name}`,
    allowed: a.connected,
  }))];
}
export async function directory(org: string): Promise<Directory> {
  const [channels, funnels, stages, members, calendarActive] = await Promise.all([
    accounts(org),
    funnelDirectory(org),
    getSql()<
      { id: string; name: string; funnel: string; kind: "open" | "won" | "lost" }[]
    >`select id,name,funnel_id funnel,kind from pipeline_stage where organization_id=${org} order by position`,
    getSql()<
      { id: string; name: string }[]
    >`select m.id,u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} order by u.name`,
    calendarModuleActive(org),
  ]);
  return {
    calendarActive,
    members,
    businessModules: await (await import("@/server/verticals/access")).enabledVerticals(org),
    channels: channels.map((a) => ({
      id: a.id,
      name: a.name + (a.allowed ? "" : " · indisponível"),
    })),
    funnels,
    stages,
  };
}
export async function context(org: string, id: string, cityNeeded = false) {
  const pg = getSql();
  const [row] =
    await pg`select c.ai_enabled and not crm_labels_human(c.organization_id,c.id) and not p.ai_paused and c.handoff_at is null and not c.archived and not c.is_test and p.archived_at is null and a.enabled
 and not exists(select 1 from agent_incident i where i.organization_id=c.organization_id and i.conversation_id=c.id and i.paused and i.resolved_at is null) live,
 c.last_team_out_at,c.channel,p.wa_identity,p.id contact,p.ficha,l.priority lead_priority,coalesce(s.id,'') stage,coalesce(s.funnel_id,'') funnel,
 (select m.id from message m where m.organization_id=c.organization_id and m.conversation_id=c.id and m.direction='in' order by m.created_at desc,m.id desc limit 1) latest
 from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
 join agent_profile a on a.organization_id=c.organization_id
 left join lead l on l.is_primary and l.contact_id=p.id and l.organization_id=c.organization_id
 left join pipeline_stage s on s.id=l.stage_id and s.organization_id=c.organization_id
 where c.organization_id=${org} and c.id=${id}`;
  if (!row || isUazGroup(row.wa_identity)) return null;
  const key = agentConnectionKey(row.channel, row.wa_identity);
  const [profile, channels, tz] = await Promise.all([
    cityNeeded ? readContactProfile(org, row.contact) : null,
    accounts(org),
    businessTimezone(org),
  ]);
  const account =
    channels.find((a) => a.key === key && a.id.startsWith("wa:")) ??
    channels.find((a) => a.key === key);
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: tz,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  return {
    live: !!row.live && !!account?.allowed,
    channel: account?.id ?? "",
    date: new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date()),
    hour,
    leadPriority: row.lead_priority ?? undefined,
    city: profile?.profile.city ?? "",
    stage: String(row.stage),
    funnel: String(row.funnel),
    latest: String(row.latest),
    contact: String(row.contact),
    ficha: row.ficha,
    teamAt: row.last_team_out_at,
  };
}
export async function isManaged(org: string, id: string) {
  const pg = getSql();
  const [r] =
    await pg`select (select config->>'enabled' from agent_team_version where organization_id=${org} order by revision desc limit 1)='true' or exists(select 1 from agent_turn where organization_id=${org} and id=${id}) managed`;
  return !!r?.managed;
}

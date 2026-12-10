import { sql as query } from "drizzle-orm";
import { getDb, getSql } from "@/lib/db";
import { matchesInstagramKeyword, renderInstagramAutomationMessage } from "@/lib/instagram-automations";
import { MetaApiError } from "@/lib/meta/client";
import { publish } from "@/server/events/bus";
import { IG_PREFIX, getOrCreateContactByIdentity } from "@/server/inbox/identity";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { moveLeadToStage } from "@/server/leads/stage-history";
import type { InstagramComment } from "./comment-events";
import type { InstagramCredentials } from "./credentials";
import { maybeReplyToInstagramComment } from "./publications";
import { replyToInstagramComment } from "./send";
import { instagramAutomationsEnabled, instagramConnectionKey, type InstagramRule } from "./automation-store";

const hour = 3_600_000;
type Event = { id: string; kind: "comment" | "direct"; person_id: string; person_name: string | null };
type FunnelResult = { lead: string | null; status: string };

function providerFailure(error: unknown) {
  if (error instanceof InstagramMessageTooLong) {
    return { status: "failed", detail: "A mensagem passou de 1.000 bytes depois de preencher as variáveis." };
  }
  if (!(error instanceof MetaApiError) || error.status === 0 || error.status >= 500) {
    return { status: "uncertain", detail: "O provedor não confirmou o envio. Confira no Instagram antes de reenviar." };
  }
  return { status: "failed", detail: `O provedor recusou a ação (HTTP ${error.status}). Confira as permissões da conta e a janela do Instagram.` };
}

class InstagramMessageTooLong extends Error {}

function personalize(template: string, context: Parameters<typeof renderInstagramAutomationMessage>[1]) {
  const result = renderInstagramAutomationMessage(template, context);
  if (new TextEncoder().encode(result).length > 1000) throw new InstagramMessageTooLong();
  return result;
}

async function runFunnel(org: string, event: Event, rule: InstagramRule, at: Date): Promise<FunnelResult> {
  const settings = rule.settings;
  const continuation = event.kind === "direct";
  const target = continuation ? settings.continuation!.toStageId : settings.entryStageId;
  const source = continuation ? settings.entryStageId : settings.fromStageId;
  const sql = getSql();
  const [stage] = await sql`select 1 from pipeline_stage where organization_id=${org}
    and id=${target} and funnel_id=${settings.funnelId} and kind='open'`;
  if (!stage) return { lead: null, status: "stage_missing" };

  const { contact } = await getOrCreateContactByIdentity(org, {
    identity: IG_PREFIX + event.person_id, channel: "instagram", phone: null, waUserId: null, profileName: event.person_name,
  });
  const [lead] = await sql<{ id: string; stage_id: string; removed: boolean }[]>`select id,stage_id,(removed_from_funnel_at is not null) removed
    from lead where organization_id=${org} and contact_id=${contact.id}`;
  if (!lead) {
    if (continuation) return { lead: null, status: "stage_skipped" };
    const added = await getDb().transaction(tx => createLeadForContact({ organizationId: org, contactId: contact.id, stageId: target, at }, tx));
    if (!added) return { lead: null, status: "stage_skipped" };
    publish(org, { type: "pipeline.updated", data: {} });
    return { lead: added.id, status: "created" };
  }
  if (lead.removed || (lead.stage_id !== target && lead.stage_id !== source)) return { lead: lead.id, status: "stage_skipped" };
  if (lead.stage_id === target) return { lead: lead.id, status: "already_there" };
  const result = await moveLeadToStage({
    organizationId: org, leadId: lead.id, toStageId: target, expectedStageId: lead.stage_id,
    transfer: true, source: "sistema", occurredAt: at,
    guard: async tx => {
      const rows = await tx.execute<{ eligible: boolean }>(query`select true eligible
        from pipeline_stage where organization_id=${org} and id=${target} and funnel_id=${settings.funnelId} and kind='open'`);
      return rows.length > 0;
    },
  });
  if (result.ok && result.changed) publish(org, { type: "pipeline.updated", data: {} });
  return { lead: lead.id, status: result.ok ? "moved" : "stage_skipped" };
}

async function claim(org: string, event: Event, rule: InstagramRule) {
  return getSql().begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${org + ":" + rule.id + ":" + event.person_id},0))`;
    const [row] = await tx`update instagram_automation_event e
      set automation_id=${rule.id}::uuid,state='processing',started_at=now()
      where e.organization_id=${org} and e.id=${event.id}::uuid and e.state='observed' and e.comment_deleted_at is null
        and (e.comment_delete_started_at is null or e.comment_delete_started_at<now()-interval '2 minutes')
        and exists(select 1 from instagram_automation r join settings_module m
          on m.organization_id=r.organization_id and m.module='instagram_automations'
          where r.id=${rule.id}::uuid and r.organization_id=e.organization_id and r.connection_key=e.connection_key
            and r.active_since <= e.received_at and r.settings=${JSON.stringify(rule.settings)}::text::jsonb)
        and not exists(select 1 from instagram_automation_event prev where prev.organization_id=e.organization_id
          and prev.connection_key=e.connection_key and prev.automation_id=${rule.id}::uuid and prev.person_id=e.person_id and prev.kind=e.kind
          and (prev.repeat_reset_at is null or prev.repeat_reset_at>e.received_at)
          and (e.kind='direct' or ${rule.settings.repeat ?? "once"}='once' or prev.state='processing'
            or prev.started_at > now()-make_interval(hours=>${rule.settings.repeat === "day" ? 24 : 1})))
      returning e.id`;
    return Boolean(row);
  });
}

async function recordFunnel(org: string, event: Event, rule: InstagramRule, at: Date) {
  const result = await runFunnel(org, event, rule, at);
  await getSql()`update instagram_automation_event set lead_id=${result.lead},funnel_result=${result.status}
    where id=${event.id}::uuid and organization_id=${org}`;
  return result;
}

async function complete(org: string, event: Event, state: "completed" | "failed", detail?: string) {
  await getSql()`update instagram_automation_event set state=${state},detail=${detail ?? null}
    where id=${event.id}::uuid and organization_id=${org}`;
}

export async function processInstagramComment(credentials: InstagramCredentials, input: InstagramComment) {
  const org = credentials.organizationId;
  if (credentials.status !== "connected" || !await instagramAutomationsEnabled(org)) return;
  const account = instagramConnectionKey(credentials);
  const sql = getSql();
  const [inserted] = await sql<Event[]>`insert into instagram_automation_event
    (organization_id,connection_key,kind,external_id,post_id,person_id,person_name,person_full_name,person_username,person_photo_url,text,received_at)
    values(${org},${account},'comment',${input.id},${input.postId},${input.personId},${input.name},${input.fullName ?? null},${input.username ?? null},${input.photoUrl ?? null},${input.text},${input.at.toISOString()}::timestamptz)
    on conflict (organization_id,connection_key,kind,external_id) do update set
      person_id=excluded.person_id,person_name=coalesce(excluded.person_name,instagram_automation_event.person_name),
      person_username=coalesce(excluded.person_username,instagram_automation_event.person_username),
      person_full_name=coalesce(excluded.person_full_name,instagram_automation_event.person_full_name),
      person_photo_url=coalesce(excluded.person_photo_url,instagram_automation_event.person_photo_url),
      received_at=excluded.received_at
    where instagram_automation_event.state='observed' and instagram_automation_event.comment_deleted_at is null
    returning id,kind,person_id,person_name`;
  const [event] = inserted ? [inserted] : await sql<Event[]>`select id,kind,person_id,person_name from instagram_automation_event
    where organization_id=${org} and connection_key=${account} and kind='comment' and external_id=${input.id} and state='observed'`;
  if (!event || !input.eligible || Date.now() - input.at.getTime() > 7 * 24 * hour || input.at.getTime() > Date.now() + 5 * 60_000) return;
  const options = await sql<InstagramRule[]>`select id,name,post_id,connection_key,settings,active_since::text from instagram_automation
    where organization_id=${org} and connection_key=${account} and active_since<=${input.at.toISOString()}::timestamptz
      and (post_id=${input.postId} or post_id is null)
    order by (post_id is not null) desc,active_since,id`;
  const rule = options.find(r => matchesInstagramKeyword(input.text, r.settings.keywords, r.settings.match));
  if (!rule) {
    await maybeReplyToInstagramComment(credentials, event.id, input.postId, input.text, input.at);
    return;
  }
  if (!await claim(org, event, rule)) return;

  try {
    const reply = { credentials, postId: input.postId, commentId: input.id };
    const context = { fullName: input.fullName, username: input.username, account: credentials.username, automation: rule.name };
    let recipient = event.person_id;
    let privateFailure: unknown;
    try {
      const sent = await replyToInstagramComment({ ...reply, private: true, text: personalize(rule.settings.privateText, context) });
      const resolved = (sent as { recipient_id?: unknown } | null)?.recipient_id;
      if (typeof resolved === "string" && resolved.length > 0 && resolved.length <= 160) recipient = resolved;
      await sql`update instagram_automation_event set direct_sent_at=now(),direct_recipient_id=${recipient}
        where id=${event.id}::uuid and organization_id=${org}`;
    } catch (error) {
      privateFailure = error;
    }
    await recordFunnel(org, { ...event, person_id: recipient }, rule, input.at);
    if (privateFailure) {
      await complete(org, event, "failed", providerFailure(privateFailure).detail);
      return;
    }
    if (rule.settings.publicText) {
      const [reserved] = await sql`update instagram_automation_event set public_status='sending'
        where id=${event.id}::uuid and organization_id=${org} and public_status is null returning id`;
      if (reserved) {
        try {
          const text = personalize(rule.settings.publicText, context);
          await replyToInstagramComment({ ...reply, private: false, text });
          await sql`update instagram_automation_event set public_status='sent',public_reply_text=${text} where id=${event.id}::uuid and organization_id=${org}`;
        } catch (error) {
          const failure = providerFailure(error);
          await sql`update instagram_automation_event set public_status=${failure.status} where id=${event.id}::uuid and organization_id=${org}`;
          await complete(org, event, "failed", failure.detail);
          return;
        }
      }
    }
    await complete(org, event, "completed");
  } catch (error) {
    await complete(org, event, "failed", providerFailure(error).detail);
  }
}

export async function continueInstagramAutomation(credentials: InstagramCredentials, input: {
  id: string; personId: string; name: string | null; username?: string | null; text: string; at: Date;
}, send: (text: string) => Promise<unknown>) {
  const org = credentials.organizationId;
  if (credentials.status !== "connected" || Date.now() - input.at.getTime() >= 24 * hour || !await instagramAutomationsEnabled(org)) return false;
  const account = instagramConnectionKey(credentials);
  const sql = getSql();
  const [previous] = await sql`select state from instagram_automation_event
    where organization_id=${org} and connection_key=${account} and kind='direct' and external_id=${input.id}`;
  if (previous && previous.state !== "observed") return true;
  const rules = await sql<(InstagramRule & { person_full_name: string | null; person_username: string | null })[]>`
    select r.id,r.name,r.post_id,r.connection_key,r.settings,r.active_since::text,c.person_full_name,c.person_username
    from instagram_automation r join instagram_automation_event c
      on c.organization_id=r.organization_id and c.automation_id=r.id
    where r.organization_id=${org} and r.connection_key=${account} and c.kind='comment'
      and c.direct_recipient_id=${input.personId} and c.direct_sent_at<=${input.at.toISOString()}::timestamptz
      and r.active_since<=${input.at.toISOString()}::timestamptz and r.settings->'continuation'<>'null'::jsonb
    order by c.direct_sent_at desc,r.id`;
  const rule = rules.find(r => matchesInstagramKeyword(input.text, r.settings.continuation!.keywords, r.settings.match));
  if (!rule) return false;
  const [inserted] = await sql<Event[]>`insert into instagram_automation_event
    (organization_id,connection_key,kind,external_id,post_id,person_id,person_name,text,received_at)
    values(${org},${account},'direct',${input.id},${rule.post_id},${input.personId},${input.name},${input.text},${input.at.toISOString()}::timestamptz)
    on conflict (organization_id,connection_key,kind,external_id) do nothing returning id,kind,person_id,person_name`;
  const [event] = inserted ? [inserted] : await sql<Event[]>`select id,kind,person_id,person_name from instagram_automation_event
    where organization_id=${org} and connection_key=${account} and kind='direct' and external_id=${input.id} and state='observed'`;
  if (!event || !await claim(org, event, rule)) return false;
  try {
    const funnel = await recordFunnel(org, event, rule, input.at);
    if (funnel.status !== "moved") {
      await complete(org, event, "completed");
      return false;
    }
    const text = rule.settings.continuation?.text;
    if (text) {
      await send(personalize(text, {
        fullName: input.name ?? rule.person_full_name,
        username: input.username ?? rule.person_username,
        account: credentials.username,
        automation: rule.name,
      }));
      await sql`update instagram_automation_event set direct_sent_at=now() where id=${event.id}::uuid and organization_id=${org}`;
    }
    await complete(org, event, "completed");
  } catch (error) {
    await complete(org, event, "failed", providerFailure(error).detail);
  }
  return true;
}

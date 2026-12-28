import { matchingPostRule } from "./post-scope";
import { tracked, runSequence, type Activation } from "./sequence";
import { sql as query } from "drizzle-orm";
import { humanIntent } from "@/lib/agent-handoff";
import { getDb, getSql } from "@/lib/db";
import { type InstagramButtons, instagramKeyword, matchesInstagramKeyword, renderInstagramAutomationMessage } from "@/lib/instagram-automations";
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
    from lead where is_primary and organization_id=${org} and contact_id=${contact.id}`;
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

async function claim(org: string, event: Event, rule: InstagramRule, action: "buttons" | "human" | null = null) {
  return getSql().begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${org + ":" + rule.id + ":" + event.person_id},0))`;
    const [row] = await tx`update instagram_automation_event e
      set automation_id=${rule.id}::uuid,state='processing',started_at=now(),funnel_result=${action}
      where e.organization_id=${org} and e.id=${event.id}::uuid and e.state='observed' and e.comment_deleted_at is null
        and (e.comment_delete_started_at is null or e.comment_delete_started_at<now()-interval '2 minutes')
        and exists(select 1 from instagram_automation r join settings_module m
          on m.organization_id=r.organization_id and m.module='instagram_automations'
          where r.id=${rule.id}::uuid and r.organization_id=e.organization_id and r.connection_key=e.connection_key
            and r.active_since <= e.received_at and r.settings=${JSON.stringify(rule.settings)}::text::jsonb)
        and not exists(select 1 from instagram_automation_event prev where prev.organization_id=e.organization_id
          and prev.connection_key=e.connection_key and prev.automation_id=${rule.id}::uuid and prev.person_id=e.person_id and prev.kind=e.kind
          and (case when ${action}::text is null then coalesce(prev.funnel_result,'') not in ('buttons','human')
            else prev.funnel_result=${action} end)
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

export async function processInstagramComment(credentials: InstagramCredentials, input: InstagramComment, replayRuleId?:string) {
  const org = credentials.organizationId;
  if (credentials.status !== "connected" || !await instagramAutomationsEnabled(org)) return;
  const account = instagramConnectionKey(credentials);
  const sql = getSql();
  const [inserted] = await sql<Event[]>`insert into instagram_automation_event
    (organization_id,connection_key,kind,external_id,post_id,person_id,person_name,person_full_name,person_username,person_photo_url,text,received_at,replay_eligible)
    values(${org},${account},'comment',${input.id},${input.postId},${input.personId},${input.name},${input.fullName ?? null},${input.username ?? null},${input.photoUrl ?? null},${input.text},${input.at.toISOString()}::timestamptz,${input.eligible})
    on conflict (organization_id,connection_key,kind,external_id) do update set
      person_id=excluded.person_id,person_name=coalesce(excluded.person_name,instagram_automation_event.person_name),
      person_username=coalesce(excluded.person_username,instagram_automation_event.person_username),
      person_full_name=coalesce(excluded.person_full_name,instagram_automation_event.person_full_name),
      person_photo_url=coalesce(excluded.person_photo_url,instagram_automation_event.person_photo_url),
      received_at=excluded.received_at,replay_eligible=excluded.replay_eligible
    where instagram_automation_event.state='observed' and instagram_automation_event.comment_deleted_at is null
    returning id,kind,person_id,person_name`;
  const [event] = inserted ? [inserted] : await sql<Event[]>`select id,kind,person_id,person_name from instagram_automation_event
    where organization_id=${org} and connection_key=${account} and kind='comment' and external_id=${input.id} and state='observed'`;
  if (!event || !input.eligible || Date.now() - input.at.getTime() > 7 * 24 * hour || input.at.getTime() > Date.now() + 5 * 60_000) return;
  const options = await sql<InstagramRule[]>`select id,name,post_id,connection_key,settings,active_since::text from instagram_automation
    where organization_id=${org} and connection_key=${account} and active_since<=${input.at.toISOString()}::timestamptz
      and (post_id=${input.postId} or post_id is null or settings->'postIds' ? ${input.postId}::text)
    order by (post_id is not null) desc,(settings ? 'futureOnly') desc,active_since,id`;
  const rule = await matchingPostRule(options,input.text,credentials,input.postId);
  if (replayRuleId && rule?.id!==replayRuleId) return;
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
      const privateText = personalize(rule.settings.privateText, context);
      const buttons = rule.settings.buttonMode === "immediate" ? await tracked(org,rule.id,event.id,rule.settings.buttons) : undefined;
      const sent = await replyToInstagramComment({ ...reply, private: true, text: privateText, ...(buttons?.length ? { buttons } : {}) });
      const resolved = (sent as { recipient_id?: unknown } | null)?.recipient_id;
      if (typeof resolved === "string" && resolved.length > 0 && resolved.length <= 160) recipient = resolved;
      await sql`update instagram_automation_event set direct_sent_at=now(),private_reply_text=${privateText},direct_recipient_id=${recipient}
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
          const variants = [rule.settings.publicText, ...(rule.settings.publicVariants ?? [])];
          // Stable across webhook redeliveries, without a counter per automation.
          const text = personalize(variants[parseInt(event.id.slice(0, 8), 16) % variants.length] ?? rule.settings.publicText, context);
          await replyToInstagramComment({ ...reply, private: false, text });
          await sql`update instagram_automation_event set public_status='sent',public_replied_at=now(),public_reply_origin='automation',public_reply_text=${text} where id=${event.id}::uuid and organization_id=${org}`;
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
}, send: (text: string, buttons?: InstagramButtons) => Promise<unknown>, handoff?: () => Promise<void>, conversationId?:string) {
  const org = credentials.organizationId;
  if (credentials.status !== "connected" || !Number.isFinite(input.at.getTime()) || input.at.getTime() > Date.now() + 5 * 60_000 || Date.now() - input.at.getTime() >= 24 * hour || !await instagramAutomationsEnabled(org)) return false;
  const account = instagramConnectionKey(credentials);
  const sql = getSql();
  const [previous] = await sql`select state from instagram_automation_event
    where organization_id=${org} and connection_key=${account} and kind='direct' and external_id=${input.id}`;
  if (previous && previous.state !== "observed") return true;
  const rules = await sql<Activation[]>`
    select r.id,r.name,c.post_id,r.connection_key,r.settings,r.active_since::text,c.id comment_id,c.flow_cursor,c.flow_busy,c.person_full_name,c.person_username,
      c.direct_sent_at>=now()-interval '7 days' within_window,
      exists(select 1 from instagram_automation_event d where d.organization_id=c.organization_id
        and d.connection_key=c.connection_key and d.automation_id=r.id and d.kind='direct' and d.person_id=c.direct_recipient_id
        and d.direct_sent_at>=c.direct_sent_at and d.direct_sent_at<=${input.at.toISOString()}::timestamptz
        and d.funnel_result in ('buttons','moved')) sent_buttons
    from instagram_automation r join instagram_automation_event c
      on c.organization_id=r.organization_id and c.automation_id=r.id
    where r.organization_id=${org} and r.connection_key=${account} and c.kind='comment'
      and c.direct_recipient_id=${input.personId} and c.direct_sent_at<=${input.at.toISOString()}::timestamptz
      and r.active_since<=c.received_at and c.repeat_reset_at is null and c.comment_deleted_at is null
    order by c.direct_sent_at desc,r.id`;
  const recent = rules[0];
  if (!recent) return false;
  if(recent.settings.steps?.length)return runSequence(org,recent,input,{
    send,handoff,conversationId,
    personalize:template=>personalize(template,{fullName:input.name??recent.person_full_name,username:input.username??recent.person_username,account:credentials.username,automation:recent.name}),
    move:async (from,to,eventId)=>{
      const outcome=await recordFunnel(org,{id:eventId,person_id:input.personId,person_name:input.name,kind:"direct"},
       {...recent,settings:{...recent.settings,entryStageId:from,continuation:{toStageId:to,keywords:[],text:null}}},input.at);
      return outcome.status==="moved"||outcome.status==="already_there";
    }
  });
  const buttons = recent.within_window && recent.settings.buttonMode !== "immediate" ? recent.settings.buttons : undefined;
  const selected = recent.sent_buttons && buttons?.find(button => instagramKeyword(button.label) === instagramKeyword(input.text));
  const wantsHuman = (selected && selected.type === "human") || humanIntent(input.text) === "request";
  if (wantsHuman && (!handoff || !recent.within_window)) return false;
  const human = wantsHuman && handoff;
  const continuation = rules.find(r => r.settings.continuation && matchesInstagramKeyword(input.text, r.settings.continuation.keywords, r.settings.match));
  const offer = buttons?.length && !recent.sent_buttons && !recent.settings.continuation &&
    !/^(nao|pare|parar|sair|cancelar|stop|remover|descadastrar)($| )/.test(instagramKeyword(input.text));
  const rule = human || offer ? recent : continuation;
  if (!rule) return false;
  const [inserted] = await sql<Event[]>`insert into instagram_automation_event
    (organization_id,connection_key,kind,external_id,post_id,person_id,person_name,text,received_at)
    values(${org},${account},'direct',${input.id},${rule.post_id},${input.personId},${input.name},${input.text},${input.at.toISOString()}::timestamptz)
    on conflict (organization_id,connection_key,kind,external_id) do nothing returning id,kind,person_id,person_name`;
  const [event] = inserted ? [inserted] : await sql<Event[]>`select id,kind,person_id,person_name from instagram_automation_event
    where organization_id=${org} and connection_key=${account} and kind='direct' and external_id=${input.id} and state='observed'`;
  if (!event) return true;
  if (!await claim(org, event, rule, human ? "human" : offer ? "buttons" : null)) {
    // A concurrent delivery of this event was already claimed. Do not also
    // dispatch it to the general AI agent.
    const [claimed] = await sql`select 1 from instagram_automation_event where id=${event.id}::uuid
      and organization_id=${org} and state<>'observed'`;
    return Boolean(claimed);
  }
  try {
    if (human) {
      await human();
      await complete(org, event, "completed");
      return true;
    }
    if (!offer && (await recordFunnel(org, event, rule, input.at)).status !== "moved") {
      await complete(org, event, "completed");
      return false;
    }
    const attach = rule === recent && !rule.sent_buttons && buttons?.length ? buttons : undefined;
    const text = rule.settings.continuation?.text || (attach ? rule.settings.buttonText || "Escolha uma opção abaixo." : null);
    if (text) {
      const message = personalize(text, {
        fullName: input.name ?? rule.person_full_name,
        username: input.username ?? rule.person_username,
        account: credentials.username,
        automation: rule.name,
      });
      if (attach) await send(message, await tracked(org,rule.id,event.id,attach));
      else await send(message);
      await sql`update instagram_automation_event set direct_sent_at=now(),private_reply_text=${message} where id=${event.id}::uuid and organization_id=${org}`;
    }
    await complete(org, event, "completed");
  } catch (error) {
    await complete(org, event, "failed", providerFailure(error).detail);
  }
  return true;
}

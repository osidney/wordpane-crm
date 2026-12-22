import { isUazGroup } from "@/lib/uaz-account";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import type { SessionContext } from "@/lib/auth/session";
import { automaticFeedback, defaultFeedbackSettings, feedbackSettingsSchema, parseFeedbackOption } from "@/lib/support-feedback";
import { nativeVisibility } from "@/server/access/scope";

type FeedbackAvailability = "queued" | "cooldown" | "no_reply" | "disabled" | "unsupported";

export async function feedbackSettings(org: string) {
  const [row] = await getSql()`select s.config::text as config from settings_module m
    left join support_feedback_settings s on s.organization_id=m.organization_id
    where m.organization_id=${org} and m.module='feedback'`;
  if (!row) return null;
  return feedbackSettingsSchema.safeParse(row.config ? JSON.parse(String(row.config)) : null).data ?? defaultFeedbackSettings;
}

export async function feedbackConnections(org: string) {
  const accounts = await getSql()<{id:string;name:string}[]>`select 'whatsapp:' || account_key as id,instance_name as name
    from uazapi_credentials where organization_id=${org} and active order by instance_name`;
  return accounts.some(account=>account.id === "whatsapp:principal") ? accounts :
    [{id:"whatsapp:principal",name:"WhatsApp principal"}, ...accounts];
}

export async function closeForFeedback(session: SessionContext, conversationId: string, archived: boolean, requestFeedback: boolean) {
  const pg = getSql();
  const org = session.organizationId;
  return pg.begin(async tx => {
    const [chat] = await tx`select c.id,c.archived,c.channel,c.is_test,c.feedback_closed_at,co.wa_identity,
        crm_contact_connection(co.channel,co.wa_identity) as connection_key
      from conversation c join contact co on co.id=c.contact_id and co.organization_id=c.organization_id
      where c.id=${conversationId} and c.organization_id=${org} ${nativeVisibility(pg,session,"c")} for update of c`;
    if (!chat) return null;
    let feedback: FeedbackAvailability | undefined;
    if (chat.archived === archived) return {id:conversationId,feedback};
    if (!archived) {
      await tx`update conversation set archived=false,updated_at=now() where id=${conversationId} and organization_id=${org}`;
      await tx`update support_feedback set state='cancelled' where organization_id=${org} and conversation_id=${conversationId} and state='pending'`;
      return {id:conversationId,feedback};
    }

    const [module] = await tx`select s.config::text as config from settings_module ins
      left join support_feedback_settings s on s.organization_id=ins.organization_id
      where ins.organization_id=${org} and ins.module='feedback'`;
    const config = feedbackSettingsSchema.safeParse(module?.config ? JSON.parse(String(module.config)) : null).data ?? defaultFeedbackSettings;
    const closedAt = new Date().toISOString();
    const previousClose = chat.feedback_closed_at ? new Date(chat.feedback_closed_at).toISOString() : null;
    await tx`update conversation set archived=true,updated_at=${closedAt}::text::timestamptz,feedback_closed_at=${closedAt}::text::timestamptz
      where id=${conversationId} and organization_id=${org}`;

    if (isUazGroup(chat.wa_identity)) await tx`delete from conversation_return where organization_id=${org} and conversation_id=${conversationId}`;
    if (!requestFeedback) return {id:conversationId,feedback};
    if (!module) return {id:conversationId,feedback:"disabled" as const};
    if (chat.channel !== "whatsapp" || isUazGroup(chat.wa_identity) || !chat.connection_key || chat.is_test) return {id:conversationId,feedback:"unsupported" as const};
    const [recent] = await tx`select 1 from support_feedback where organization_id=${org} and conversation_id=${conversationId}
      and closed_at > ${closedAt}::text::timestamptz - ${config.cooldownHours} * interval '1 hour'
      and state in ('pending','sending','sent','uncertain') limit 1`;
    if (recent) return {id:conversationId,feedback:"cooldown" as const};

    const [activity] = await tx`select
      bool_or(m.ai_generated or m.origin='ai') as ai,
      bool_or(m.feedback_operator_id is not null or m.origin='manual') as human,
      (array_agg(m.feedback_operator_id order by m.created_at desc,m.id desc)
        filter (where m.feedback_operator_id is not null))[1] as operator
      from message m where m.organization_id=${org} and m.conversation_id=${conversationId}
        and m.direction='out' and m.status<>'failed' and m.type<>'feedback_invite'
        and m.created_at <= ${closedAt}::text::timestamp
        and (${previousClose}::text::timestamptz is null or m.created_at > ${previousClose}::text::timestamptz)`;
    if (!activity?.ai && !activity?.human) return {id:conversationId,feedback:"no_reply" as const};
    const kind = activity.ai ? activity.human ? "mixed" : "ai" : "human";
    const delay = automaticFeedback(config, chat.connection_key) ? config.delayMinutes : 0;
    const [operator] = activity.operator ? await tx`select m.id,u.name from member m join "user" u on u.id=m.user_id
      where m.id=${activity.operator} and m.organization_id=${org}` : [];
    await tx`insert into support_feedback
      (id,organization_id,conversation_id,operator_id,operator_name,requested_by,connection_key,kind,closed_at,send_at,expires_at)
      values(${randomUUID()},${org},${conversationId},${operator?.id ?? null},${operator?.name ?? null},${session.userId},
        ${chat.connection_key},${kind},${closedAt}::text::timestamptz,${closedAt}::text::timestamptz + ${delay} * interval '1 minute',
        ${closedAt}::text::timestamptz + interval '7 days')`;
    return {id:conversationId,feedback:"queued" as const};
  });
}

function signature(id: string) {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET).update("support-feedback:" + id).digest("base64url");
}
export function feedbackLink(id: string) {
  return new URL("/avaliar/" + id + "." + signature(id), getEnv().APP_BASE_URL).toString();
}
function feedbackTokenId(token: string) {
  const match = /^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.([\w-]{43})$/.exec(token);
  if (!match?.[1] || !match[2]) return null;
  return timingSafeEqual(Buffer.from(match[2]),Buffer.from(signature(match[1]))) ? match[1] : null;
}

export async function publicFeedback(token: string) {
  const id = feedbackTokenId(token);
  if (!id) return null;
  const [row] = await getSql()<{organizationId:string;score:number|null;comment:string|null}[]>`
    select organization_id as "organizationId",score,comment from support_feedback
    where id=${id} and expires_at>now() and state in ('sending','sent','uncertain')`;
  return row ?? null;
}

export async function savePublicFeedback(token: string, score: number | undefined, comment: string | null) {
  const id = feedbackTokenId(token);
  if (!id) return false;
  const [saved] = await getSql()`update support_feedback set
    score=coalesce(score,${score ?? null}), rated_at=coalesce(rated_at,now()),
    comment=coalesce(comment,${comment}), sent_at=coalesce(sent_at,now()), state='sent'
    where id=${id} and state in ('sending','sent','uncertain') and expires_at>now()
      and (score is not null or ${score ?? null}::int is not null)
    returning id`;
  return Boolean(saved);
}

export async function recordFeedbackReply(org: string, chat: string, value: string | undefined) {
  const choice = parseFeedbackOption(value);
  if (!choice) return false;
  await getSql()`update support_feedback set score=${choice.score},rated_at=now(),sent_at=coalesce(sent_at,now()),state='sent'
    where id=${choice.id} and organization_id=${org} and conversation_id=${chat}
      and score is null and expires_at>now() and state in ('sending','sent','uncertain')`;
  return true;
}

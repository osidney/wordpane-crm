import { getSql } from "@/lib/db";
import { z } from "zod";
import { IG_PREFIX } from "@/server/inbox/identity";

const pageSize = 15;

type View = "comentarios" | "resultados";
export type InstagramResultsQuery = {
  view: View;
  page: number;
  query: string;
  rule: string;
  days: 7 | 30 | 90;
  engagement: "todos" | "responderam" | "sem-resposta";
  post: string;
  publicReply: "todos" | "pendentes" | "respondidos";
};

export function instagramResultsQuery(view: View, params: Record<string, string | string[] | undefined>): InstagramResultsQuery {
  function first(name: string) {
    const value = params[name];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  }
  const rule = first("automacao");
  const days = first("periodo");
  const engagement = first("engajamento");
  const publicReply = first("respostas");
  const post = first("post");
  return {
    view,
    page: Math.min(1000, Math.max(1, Math.floor(Number(first("pagina")) || 1))),
    query: first("busca").trim().slice(0, 100),
    rule: z.uuid().safeParse(rule).success ? rule : "",
    days: days === "7" ? 7 : days === "90" ? 90 : 30,
    post: /^\d{1,40}$/u.test(post) ? post : "",
    publicReply: publicReply === "pendentes" || publicReply === "respondidos" ? publicReply : "todos",
    engagement: engagement === "responderam" || engagement === "sem-resposta" ? engagement : "todos",
  };
}

export function instagramEventDate(value: Date | string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export type InstagramActivity = {
  id: string; kind: "comment" | "direct"; state: string;
  post_id: string | null; person_name: string | null; text: string;
  person_username: string | null; person_photo_url: string | null; contact_id: string | null; public_reply_text: string | null;
  comment_parent_id: string | null; comment_can_reply: boolean;
  comment_thread: { author: string | null; text: string; owner: boolean }[];
  received_at: string; lead_id: string | null; funnel_result: string | null; direct_sent_at: string | null;
  public_status: string | null; detail: string | null; rule_name: string | null; connection_key: string; stale: boolean;
  conversation_id: string | null; last_inbound_at: string | null; continuation_sent: boolean; continuation_moved: boolean; incoming_count: number; reply_at: string | null; reply_text: string | null;
};
type KeyMetrics = { matched: number; contacted: number; replied: number; incoming: number; public_replies: number; opportunities: number; moved: number; automatic_dms: number; errors: number };
type RuleMetrics = KeyMetrics & { id: string; name: string };

export async function getInstagramResults(org: string, input: InstagramResultsQuery) {
  const sql = getSql();
  const cohort = sql`e.organization_id=${org} and e.kind='comment'
    and (${input.view}='comentarios' or (e.automation_id is not null and e.received_at>=now()-make_interval(days=>${input.days}::int)))
    and (${input.view}<>'comentarios' or (e.comment_deleted_at is null and (${input.post}='' or e.post_id=${input.post})))
    and (${input.view}<>'comentarios' or ${input.publicReply}='todos'
      or (${input.publicReply}='respondidos' and e.public_status='sent')
      or (${input.publicReply}='pendentes' and e.state<>'processing' and (e.public_status is null or e.public_status='failed')))
    and (${input.rule}='' or e.automation_id=nullif(${input.rule},'')::uuid)`;
  // A reply belongs to the most recent automated first DM on this connection.
  // Bound the attribution window and use the stored Inbox messages, including replies that match no keyword.
  const engagement = sql`
    select e.id,e.kind,e.state,e.post_id,coalesce(e.person_name,c.name) person_name,e.text,e.received_at::text,
      e.lead_id,e.funnel_result,e.direct_sent_at::text,e.public_status,e.detail,e.connection_key,e.automation_id,
      e.person_username,e.person_photo_url,e.public_reply_text,e.comment_parent_id,e.comment_can_reply,e.comment_thread,c.id contact_id,
      r.name rule_name,e.direct_recipient_id,
      coalesce(e.started_at < now() - interval '2 minutes',false) stale,
      cv.id conversation_id,(cv.last_inbound_at at time zone 'UTC')::text last_inbound_at,
      coalesce(continuation.sent,false) continuation_sent,coalesce(continuation.moved,false) continuation_moved,
      coalesce(replies.total,0)::int incoming_count,(replies.latest at time zone 'UTC')::text reply_at,replies.text reply_text
    from instagram_automation_event e
    left join instagram_automation r on r.id=e.automation_id and r.organization_id=e.organization_id
    left join contact c on c.organization_id=e.organization_id and c.channel='instagram'
      and c.wa_identity=${IG_PREFIX}||coalesce(e.direct_recipient_id,case when ${input.view}='comentarios' then e.person_id end)
    left join conversation cv on cv.contact_id=c.id and cv.organization_id=e.organization_id and cv.channel='instagram' and not cv.is_test
    left join lateral (
      select next.direct_sent_at end_at from instagram_automation_event next
      where next.organization_id=e.organization_id and next.connection_key=e.connection_key and next.kind='comment'
        and next.direct_recipient_id=e.direct_recipient_id and next.direct_sent_at>e.direct_sent_at
      order by next.direct_sent_at limit 1
    ) next on cv.id is not null
    left join lateral (
      select count(*) total,max(coalesce(m.wa_timestamp,m.created_at)) latest,
        (array_agg(m.text order by coalesce(m.wa_timestamp,m.created_at) desc,m.id desc))[1] text
      from message m where m.organization_id=e.organization_id and m.conversation_id=cv.id and m.direction='in'
        and coalesce(m.wa_timestamp,m.created_at)>=(e.direct_sent_at at time zone 'UTC')
        and coalesce(m.wa_timestamp,m.created_at)<(least(e.direct_sent_at+interval '7 days',next.end_at) at time zone 'UTC')
    ) replies on cv.id is not null and e.direct_sent_at is not null
    left join lateral (
      select d.direct_sent_at is not null sent,d.funnel_result='moved' moved
      from instagram_automation_event d where d.organization_id=e.organization_id and d.connection_key=e.connection_key
        and d.automation_id=e.automation_id and d.kind='direct' and d.person_id=e.direct_recipient_id
        and d.received_at>=e.direct_sent_at and d.received_at<least(e.direct_sent_at+interval '7 days',next.end_at)
      limit 1
    ) continuation on e.direct_sent_at is not null and coalesce(replies.total,0)>0
    where ${cohort}`;
  const search = sql`(${input.query}='' or position(lower(${input.query}::text)
    in lower(concat_ws(' ',person_name,person_username,text,post_id,rule_name,reply_text,public_reply_text)))>0)`;
  const entries = await sql<InstagramActivity[]>`with activity as (${engagement})
    select * from activity where ${search}
      and (${input.engagement}='todos'
        or (${input.engagement}='responderam' and incoming_count>0)
        or (${input.engagement}='sem-resposta' and direct_sent_at is not null and incoming_count=0))
    order by received_at::timestamptz desc,id desc limit ${pageSize + 1} offset ${(input.page - 1) * pageSize}`;

  if (input.view === "comentarios") return { entries, pageSize, totals: null, byRule: [] };

  const measures = sql`count(*)::int matched,
       count(distinct (connection_key,direct_recipient_id)) filter(where direct_sent_at is not null)::int contacted,
       count(distinct (connection_key,direct_recipient_id)) filter(where incoming_count>0)::int replied,
       coalesce(sum(incoming_count),0)::int incoming,
       count(*) filter(where public_status='sent')::int public_replies,
       count(*) filter(where funnel_result='created')::int opportunities,
       (count(*) filter(where funnel_result='moved') + count(*) filter(where continuation_moved))::int moved,
       (count(*) filter(where direct_sent_at is not null) + count(*) filter(where continuation_sent))::int automatic_dms,
       count(*) filter(where state='failed' or (state='processing' and stale))::int errors`;
  const rows = await sql<(RuleMetrics & { overall: boolean })[]>`
    with activity as (${engagement})
    select automation_id id,max(rule_name) name,grouping(automation_id)=1 overall,${measures}
    from activity group by grouping sets ((),(automation_id))
    order by overall desc,matched desc,id limit 31`;
  return { entries, pageSize, totals: rows.find(row => row.overall) ?? null, byRule: rows.filter(row => !row.overall) };
}

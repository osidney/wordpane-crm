import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { nativeVisibility } from "@/server/access/scope";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import {
  interest,
  forecast,
  heatNames,
  objections,
  type Evidence,
  type SalesDetail,
} from "@/lib/agent-sales";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz, addDaysISO } from "@/lib/time/slots";

const id = z.string().min(1).max(256);
const base = { conversation: id, revision: z.int().nonnegative() };
const form = z.discriminatedUnion("op", [
  z.strictObject({
    ...base,
    op: z.literal("heat"),
    value: z.enum(heatNames),
    text: z.string().trim().min(3).max(400),
  }),
  z.strictObject({
    ...base,
    op: z.literal("objection"),
    message: id,
    value: z.enum(objections),
    decision: z.enum(["draft", "accepted", "rejected"]),
    text: z.string().trim().min(1).max(800),
  }),
]);
const denied = () =>
  apiError(403, "access", "Acesso restrito à gestão comercial.");
const authorized = (s: SessionContext, write = false) =>
  s.role === "owner" &&
  canUseModule(s, "pipeline", write) &&
  canUseModule(s, "inbox");
async function findLead(s: SessionContext, conversation: string) {
  const pg = getSql();
  const [lead] =
    await pg`select l.id,l.stage_id from lead l join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
 join contact p on p.organization_id=l.organization_id and p.id=l.contact_id
 join conversation c on c.organization_id=l.organization_id and c.contact_id=p.id
 where l.organization_id=${s.organizationId} and c.id=${conversation} and st.kind='open' and l.removed_from_funnel_at is null and p.archived_at is null and not c.archived and not c.is_test and p.wa_identity !~ '@g[.]us$' ${nativeVisibility(pg, s, "c")}`;
  return lead;
}
const stale = () =>
  apiError(
    409,
    "stale",
    "A negociação ou mensagem mudou. Abra a ficha novamente.",
  );
export const GET = withAuth(async (s, req: Request) => {
  if (!authorized(s)) return denied();
  const parsed = id.safeParse(
    new URL(req.url).searchParams.get("conversation"),
  );
  if (!parsed.success)
    return apiError(400, "invalid", "Selecione uma conversa.");
  const conversation = parsed.data,
    org = s.organizationId,
    pg = getSql(),
    lead = await findLead(s, conversation);
  if (!lead) return stale();
  const tz = await businessTimezone(org),
    today = todayInTz(new Date(), tz),
    start = addDaysISO(today, -180),
    split = addDaysISO(today, -60);
  const [msgs, rows, [cohort]] = await Promise.all([
    pg<
      Evidence[]
    >`select id,left(text,500) as text,created_at at time zone 'UTC' as date from message where organization_id=${org} and conversation_id=${conversation} and direction='in' and nullif(trim(text),'') is not null order by created_at desc,id desc limit 20`,
    pg`select r.value,r.message_id message,r.decision,r.content,r.revision,u.name reviewer from agent_sales_review r left join "user" u on u.id=r.reviewer where r.organization_id=${org} and r.lead_id=${lead.id} and r.conversation_id=${conversation} order by r.updated_at desc`,
    pg`with outcomes as (
 select distinct on (h.lead_id) h.lead_id,h.contact_id,h.occurred_at,h.to_stage_kind='won' won
 from lead_stage_event h
 where h.organization_id=${org} and h.to_stage_kind in ('won','lost') and not h.approximate
 order by h.lead_id,h.occurred_at desc,h.id desc
 ), eligible as (
 select o.won, (o.occurred_at at time zone 'UTC') >= (${split}::date::timestamp at time zone ${tz}) recent
 from outcomes o join contact p on p.id=o.contact_id and p.organization_id=${org}
 join lead l on l.organization_id=p.organization_id and l.id=o.lead_id
 join pipeline_stage final on final.id=l.stage_id and final.organization_id=l.organization_id and final.kind=case when o.won then 'won' else 'lost' end
 where p.wa_identity !~ '@g[.]us$' and l.removed_from_funnel_at is null
 and (o.occurred_at at time zone 'UTC') >= (${start}::date::timestamp at time zone ${tz}) and (o.occurred_at at time zone 'UTC') < (${today}::date::timestamp at time zone ${tz})
 and exists(select 1 from conversation c where c.organization_id=${org} and c.contact_id=p.id and not c.is_test ${nativeVisibility(pg, s, "c")})
 and exists(select 1 from lead_stage_event h where h.organization_id=${org} and h.lead_id=o.lead_id and not h.approximate and h.to_stage_id=${lead.stage_id} and h.occurred_at<o.occurred_at)
 ) select count(*) filter(where not recent)::int train,count(*) filter(where not recent and won)::int won,count(*) filter(where recent)::int test,count(*) filter(where recent and won)::int wins from eligible`,
  ]);
  const data: SalesDetail = {
    messages: msgs,
    heat: interest(msgs),
    reviews: rows.map((r) => ({
      value: r.value,
      message: r.message,
      decision: r.decision,
      text: decryptSecret(r.content),
      revision: r.revision,
      reviewer: r.reviewer,
    })),
    prediction: {
      ...forecast(cohort!.train, cohort!.won, cohort!.test, cohort!.wins),
      start,
      split,
      end: addDaysISO(today, -1),
    },
  };
  return Response.json(data, {
    headers: { "Cache-Control": "private, no-store" },
  });
});
export const POST = withAuth(async (s, req: Request) => {
  if (!authorized(s, true)) return denied();
  const parsed = await parseBody(req, form);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    pg = getSql(),
    org = s.organizationId,
    lead = await findLead(s, d.conversation);
  if (!lead) return stale();
  const message = d.op === "heat" ? null : d.message,
    decision = d.op === "heat" ? "manual" : d.decision,
    slot = message ? "m:" + message : "heat";
  const success = await pg.begin(async (tx) => {
    const [active] =
      await tx`select l.id from lead l join conversation c on c.contact_id=l.contact_id and c.organization_id=l.organization_id where l.organization_id=${org} and l.id=${lead.id} and l.stage_id=${lead.stage_id} and l.removed_from_funnel_at is null and c.id=${d.conversation} and not c.archived and not c.is_test for update of l,c`;
    if (!active) return false;
    if (message) {
      const [m] =
        await tx`select id from message where organization_id=${org} and conversation_id=${d.conversation} and direction='in' and id=${message} for share`;
      if (!m) return false;
    }
    const [current] =
      await tx`select revision from agent_sales_review where organization_id=${org} and lead_id=${lead.id} and conversation_id=${d.conversation} and slot=${slot}`;
    if ((current?.revision ?? 0) !== d.revision) return false;
    await tx`insert into agent_sales_review(organization_id,lead_id,conversation_id,slot,message_id,value,decision,content,reviewer)
 values(${org},${lead.id},${d.conversation},${slot},${message},${d.value},${decision},${JSON.stringify(encryptSecret(d.text))}::text::jsonb,${s.userId})
 on conflict(organization_id,lead_id,conversation_id,slot) do update set revision=agent_sales_review.revision+1,value=excluded.value,decision=excluded.decision,content=excluded.content,reviewer=excluded.reviewer,updated_at=now()`;
    const note =
      d.op === "heat"
        ? "Interesse revisado · " + d.value
        : "Objeção · " +
          d.value +
          " · Recomendação " +
          (
            {
              draft: "em revisão",
              accepted: "aprovada",
              rejected: "rejeitada",
            } as const
          )[d.decision];
    await tx`insert into lead_activity(id,lead_id,actor_id,kind,body)values(${crypto.randomUUID()},${lead.id},${s.userId},'note',${note})`;
    return true;
  });
  return success ? Response.json({ ok: true }) : stale();
});

import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { todayInTz, addDaysISO } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { collectLearning } from "@/server/ai/team-learning";
import type { SupervisorReport } from "@/lib/supervisor-report";
import type { Verdict } from "@/server/ai/supervisor-audit";

const denied = () =>
  apiError(
    403,
    "forbidden",
    "Somente o proprietário pode supervisionar a equipe.",
  );
const filters = z.object({
  period: z.enum(["day", "week"]).default("day"),
  date: z.iso
    .date()
    .refine((d) => d >= "2000-01-01" && d < "9999-12-20")
    .optional(),
  agent: z.string().max(512).default(""),
  channel: z.string().max(512).default(""),
  page: z.coerce.number().int().min(0).max(100000).default(0),
});
export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const parsed = filters.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!parsed.success)
    return apiError(400, "invalid", "Confira o período e os filtros.");
  const org = s.organizationId,
    pg = getSql(),
    timezone = await businessTimezone(org);
  const { agent, channel, page, period } = parsed.data;
  const date = parsed.data.date ?? todayInTz(new Date(), timezone);
  const end = date,
    start = period === "week" ? addDaysISO(end, -6) : end;
  const [report] = await pg`with turns as (
 select t.id,t.conversation_id,t.state,t.label,t.channel,t.agent,i.risk,i.resolved_at,i.created_at,i.paused
 from agent_turn t join conversation c on t.organization_id=c.organization_id and t.conversation_id=c.id
 left join agent_incident i on i.organization_id=t.organization_id and i.turn_id=t.id
 where t.organization_id=${org} and not c.is_test and (t.state in ('sent','failed','pending','observed','human','rejected') or i.turn_id is not null)
 and t.created_at >= (${start}::date::timestamp at time zone ${timezone}) and t.created_at < ((${end}::date+1)::timestamp at time zone ${timezone})
 ${agent ? pg`and t.agent=${agent}` : pg``} ${channel ? pg`and t.channel=${channel}` : pg``}
 ), list as (
 select * from turns where risk is not null order by created_at desc,id limit 11 offset ${page * 10}
 )
 select count(*)::int total,count(risk)::int audited,
 count(*) filter(where risk='alto')::int high,count(*) filter(where risk='médio')::int medium,count(*) filter(where risk='baixo')::int low,
 count(*) filter(where state='human')::int transfers,
 (count(*) filter(where risk in ('médio','alto'))-count(distinct conversation_id) filter(where risk in ('médio','alto')))::int repeats,
 count(resolved_at)::int resolved,count(*) filter(where paused)::int paused,
 round(avg(extract(epoch from resolved_at-created_at)/60))::int minutes,
 (select jsonb_agg(jsonb_build_object('id',l.id,'conversation',l.conversation_id,'label',coalesce(l.label,'Equipe'),'channel',l.channel,'agent',coalesce(l.agent,''),'created',i.created_at,'responsible',u.name,'reviewer',v.name,'automatic',i.automatic,'sent',i.state='sent','paused',i.paused,'resolved',i.resolved_at,'resolution',i.resolution,'content',i.content,'learned',a.turn_id is not null) order by i.created_at desc,l.id)
 from list l join agent_incident i on i.organization_id=${org} and i.turn_id=l.id left join "user" u on u.id=i.responsible left join "user" v on v.id=i.reviewer left join agent_learning a on a.organization_id=i.organization_id and a.turn_id=i.turn_id) items from turns`;
  const { items, ...stats } = report!;
  const rows = (items ?? [])
    .slice(0, 10)
    .map(({ content, resolution, ...row }: (typeof items)[number]) => ({
      ...row,
      ...(JSON.parse(decryptSecret(content)) as Verdict),
      resolution: resolution ? decryptSecret(resolution) : null,
    }));
  return Response.json(
    {
      date,
      start,
      end,
      timezone,
      stats: stats as SupervisorReport["stats"],
      rows,
      more: (items?.length ?? 0) > 10,
    } satisfies SupervisorReport,
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
const id = z.string().min(1).max(512);
const body = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("resolve"),
    id,
    reason: z.string().trim().min(3).max(500),
  }),
  z.strictObject({ op: z.literal("learn"), id }),
]);
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const parsed = await parseBody(req, body);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    org = s.organizationId,
    pg = getSql();
  if (d.op === "resolve") {
    const [updated] =
      await pg`update agent_incident set paused=false,reviewer=${s.userId},resolved_at=now(),resolution=${JSON.stringify(encryptSecret(d.reason))}::text::jsonb where organization_id=${org} and turn_id=${d.id} and resolved_at is null returning turn_id`;
    if (!updated)
      return apiError(
        409,
        "stale",
        "O parecer já foi resolvido ou está indisponível.",
      );
  } else {
    const [i] =
      await pg`select content from agent_incident where organization_id=${org} and turn_id=${d.id} and agent<>''`;
    const v: Verdict | undefined = i
      ? JSON.parse(decryptSecret(i.content))
      : undefined;
    if (
      !v?.recommendation.trim() ||
      !(await collectLearning(
        org,
        d.id,
        s.userId,
        v.finding,
        "",
        undefined,
        v.recommendation,
      ))
    )
      return apiError(
        409,
        "stale",
        "Confira o agente e a fila de aprendizado. A sugestão pode já estar na fila.",
      );
  }
  return Response.json({ ok: true });
});

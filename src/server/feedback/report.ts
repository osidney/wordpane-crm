import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { nativeVisibility } from "@/server/access/scope";
import { feedbackSettings } from "./service";

export async function feedbackReport(session: SessionContext, period: ResolvedPeriod, filters: {
  kind?: string; operator?: string; connection?: string;
}) {
  if (!canUseModule(session,"inbox") || !await feedbackSettings(session.organizationId)) return null;
  const pg = getSql();
  const manager = canConfigure(session.role);
  const org = session.organizationId;
  const visible = pg`from support_feedback f join conversation c on c.id=f.conversation_id and c.organization_id=f.organization_id
    where f.organization_id=${org}
      and (${manager} or exists(select 1 from member m where m.id=f.operator_id and m.user_id=${session.userId} and m.organization_id=${org}))
      and f.closed_at>=${period.start.toISOString()}::text::timestamptz and f.closed_at<${period.end.toISOString()}::text::timestamptz ${nativeVisibility(pg,session,"c")}`;
  const selected = pg`${visible}
    and (${!filters.kind} or f.kind=${filters.kind ?? ""})
    and (${!filters.operator} or f.operator_id=${filters.operator ?? ""})
    and (${!filters.connection} or f.connection_key=${filters.connection ?? ""})`;
  type Counts = {invited:number;rated:number;positive:number;average:number|null};
  const measures = pg`count(f.sent_at)::int as invited,count(f.score)::int as rated,
    count(*) filter(where f.score>=4)::int as positive,round(avg(f.score),2)::float as average`;
  const [stats, distribution, series, people, options, rows] = await Promise.all([
    pg<(Counts & {needsReview:number;failed:number;pending:number})[]>`select ${measures},
      count(*) filter(where f.score<=2 and f.reviewed_at is null)::int as "needsReview",
      count(*) filter(where f.state in ('failed','uncertain'))::int as failed,
      count(*) filter(where f.state in ('pending','sending'))::int as pending ${selected}`,
    pg<{score:number;count:number}[]>`select f.score,count(*)::int as count ${selected} and f.score is not null group by f.score order by f.score`,
    pg<({day:string}&Counts)[]>`select to_char(f.closed_at at time zone ${period.timezone},'YYYY-MM-DD') as day,${measures}
      ${selected} group by 1 order by 1`,
    pg<({id:string|null;name:string}&Counts)[]>`select f.operator_id as id,
      coalesce((array_agg(f.operator_name order by f.closed_at desc) filter(where f.operator_name is not null))[1], 'Sem atendente identificado') as name,
      ${measures} ${selected} group by f.operator_id having count(f.score)>0 order by rated desc,name`,
    pg<{id:string|null;name:string|null;connection:string}[]>`select distinct on (f.operator_id,f.connection_key)
      f.operator_id as id,f.operator_name as name,f.connection_key as connection
      ${visible} order by f.operator_id,f.connection_key,f.closed_at desc`,
    pg<{id:string;conversationId:string;state:string;score:number|null;comment:string|null;resolution:string|null;
      name:string|null;kind:"human"|"ai"|"mixed";closedAt:Date;needsReview:boolean;error:string|null}[]>`
      select f.id,f.conversation_id as "conversationId",f.state,f.score,f.comment,f.resolution,f.operator_name as name,
      f.kind,f.closed_at as "closedAt",(f.score<=2 and f.reviewed_at is null) is true as "needsReview",f.error
      ${selected} order by "needsReview" desc,f.closed_at desc limit 60`,
  ]);
  const connectionKeys = [...new Set(options.map(option=>option.connection))];
  const connectionNames = connectionKeys.length ? await pg<{id:string;name:string}[]>`select 'whatsapp:' || account_key as id,instance_name as name
    from uazapi_credentials where organization_id=${org}` : [];
  return {
    stats: stats[0]!, distribution,series,people,rows,
    operators: [...new Map(options.filter(option=>option.id && option.name).map(option=>[option.id,{id:option.id!,name:option.name!}])).values()],
    connections: connectionKeys.map(key=>({id:key,name:connectionNames.find(item=>item.id===key)?.name ?? (key === "whatsapp:principal" ? "WhatsApp principal" : key.replace("whatsapp:","WhatsApp · "))})),
    canReview: manager && canUseModule(session,"inbox",true),
    timezone:period.timezone,
  };
}

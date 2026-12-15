import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import {
  businessTimezone,
  resolvePeriod,
  PeriodError,
} from "@/server/analytics/period";
import { published, accounts } from "@/server/ai/team-store";
import {
  csvEntry,
  entryHeader,
  type Entry,
  type Summary,
} from "@/lib/agent-returns";

export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Apenas o proprietário pode consultar o retorno.",
    );
  const org = s.organizationId,
    pg = getSql(),
    q = new URL(req.url).searchParams,
    tz = await businessTimezone(org);
  const page = Number(q.get("page") || 1),
    agent = q.get("agent"),
    channel = q.get("channel");
  if (!Number.isInteger(page) || page < 1 || page > 1000000)
    return apiError(400, "invalid", "Página inválida.");
  let period;
  try {
    period = resolvePeriod({
      timezone: tz,
      from: q.get("from"),
      to: q.get("to"),
    });
  } catch (e) {
    if (e instanceof PeriodError) return apiError(400, "period", e.message);
    throw e;
  }
  const start = period.start.toISOString(),
    end = period.end.toISOString();
  const entries = pg`select reconciled_by,to_char(reconciled_at at time zone ${tz},'DD/MM/YYYY HH24:MI:SS') reconciled_at,agent,channel,id,kind,provider,model,cost::text,estimate::text,state,input_tokens,output_tokens,to_char(created_at at time zone ${tz},'DD/MM/YYYY HH24:MI:SS') as "at" from agent_usage_history
 where organization_id=${org} and created_at>=${start}::timestamptz and created_at<${end}::timestamptz
 ${agent ? pg`and agent=${agent}` : pg``} ${channel ? pg`and channel=${channel}` : pg``} order by created_at desc,id`;
  const headers = { "Cache-Control": "private, no-store" };
  if (q.get("csv") === "1") {
    const batches = pg<Entry[]>`${entries}`.cursor(500)[Symbol.asyncIterator]();
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      start(c) {
        c.enqueue(encoder.encode("\uFEFF" + entryHeader + "\r\n"));
      },
      async pull(c) {
        const result = await batches.next();
        if (result.done) c.close();
        else
          c.enqueue(
            encoder.encode(result.value.map(csvEntry).join("\r\n") + "\r\n"),
          );
      },
      async cancel() {
        await batches.return?.();
      },
    });
    return new Response(body, {
      headers: {
        ...headers,
        "Content-Type": "text/csv;charset=utf-8",
        "Content-Disposition":
          'attachment; filename="extrato-ia-' +
          period.dto.from +
          "-" +
          period.dto.to +
          '.csv"',
      },
    });
  }
  // Attribute before filtering by agent or channel, otherwise switching filters could count a sale twice.
  const [rows, detail, team, channels] = await Promise.all([
    pg<Summary[]>`with outcomes as (
 select distinct on (h.lead_id) h.lead_id,h.contact_id,h.occurred_at at time zone 'UTC' as closed,h.to_stage_kind
 from lead_stage_event h where h.organization_id=${org} and not h.approximate and h.to_stage_kind in ('won','lost')
 order by h.lead_id,h.occurred_at desc,h.id desc
 ), wins as (
 select who.agent,who.channel, count(*) won,sum(l.amount_cents) filter(where l.currency='BRL') cents,count(*) filter(where l.currency is distinct from 'BRL' or l.amount_cents is null) unknown
 from outcomes o join lead l on l.organization_id=${org} and l.id=o.lead_id and l.contact_id=o.contact_id
 join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id and s.kind='won'
 join contact p on p.organization_id=l.organization_id and p.id=l.contact_id and p.wa_identity !~ '@g[.]us$'
 cross join lateral (
 select t.agent,t.channel from conversation c join agent_turn t on t.organization_id=c.organization_id and t.conversation_id=c.id
 where c.organization_id=${org} and c.contact_id=o.contact_id and not c.is_test and t.state='sent' and t.agent is not null and t.created_at<=o.closed and t.created_at>=o.closed-interval '30 days'
 order by t.created_at desc,t.id desc limit 1
 ) who
 where o.to_stage_kind='won' and l.removed_from_funnel_at is null and o.closed>=${start}::timestamptz and o.closed<${end}::timestamptz group by who.agent,who.channel
 ), spend as (
 select agent,channel,count(*) events,sum(cost) cost,count(*) filter(where cost is null) pending from agent_usage_history where organization_id=${org} and created_at>=${start}::timestamptz and created_at<${end}::timestamptz group by agent,channel
 )
 select agent,channel,coalesce(events,0)::int events,coalesce(cost,0)::float8 cost,coalesce(pending,0)::int pending,coalesce(won,0)::int won,coalesce(cents,0)::float8 cents,coalesce(unknown,0)::int unknown from spend full join wins using(agent,channel) order by won desc,cost desc,agent,channel`,
    pg<Entry[]>`${entries} limit 20 offset ${(page - 1) * 20}`,
    published(org),
    accounts(org),
  ]);
  const names = ({ id, name }: { id: string; name: string }) => ({ id, name });
  return Response.json(
    {
      rows,
      entries: detail,
      agents: team.config.agents.map(names),
      channels: channels.map(names),
      from: period.dto.from,
      to: period.dto.to,
      timezone: tz,
    },
    { headers },
  );
});

const reconciliation = z.strictObject({
  id: z.string().min(1).max(512),
  value: z.string().regex(/^\d{1,9}(?:[.,]\d{1,8})?$/),
  confirmed: z.literal(true),
});
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode conciliar custos.",
    );
  const payload = await parseBody(req, reconciliation);
  if (!payload.ok) return payload.response;
  const { id, value } = payload.data;
  const cost = value.replace(",", ".");
  const pg = getSql();
  const changed = await pg.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended('agent_usage:' || ${s.organizationId}::text,0))`;
    return tx`update agent_usage set cost=${cost}::numeric,reconciled_by=${s.userId},reconciled_at=now()
 where organization_id=${s.organizationId} and id=${id} and state in ('done','failed') and cost is null returning id`;
  });
  if (!changed.length) {
    const [same] =
      await pg`select 1 from agent_usage where organization_id=${s.organizationId} and id=${id} and cost=${cost}::numeric and reconciled_by=${s.userId}`;
    if (!same)
      return apiError(
        409,
        "stale",
        "A execução não está pendente. Atualize o extrato.",
      );
  }
  return Response.json({ ok: true });
});

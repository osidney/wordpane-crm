import { getSql } from "@/lib/db";
import { channelsStatus } from "@/server/channels/status";
import { summarize, validMetricsRequest, type Progress } from "@/server/platform-onboarding";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!validMetricsRequest(request.headers.get("x-wp-onboarding"), process.env.BETTER_AUTH_SECRET)) {
    return new Response(null, { status: 401, headers });
  }
  const sql = getSql();
  const organizations = await sql`select id from organization limit 2`;
  if (!organizations.length) return Response.json({ installed: false }, { headers });
  if (organizations.length !== 1) return new Response(null, { status: 409, headers });
  const org = organizations[0]!.id;
  const [rows, channels, [first]] = await Promise.all([
    sql<Progress[]>`select status, completed, total, last_step, visited from onboarding_progress where organization_id=${org}`,
    channelsStatus(org, { localOnly: true }).then(data => data.filter(c=>c.connected).length).catch(()=>null),
    sql`select floor(extract(epoch from (min(m.created_at)-o.created_at)))::int as seconds
      from organization o join conversation c on c.organization_id=o.id and not c.is_test
      join message m on m.conversation_id=c.id and m.organization_id=o.id
      where o.id=${org} and m.direction='out' and m.status in ('sent','delivered','read')
      and m.origin in ('ai','operator') and m.created_at>=o.created_at and exists (
        select 1 from message i where i.organization_id=o.id and i.conversation_id=c.id
          and i.direction='in' and i.created_at<=m.created_at)
      group by o.created_at`,
  ]);
  return Response.json({ installed:true, ...summarize(rows), channels, seconds:first?.seconds ?? null }, {headers});
}

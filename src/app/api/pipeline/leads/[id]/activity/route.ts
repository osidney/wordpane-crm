import { mentionIds } from "@/lib/mentions";
import { MentionError, requireMentionRecipients, writeMentions } from "@/server/mentions";
import { mismoOrigen } from "@/server/oauth/puerta";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

type Params = { params: Promise<{id: string}> };
const input = z.object({ id: z.uuid(), body: z.string().trim().min(1).max(4000), mentions:mentionIds });
const notFound = () => apiError(404, "not_found", "Negociação não encontrada.");

export const POST = withAuth(async (session, request: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(request, input);
  if (!parsed.ok) return parsed.response;
  let recipients: string[];
  try {
    if (parsed.data.mentions?.length && !mismoOrigen(request)) return apiError(403,"origin","Origem não autorizada.");
    recipients = await requireMentionRecipients(session,"lead",id,parsed.data.mentions);
  } catch (error) {
    if (error instanceof MentionError) return apiError(error.status,"mention",error.message);
    throw error;
  }
  const { lead, leadActivity } = schema;
  return getDb().transaction(async tx => {
    const [offer] = await tx.select({ id: lead.id }).from(lead)
      .where(scoped(lead.organizationId, session.organizationId, eq(lead.id, id))).for("key share");
    if (!offer) return notFound();
    const note = parsed.data;
    const [saved] = await tx.insert(leadActivity).values({ id: note.id, leadId: id, kind: "note",
      body: note.body, actorId: session.userId }).onConflictDoNothing().returning({id: leadActivity.id});
    if (!saved) {
      const [existing] = await tx.select().from(leadActivity).where(eq(leadActivity.id,note.id));
      if (existing?.leadId !== id || existing.actorId !== session.userId || existing.body !== note.body)
        return apiError(409, "note_conflict", "Anotação já registrada com outro conteúdo.");
    } else {
      await writeMentions(tx,session,{kind:"lead",record:id,note:note.id},recipients);
    }
    return Response.json({id: note.id});
  });
});

export const GET = withAuth(async (session, request: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const {lead} = schema;
  const [offer] = await getDb().select({id:lead.id}).from(lead)
    .where(scoped(lead.organizationId, session.organizationId, eq(lead.id,id)));
  if (!offer) return notFound();
  const search = new URL(request.url).searchParams;
  const before = search.get("before"), last = search.get("last"), note = search.get("nota");
  if ((before || last) && (!before || !last || !z.iso.datetime().safeParse(before).success))
    return apiError(400,"invalid_cursor","Página inválida.");
  const sql = getSql();
  const rows = await sql`
    WITH activity AS (
      SELECT 'a-' || a.id AS id, a.created_at AS moment, a.kind, a.body, a.due, u.name AS author
      FROM lead_activity a JOIN lead l ON l.id=a.lead_id LEFT JOIN "user" u ON u.id=a.actor_id
      WHERE a.lead_id=${id} AND l.organization_id=${session.organizationId}
      UNION ALL
      SELECT 'c-' || id, occurred, 'conversion',
        concat_ws(' · ', CASE WHEN provider='google' THEN 'Google Ads' ELSE 'Meta Ads' END,
          CASE WHEN event='purchase' THEN 'Compra' ELSE 'Qualificação' END,
          CASE state WHEN 'sent' THEN 'Recebida pela plataforma' WHEN 'skipped' THEN 'Ignorada' WHEN 'failed' THEN 'Falha' ELSE 'Na fila' END,detail),
        NULL, 'Sistema' FROM funnel_conversion WHERE organization_id=${session.organizationId} AND lead_id=${id}
      UNION ALL
      SELECT 's-' || e.id, e.occurred_at, 'stage',
        CASE WHEN e.from_stage_name IS NULL THEN e.to_stage_name ELSE e.from_stage_name || ' → ' || e.to_stage_name END,
        NULL, coalesce(u.name, CASE WHEN e.approximate THEN 'Migração · data aproximada' WHEN e.source='bot' THEN 'Agente de IA' WHEN e.source='dueno' THEN 'Equipe' ELSE 'Sistema' END)
      FROM lead_stage_event e LEFT JOIN "user" u ON u.id=e.actor_user_id
      WHERE e.lead_id=${id} AND e.organization_id=${session.organizationId}
    )
    SELECT id, kind, body, due, author, to_char(moment,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS moment
    FROM activity ${before && last ? sql`WHERE (moment,id) < (${before}::timestamp,${last})` : sql``}
    ORDER BY moment DESC, id DESC LIMIT 26`;
  const [highlight] = note && !before ? await sql`
    select 'a-' || a.id as id,a.kind,a.body,a.due,u.name as author,to_char(a.created_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as moment
    from lead_activity a left join "user" u on u.id=a.actor_id where a.lead_id=${id} and a.id=${note} and a.kind='note'` : [];
  return Response.json({items:rows.slice(0,25), more:rows.length>25, highlight}, {headers:{"Cache-Control":"private, no-store"}});
});

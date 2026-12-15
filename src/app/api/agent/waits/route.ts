import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { canReadConversation } from "@/server/access/scope";
import { refreshWait } from "@/server/ai/team-wait";

const denied = () =>
  apiError(403, "forbidden", "Área exclusiva do proprietário.");
const filter = z.enum(["waiting", "review", "cancelled", "done"]);
const change = z.object({
  id: z.string().min(1).max(200),
  state: z.enum(["cancelled", "done"]),
});
export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const params = new URL(req.url).searchParams;
  const f = filter.safeParse(params.get("state") ?? "review");
  const page = Number(params.get("page") ?? 0);
  if (!f.success || !Number.isInteger(page) || page < 0 || page > 100000)
    return apiError(400, "invalid", "Filtro inválido.");
  const org = s.organizationId,
    pg = getSql();
  const [counts, rows] = await Promise.all([
    pg`select state,count(*)::int n from agent_wait where organization_id=${org} group by state`,
    pg`select w.turn_id id,w.conversation_id,w.revision,w.due_at,w.followup,w.reason,w.updated_at,t.label,p.name,u.name actor,t.result->'steps' steps,t.result->'graphRun'->'trace' trace
 from agent_wait w join agent_turn t on t.organization_id=w.organization_id and t.id=w.turn_id
 join conversation c on c.organization_id=w.organization_id and c.id=w.conversation_id
 join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 left join "user" u on u.id=w.actor
 where w.organization_id=${org} and w.state=${f.data}
 order by ${["waiting", "review"].includes(f.data) ? pg`w.due_at asc` : pg`w.updated_at desc`},w.turn_id limit 10 offset ${page * 10}`,
  ]);
  return Response.json(
    { counts: Object.fromEntries(counts.map((c) => [c.state, c.n])), rows },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const b = await parseBody(req, change);
  if (!b.ok) return b.response;
  const org = s.organizationId,
    pg = getSql(),
    { id, state } = b.data;
  const [item] =
    await pg`select conversation_id,state from agent_wait where organization_id=${org} and turn_id=${id}`;
  if (!item || !(await canReadConversation(s, item.conversation_id)))
    return denied();
  if (state === "done") await refreshWait(org, id);
  const [saved] =
    await pg`update agent_wait set state=${state},actor=${s.userId},updated_at=now(),
 reason=${state === "done" ? "Revisão concluída pela equipe." : "Retorno cancelado pela equipe."}
 where organization_id=${org} and turn_id=${id} and state=${item.state}
 and (state='review' or (state='waiting' and ${state}::text='cancelled')) returning turn_id`;
  if (!saved)
    return apiError(409, "stale", "O retorno mudou. Confira a situação atual.");
  return Response.json({ ok: true });
});

import { getSql } from "@/lib/db";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { withAuth, apiError, parseBody } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { mismoOrigen } from "@/server/oauth/puerta";
import { segmentCommand } from "@/lib/label-segments";

const denied = () =>
  apiError(403, "permission", "Sem permissão para esta operação.");
const invalid = (msg: string) => apiError(422, "segment", msg);
const json = (data: unknown) =>
  Response.json(data, { headers: { "Cache-Control": "no-store" } });
function manage(s: SessionContext) {
  return (
    canConfigure(s.role) &&
    canUseModule(s, "settings", true) &&
    canUseModule(s, "contacts", true) &&
    !needsConversationFilter(s)
  );
}
function scope(s: SessionContext) {
  const pg = getSql(),
    a = s.access;
  return a && needsConversationFilter(s)
    ? pg`and crm_can_read_contact(c.organization_id,c.id,${a.memberId},${a.policy?.scope ?? "all"},${a.policy?.triage ?? true})`
    : pg``;
}
export const GET = withAuth(async (s, req: Request) => {
  if (!canUseModule(s, "contacts")) return denied();
  const pg = getSql(),
    org = s.organizationId;
  if (!new URL(req.url).searchParams.has("overview"))
    return json({
      unrestricted: !needsConversationFilter(s),
      segments:
        await pg`select id,name from crm_label_segment where organization_id=${org} and not archived order by name`,
    });
  const labels =
    await pg`select id,name,category from crm_label where organization_id=${org} and not archived order by category,name`;
  const segments =
    await pg`select g.id,g.name,g.mode,g.included,g.excluded,g.days,
    (select count(*)::int from contact c where c.organization_id=g.organization_id ${scope(s)}
     and crm_matches_label_filter(c.organization_id,c.id,g.mode,g.included,g.excluded,g.days)) as total
    from crm_label_segment g where g.organization_id=${org} and not g.archived order by g.name`;
  return json({ labels, segments, manage: manage(s) });
});
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req) || !canUseModule(s, "contacts")) return denied();
  const parsed = await parseBody(req, segmentCommand);
  if (!parsed.ok) return parsed.response;
  const q = parsed.data,
    pg = getSql(),
    org = s.organizationId;
  if (q.op !== "preview" && !manage(s)) return denied();
  if (q.op === "archive") {
    const [row] =
      await pg`update crm_label_segment set archived=true where organization_id=${org} and id=${q.id} and not archived returning id`;
    return row ? json(row) : invalid("Segmento indisponível.");
  }
  const { mode, included, excluded, days } = q.filter,
    ids = [...included, ...excluded];
  try {
    return await pg.begin(async (tx) => {
      const labels =
        await tx`select id from crm_label where organization_id=${org} and not archived and id=any(${ids}::uuid[]) for share`;
      if (labels.length !== ids.length)
        return invalid("Atualize a seleção de etiquetas.");
      if (q.op === "preview") {
        const rows =
          await tx`select c.name,count(*) over()::int as total from contact c
          where c.organization_id=${org} ${scope(s)} and crm_matches_label_filter(c.organization_id,c.id,${mode},${included}::uuid[],${excluded}::uuid[],${days})
          order by c.name,c.id limit 8`;
        return json({
          total: rows[0]?.total ?? 0,
          sample: rows.map((r) => r.name || "Sem nome"),
        });
      }
      const [row] = q.id
        ? await tx`update crm_label_segment set name=${q.name},mode=${mode},included=${included}::uuid[],excluded=${excluded}::uuid[],days=${days}
         where organization_id=${org} and id=${q.id} and not archived returning id`
        : await tx`insert into crm_label_segment(organization_id,name,mode,included,excluded,days)
         values(${org},${q.name},${mode},${included}::uuid[],${excluded}::uuid[],${days}) returning id`;
      return row ? json(row) : invalid("Segmento indisponível.");
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      return invalid("Já existe um segmento com esse nome.");
    throw e;
  }
});

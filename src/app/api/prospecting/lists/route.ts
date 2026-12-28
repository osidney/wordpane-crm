import { z } from "zod";
import { parseBody, apiError } from "@/lib/api";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { companyRoute } from "@/server/prospecting/company-http";
import { CompanyError } from "@/server/prospecting/company-model";
import {
  activeList,
  checkLabels,
  addLabels,
} from "@/server/prospecting/destinations";

const name = z.string().trim().min(1).max(100);
const ids = z
  .array(z.uuid())
  .min(1)
  .max(100)
  .transform((v) => [...new Set(v)]);
const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), name, ids: ids.optional() }),
  z.object({ op: z.literal("rename"), id: z.uuid(), name }),
  z.object({ op: z.literal("archive"), id: z.uuid(), archived: z.boolean() }),
  z.object({ op: z.literal("list"), id: z.uuid(), ids, remove: z.boolean() }),
  z.object({
    op: z.literal("labels"),
    ids,
    labels: z.array(z.uuid()).min(1).max(12),
  }),
]);
export const GET = companyRoute(async (s) => {
  const sql = getSql(),
    org = s.organizationId;
  const all = canConfigure(s.role) && canUseModule(s, "settings", true);
  const [lists, labels] = await Promise.all([
    sql`select l.id,l.name,l.archived,l.created_at as "createdAt",count(i.company_id)::int as total,count(*) filter(where c.status='qualified')::int as qualified,
 count(c.contact_id)::int as contacts,max(i.added_at) as "lastAt" from prospect_list l left join prospect_list_item i on i.organization_id=l.organization_id and i.list_id=l.id
 left join prospect_company c on c.organization_id=i.organization_id and c.id=i.company_id where l.organization_id=${org} group by l.organization_id,l.id order by l.archived,max(i.added_at) desc nulls last,l.created_at desc`,
    canUseModule(s, "contacts", true)
      ? sql`select id,name,hex,color from crm_label l where organization_id=${org} and not archived and (${all} or l.apply_team is null or exists(select 1 from member m where m.organization_id=l.organization_id and m.user_id=${s.userId} and l.apply_team=any(m.crm_groups))) order by name`
      : [],
  ]);
  return Response.json(
    {
      lists,
      labels,
      commercial:
        canUseModule(s, "contacts", true) && canUseModule(s, "pipeline", true),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const POST = companyRoute(async (s, req) => {
  const parsed = await parseBody(req, input);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    org = s.organizationId;
  if (
    !canUseModule(s, "prospecting", true) ||
    (d.op === "labels" && !canUseModule(s, "contacts", true))
  )
    return apiError(
      403,
      "permission",
      "Sem permissão para alterar esta seleção.",
    );
  try {
    const result = await getSql().begin(async (tx) => {
      if ("ids" in d && d.ids) {
        const companies =
          await tx`select id from prospect_company where organization_id=${org} and id in ${tx(d.ids)} for share`;
        if (companies.length !== d.ids.length)
          throw new CompanyError(404, "Revise as empresas selecionadas.");
      }
      if (d.op === "labels") {
        await checkLabels(
          tx,
          org,
          d.labels,
          s.userId,
          canConfigure(s.role) && canUseModule(s, "settings", true),
        );
        return { changed: await addLabels(tx, org, s.userId, d.ids, d.labels) };
      }
      if (d.op === "rename" || d.op === "archive") {
        const [r] =
          await tx`update prospect_list set ${d.op === "rename" ? tx`name=${d.name}` : tx`archived=${d.archived}`} where organization_id=${org} and id=${d.id} returning id`;
        if (!r) throw new CompanyError(404, "Lista indisponível.");
        return { id: r.id };
      }
      const listId =
        d.op === "create"
          ? (
              await tx`insert into prospect_list(organization_id,name) values(${org},${d.name}) returning id`
            )[0]!.id
          : d.id;
      await activeList(tx, org, listId);
      if (!d.ids) return { id: listId };
      const changed =
        d.op === "list" && d.remove
          ? await tx`delete from prospect_list_item where organization_id=${org} and list_id=${listId} and company_id in ${tx(d.ids)} returning company_id`
          : await tx`insert into prospect_list_item(organization_id,list_id,company_id) select organization_id,${listId},id from prospect_company where organization_id=${org} and id in ${tx(d.ids)} on conflict do nothing returning company_id`;
      return { id: listId, changed: changed.length };
    });
    return Response.json(result);
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      return apiError(409, "name", "Já existe uma lista ativa com esse nome.");
    throw e;
  }
});

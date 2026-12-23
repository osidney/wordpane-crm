import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { templateFields } from "@/server/inbox/signatures";
import { z } from "zod";

const scope = z.object({ personal: z.boolean() });
const schema = z.discriminatedUnion("action", [
  scope
    .extend({ action: z.literal("create"), ...templateFields.shape })
    .strict(),
  scope
    .extend({
      action: z.literal("update"),
      id: z.uuid(),
      ...templateFields.shape,
    })
    .strict(),
  scope.extend({ action: z.literal("delete"), id: z.uuid() }).strict(),
]);
export const POST = withAuth(async (s, req: Request) => {
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const v = parsed.data;
  if (!v.personal && !canConfigure(s.role))
    return apiError(
      403,
      "permission",
      "Apenas gestores podem alterar os modelos da equipe.",
    );
  const org = s.organizationId,
    owner = v.personal ? s.userId : null,
    sql = getSql();
  const [result] =
    v.action === "create"
      ? await sql`insert into reply_signature_template(organization_id,owner_id,title,body) values(${org},${owner},${v.title},${v.body}) returning id`
      : v.action === "update"
        ? await sql`update reply_signature_template set title=${v.title},body=${v.body} where organization_id=${org} and owner_id is not distinct from ${owner} and id=${v.id} returning id`
        : await sql`delete from reply_signature_template where organization_id=${org} and owner_id is not distinct from ${owner} and id=${v.id} returning id`;
  if (!result) return apiError(404, "not_found", "Modelo indisponível.");
  return Response.json({ id: result.id });
});

import { nativeVisibility } from "@/server/access/scope";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { hasPermission } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { mismoOrigen } from "@/server/oauth/puerta";
import { publish } from "@/server/events/bus";

type Params = { params: Promise<{ id: string }> };
const input = z.object({ confidential: z.boolean(), members: z.array(z.string().min(1).max(160)).max(100) });
const missing = () => apiError(404, "missing", "Conversa não encontrada.");
const denied = () => apiError(403, "permission", "Você não pode alterar a visibilidade desta conversa.");

export const GET = withAuth(async (s, _req: Request, { params }: Params) => {
  if (!hasPermission(s, "managePermissions")) return denied();
  const { id } = await params;
  const org = s.organizationId;
  const [row] = await getSql()`select c.crm_confidential as confidential,
    array(select member_id from crm_conversation_access where organization_id=${org} and conversation_id=c.id order by member_id) as members
    from conversation c where c.organization_id=${org} and c.id=${id} and not c.is_test`;
  return row ? Response.json(row, { headers: { "Cache-Control": "private, no-store" } }) : missing();
});

export const PUT = withAuth(async (s, req: Request, { params }: Params) => {
  if (!mismoOrigen(req) || !hasPermission(s, "managePermissions")) return denied();
  const parsed = await parseBody(req, input);
  if (!parsed.ok) return parsed.response;
  const { id } = await params;
  const org = s.organizationId, members = [...new Set(parsed.data.members)];
  const result = await getSql().begin(async tx => {
    const [row] = await tx`select id from conversation where id=${id} and organization_id=${org} and not is_test ${nativeVisibility(tx, s, "conversation")} for update`;
    if (!row) return missing();
    const targets = await tx`select id from member where organization_id=${org} and id=any(${tx.array(members)}::text[]) for key share`;
    if (targets.length !== members.length) return apiError(422,"member","Selecione somente membros da equipe atual.");
    await tx`update conversation set crm_confidential=${parsed.data.confidential} where organization_id=${org} and id=${id}`;
    await tx`delete from crm_conversation_access where organization_id=${org} and conversation_id=${id}`;
    if (members.length) await tx`insert into crm_conversation_access(organization_id,conversation_id,member_id)
      select ${org},${id},unnest(${tx.array(members)}::text[])`;
    return Response.json({ ok: true });
  });
  if (result.ok) publish(org, { type: "assignment.changed", data: { email: false } });
  return result;
});

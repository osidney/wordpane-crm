import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { modelSchema } from "@/server/inbox/signatures";
import { z } from "zod";
export const PUT = withAuth(async (s, req: Request) => {
  if (!canConfigure(s.role))
    return apiError(
      403,
      "permission",
      "Apenas gestores podem definir a assinatura padrão.",
    );
  const body = await parseBody(req, z.object({ model: modelSchema }).strict());
  if (!body.ok) return body.response;
  const org = s.organizationId,
    model = body.data.model;
  const custom = model.startsWith("custom:") ? model.slice(7) : null;
  const result =
    await getSql()`insert into reply_signature_default (organization_id,model,custom_id)
    select ${org},${custom ? "off" : model},${custom}::uuid
    where ${custom}::uuid is null or exists(select 1 from reply_signature_template where organization_id=${org} and id=${custom} and owner_id is null for key share)
    on conflict (organization_id) do update set model=excluded.model,custom_id=excluded.custom_id returning model`;
  if (!result.length) return apiError(404, "not_found", "Modelo indisponível.");
  return Response.json({ ok: true });
});

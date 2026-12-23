import { withAuth, apiError, parseBody } from "@/lib/api";
import { signatureInfo } from "@/server/inbox/signatures";
import { getSql } from "@/lib/db";
import { modelSchema } from "@/server/inbox/signatures";
import { z } from "zod";
type Context = { params: Promise<{ id: string }> };
export const GET = withAuth(async (s, _req: Request, ctx: Context) => {
  const info = await signatureInfo(
    s.organizationId,
    s.userId,
    (await ctx.params).id,
  );
  return info
    ? Response.json(info)
    : apiError(404, "not_found", "Conversa não encontrada.");
});
export const PUT = withAuth(async (s, req: Request, ctx: Context) => {
  const { id } = await ctx.params;
  const body = await parseBody(
    req,
    z.object({ choice: z.union([modelSchema, z.literal("inherit")]) }).strict(),
  );
  if (!body.ok) return body.response;
  const { choice } = body.data;
  const org = s.organizationId;
  if (!(await signatureInfo(org, s.userId, id)))
    return apiError(404, "not_found", "Conversa não encontrada.");
  if (choice === "inherit")
    await getSql()`delete from reply_signature_choice where organization_id=${org} and conversation_id=${id} and user_id=${s.userId}`;
  else {
    const custom = choice.startsWith("custom:") ? choice.slice(7) : null;
    const result =
      await getSql()`insert into reply_signature_choice (organization_id,conversation_id,user_id,model,custom_id)
      select ${org},${id},${s.userId},${custom ? "off" : choice},${custom}::uuid
      where ${custom}::uuid is null or exists(select 1 from reply_signature_template where organization_id=${org} and id=${custom} and (owner_id is null or owner_id=${s.userId}) for key share)
      on conflict (organization_id,conversation_id,user_id) do update set model=excluded.model,custom_id=excluded.custom_id returning model`;
    if (!result.length)
      return apiError(404, "not_found", "Modelo indisponível.");
  }
  return Response.json(await signatureInfo(org, s.userId, id));
});

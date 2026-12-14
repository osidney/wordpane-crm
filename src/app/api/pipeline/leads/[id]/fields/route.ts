import { z } from "zod";
import { getSql } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
type Ctx = { params: Promise<{ id: string }> };
const schema = z.object({
  revision: z.number().int().nonnegative(),
  values: z
    .record(z.uuid(), z.string().max(500))
    .refine((x) => Object.keys(x).length <= 150),
});
export const GET = withAuth(async (s, _req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const [row] =
    await getSql()`select custom_fields_encrypted as data,custom_fields_revision as revision from lead where organization_id=${s.organizationId} and id=${id}`;
  return row
    ? Response.json({
        values: row.data ? JSON.parse(decryptSecret(JSON.parse(row.data))) : {},
        revision: row.revision,
      })
    : apiError(404, "missing", "Negociação não encontrada.");
});
export const PUT = withAuth(async (s, req: Request, ctx: Ctx) => {
  if (!mismoOrigen(req)) return apiError(403, "origin", "Origem inválida.");
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  if (!body.ok) return body.response;
  const { revision, values } = body.data;
  const [row] =
    await getSql()`update lead set custom_fields_encrypted=${JSON.stringify(encryptSecret(JSON.stringify(values)))},custom_fields_revision=custom_fields_revision+1 where organization_id=${s.organizationId} and id=${id} and custom_fields_revision=${revision} returning custom_fields_revision as revision`;
  return row
    ? Response.json({ values, revision: row.revision })
    : apiError(409, "conflict", "Reabra a ficha.");
});

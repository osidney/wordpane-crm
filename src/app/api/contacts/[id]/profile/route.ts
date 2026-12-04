import { apiError, parseBody, withAuth } from "@/lib/api";
import { profileInput } from "@/lib/contact-profile";
import { getEnv } from "@/lib/env";
import {
  ContactProfileError,
  readContactProfile,
  writeContactProfile,
} from "@/server/contact-profile";
import { registrationCompletedAt } from "@/server/registration-completion";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store" };
export const GET = withAuth(async (s, _req: Request, ctx: Context) => {
  const result = await readContactProfile(
    s.organizationId,
    (await ctx.params).id,
  );
  return result
    ? Response.json({ ...result, registrationCompletedAt: await registrationCompletedAt(s.organizationId, result.contact.id) }, { headers })
    : apiError(404, "not_found", "Contato não encontrado.");
});
export const PUT = withAuth(async (s, req: Request, ctx: Context) => {
  const origin = req.headers.get("origin");
  if (
    req.headers.get("sec-fetch-site") === "cross-site" ||
    (origin && origin !== new URL(getEnv().APP_BASE_URL).origin)
  )
    return apiError(403, "origin", "Origem inválida.");
  const body = await parseBody(req, profileInput);
  if (!body.ok) return body.response;
  try {
    const result = await writeContactProfile(
      s.organizationId,
      (await ctx.params).id,
      body.data,
    );
    return Response.json(result, { headers });
  } catch (e) {
    if (e instanceof ContactProfileError)
      return apiError(e.status, "contact_profile", e.message);
    return apiError(500, "contact_profile", "Não foi possível salvar a ficha.");
  }
});

import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { AUTH_RATE_LIMIT, checkRateLimit } from "@/lib/rate-limit";
import { mismoOrigen } from "@/server/oauth/puerta";
import { isAPIError } from "better-auth/api";

export const POST = withAuth(async (session, req: Request) => {
  if (!mismoOrigen(req)) return apiError(403, "origin", "Origem inválida.");
  const input = await parseBody(req, z.object({
    email: z.string().trim().email().max(254).toLowerCase(),
    password: z.string().min(1).max(128),
  }));
  if (!input.ok) return input.response;
  if (!checkRateLimit("profile-email:" + session.userId, AUTH_RATE_LIMIT).allowed)
    return apiError(429, "rate_limit", "Aguarde alguns minutos antes de tentar novamente.");
  try {
    await getAuth().api.verifyPassword({ headers: req.headers, body: { password: input.data.password } });
  } catch (error) {
    if (isAPIError(error)) return apiError(403, "password", "Confira a senha atual ou entre novamente.");
    throw error;
  }
  try {
    const sql = getSql();
    await sql`update "user" set email = ${input.data.email}, email_verified = false, updated_at = now()
      where id = ${session.userId} and email <> ${input.data.email}`;
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      return apiError(409, "email_taken", "Esse e-mail já está em uso.");
    return apiError(500, "update_failed", "Não foi possível alterar o e-mail.");
  }
  return Response.json({ email: input.data.email });
});

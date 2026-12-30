import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { profileAssignmentSchema } from "@/lib/auth/access-profiles";
import { AUTH_RATE_LIMIT, checkRateLimit, clientIp } from "@/lib/rate-limit";
import { mismoOrigen } from "@/server/oauth/puerta";
import { ProfileError } from "@/server/team/access-profiles";
import { InvitationError } from "./service";

const identity = {
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().max(254).email().toLowerCase(),
};
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const invitationId = z.strictObject({ id: z.uuid() });
const enrollment = { ...identity, assignment: profileAssignmentSchema.optional() };
export const issueBody = z.union([z.strictObject(enrollment), invitationId]);
export const createBody = z.strictObject({ ...enrollment, password: z.string().min(8).max(128).optional() });
export const previewBody = z.strictObject({ token });
export const acceptBody = z.strictObject({
  ...identity,
  token,
  password: z.string().min(8).max(128),
});

export async function invitationResponse(handler: () => Promise<Response>) {
  let response: Response;
  try {
    response = await handler();
  } catch (error) {
    // Nunca enviar o erro cru, pois pode incluir parâmetros da consulta ou dados de acesso.
    response = error instanceof InvitationError || error instanceof ProfileError
      ? apiError(error.status, error.code, error.message)
      : apiError(500, "internal", "Não foi possível processar o convite. Tente novamente.");
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function invitationWrite<T>(
  req: Request,
  schema: z.ZodType<T>,
  handler: (data: T) => Promise<Response>,
  scope: "preview" | "accept" | { ownerId: string },
) {
  if (!mismoOrigen(req)) return apiError(403, "origin", "A solicitação deve partir deste CRM.");
  const key = typeof scope === "string" ? scope + ":" + clientIp(req.headers) : "owner:" + scope.ownerId;
  const limit = scope === "accept" ? AUTH_RATE_LIMIT : { max: 60, windowMs: AUTH_RATE_LIMIT.windowMs };
  if (!checkRateLimit("invite:" + key, limit).allowed)
    return apiError(429, "rate_limit", "Muitas tentativas. Aguarde alguns minutos e tente novamente.");
  const body = await parseBody(req, schema);
  if (!body.ok) return body.response;
  return handler(body.data);
}

import { getSql } from "@/lib/db";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { preferences } from "@/lib/settings-center";
import { recordPreference } from "@/server/settings/center";
import { brandingLockedResponse } from "@/server/branding";
import { canConfigure } from "@/lib/auth/roles";
import { hasPermission } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
export const PUT = withAuth(async (session, request: Request) => {
  if (!mismoOrigen(request)) return apiError(403, "origin", "Origem inválida.");
  if (Number(request.headers.get("content-length")) > 1400000)
    return apiError(413, "size", "Imagens muito grandes.");
  const body = await parseBody(
    request,
    z.object({
      preference: preferences,
      revision: z.number().int().nonnegative(),
    }),
  );
  if (!body.ok) return body.response;
  const { preference: p, revision } = body.data;
  if (
    ((p.section === "login" || p.section === "portal-login") && session.role !== "owner") ||
    (p.section !== "alerts" && !canConfigure(session.role)) ||
    (p.section === "departments" &&
      !hasPermission(session, "managePermissions"))
  )
    return apiError(
      403,
      "permission",
      "Sem permissão para alterar esta configuração.",
    );
  if (p.section === "departments") {
    const ids = new Set(
      (
        await getSql()`select id from member where organization_id=${session.organizationId}`
      ).map((x) => x.id),
    );
    if (
      p.value.some(
        (x) =>
          (x.manager && !ids.has(x.manager)) ||
          x.members.some((id) => !ids.has(id)),
      )
    )
      return apiError(422, "members", "Revise os integrantes do departamento.");
  }
  const saved = await recordPreference(session, p, revision);
  if (saved === "locked") return brandingLockedResponse();
  if (!saved)
    return apiError(
      409,
      "conflict",
      "Outra alteração foi salva. Atualize a página antes de continuar.",
    );
  return Response.json({ revision: saved });
});

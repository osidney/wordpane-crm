import { apiError, parseBody, withAuth } from "@/lib/api";
import { brandingLockedResponse, saveBranding } from "@/server/branding";
import { updatePaletteSchema } from "@/lib/workspace-palette";

export const PUT = withAuth(async (session, request: Request) => {
  if (session.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode alterar a identidade visual da empresa.",
    );
  const body = await parseBody(request, updatePaletteSchema);
  if (!body.ok) return body.response;
  if (!await saveBranding(session.organizationId, body.data)) return brandingLockedResponse();
  return Response.json({ ok: true });
});

import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { mismoOrigen } from "@/server/oauth/puerta";
import { prospectingEnabled } from "@/server/prospecting/access";
import { OutreachError } from "@/server/prospecting/recipient";
import {
  specialistDirectory,
  specialistBatch,
  queueSpecialists,
} from "@/server/prospecting/specialist";

export const GET = withAuth(async (session) => {
  if (
    !canConfigure(session.role) ||
    !(await prospectingEnabled(session.organizationId))
  )
    return apiError(403, "forbidden", "Ação indisponível.");
  return Response.json(await specialistDirectory(session.organizationId));
});

export const POST = withAuth(async (session, request: Request) => {
  if (
    !mismoOrigen(request) ||
    !canConfigure(session.role) ||
    !(await prospectingEnabled(session.organizationId))
  )
    return apiError(403, "forbidden", "Ação indisponível.");
  const data = await parseBody(request, specialistBatch);
  if (!data.ok) return data.response;
  try {
    return Response.json(
      await queueSpecialists(session.organizationId, data.data),
    );
  } catch (error) {
    if (error instanceof OutreachError)
      return apiError(422, "outreach", error.message);
    throw error;
  }
});

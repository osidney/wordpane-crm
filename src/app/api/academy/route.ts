import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { academyEnabled } from "@/server/academy/access";
import { adminGoals } from "@/server/academy/goals";
import { adminSchema } from "@/server/academy/validation";
import {
  adminData,
  updateAcademy,
  AcademyConflict,
} from "@/server/academy/service";
const handle = withAuth(async (s, req: Request) => {
  const org = s.organizationId;
  if (
    !canConfigure(s.role) ||
    !canUseModule(s, "settings", true) ||
    needsConversationFilter(s) ||
    !(await academyEnabled(org)) ||
    (req.method === "POST" && !mismoOrigen(req))
  )
    return apiError(403, "forbidden", "Acesso indisponível.");
  let warning;
  if (req.method === "POST") {
    const parsed = await parseBody(req, adminSchema);
    if (!parsed.ok) return parsed.response;
    if (
      parsed.data.action === "grant" &&
      parsed.data.welcome?.whatsapp &&
      !canUseModule(s, "inbox", true)
    )
      return apiError(
        403,
        "forbidden",
        "Sem acesso para enviar pelo WhatsApp.",
      );
    try {
      warning = await updateAcademy(org, parsed.data);
    } catch (err) {
      if (err instanceof AcademyConflict)
        return apiError(409, "conflict", err.message);
      if (
        err instanceof Error &&
        "cause" in err &&
        (err.cause as { code?: string })?.code === "23505"
      )
        return apiError(409, "conflict", "Este acesso já existe.");
      throw err;
    }
  }
  const [data, goals] = await Promise.all([adminData(org), adminGoals(org)]);
  return Response.json(
    { ...data, ...goals, warning },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const GET = handle;
export const POST = handle;

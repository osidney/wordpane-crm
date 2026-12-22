import { apiError, parseBody } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { academyEnabled } from "@/server/academy/access";
import {
  portalPermissions,
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { studentSchema } from "@/server/academy/validation";
import { studentData, recordProgress } from "@/server/academy/service";
async function handle(req: Request) {
  const org = await portalOrganization();
  const member = org && (await portalSession(org));
  if (
    !member ||
    !(await academyEnabled(member.org)) ||
    (req.method === "POST" && !mismoOrigen(req))
  )
    return apiError(403, "forbidden", "Acesso indisponível.");
  if (req.method === "POST") {
    const parsed = await parseBody(req, studentSchema);
    if (!parsed.ok) return parsed.response;
    if (!(await recordProgress(member, parsed.data)))
      return apiError(403, "forbidden", "Aula indisponível.");
  }
  return Response.json(
    {
      ...(await studentData(member)),
      support: portalPermissions(member.role).support,
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
export const GET = handle;
export const POST = handle;

import { apiError, parseBody } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { academyEnabled } from "@/server/academy/access";
import { personalGoal, saveGoal } from "@/server/academy/goals";
import { goalSchema } from "@/server/academy/rules";
import { portalOrganization, portalSession } from "@/server/customer-portal/access";

async function handle(req: Request) {
  const org = await portalOrganization();
  const member = org && (await portalSession(org));
  const deny = () => apiError(403, "forbidden", "Acesso indisponível.");
  if (!member || !(await academyEnabled(member.org))) return deny();
  if (req.method === "POST") {
    if (!mismoOrigen(req)) return deny();
    const parsed = await parseBody(req, goalSchema);
    if (!parsed.ok) return parsed.response;
    if (!(await saveGoal(member, parsed.data))) return deny();
  }
  return Response.json(await personalGoal(member), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export const GET = handle;
export const POST = handle;

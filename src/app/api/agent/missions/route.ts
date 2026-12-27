import { withAuth, apiError, parseBody } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { canUseModule } from "@/lib/auth/crm-access";
import { missionCommand, type MissionCommand } from "@/lib/ai-missions";
import type { SessionContext } from "@/lib/auth/session";
import { runMission, MissionError } from "@/server/ai/missions";
async function handle(s: SessionContext, command: MissionCommand) {
  try {
    return Response.json(await runMission(s, command), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof MissionError)
      return apiError(e.status, "mission", e.message);
    throw e;
  }
}
const denied = () =>
  apiError(403, "permission", "Acesso restrito ao proprietário.");
export const GET = withAuth(async (s, _req: Request) =>
  s.role === "owner" && canUseModule(s, "agent")
    ? handle(s, { op: "load" })
    : denied(),
);
export const POST = withAuth(async (s, req: Request) => {
  if (
    !mismoOrigen(req) ||
    s.role !== "owner" ||
    !canUseModule(s, "agent", true)
  )
    return denied();
  const p = await parseBody(req, missionCommand);
  return p.ok ? handle(s, p.data) : p.response;
});

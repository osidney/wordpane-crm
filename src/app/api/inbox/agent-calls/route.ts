import { withAuth, apiError } from "@/lib/api";
import { canReadConversation } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
import { callPage } from "@/server/ai/agent-calls";

export const GET = withAuth(async (s, req: Request) => {
  const id = new URL(req.url).searchParams.get("thread");
  if (
    !id ||
    id.length > 200 ||
    !canUseModule(s, "inbox") ||
    !(await canReadConversation(s, id))
  )
    return apiError(404, "missing", "Conversa indisponível.");
  return callPage(s.organizationId, id, req);
});

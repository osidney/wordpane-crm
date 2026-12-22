import { getSql } from "@/lib/db";
import { apiError, parseBody } from "@/lib/api";
import { taskRoute } from "@/server/tasks/http";
import { prefs } from "@/lib/task-workspace";
import { z } from "zod";
export const PUT = taskRoute(async (s, req) => {
  if (Number(req.headers.get("content-length")) > 1500000)
    return apiError(413, "large", "Reduza os dados do quadro.");
  const input = await parseBody(
    req,
    z.object({ revision: z.number().int().nonnegative(), settings: prefs }),
  );
  if (!input.ok) return input.response;
  const serialized = JSON.stringify(input.data.settings);
  if (serialized.length > 1200000)
    return apiError(413, "large", "Reduza os dados do quadro.");
  const [row] =
    await getSql()`insert into crm_task_workspace(organization_id,member_id,settings) select organization_id,id,${serialized}::text::jsonb from member where user_id=${s.userId} and organization_id=${s.organizationId} and not team_invitation_pending
 on conflict(member_id) do update set settings=excluded.settings,revision=crm_task_workspace.revision+1,updated_at=now() where crm_task_workspace.revision=${input.data.revision} and crm_task_workspace.organization_id=excluded.organization_id returning revision`;
  return row
    ? Response.json(row)
    : apiError(
        409,
        "stale",
        "As preferências mudaram em outra aba. Recarregue a página.",
      );
});

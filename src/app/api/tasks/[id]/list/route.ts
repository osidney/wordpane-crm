import { z } from "zod";
import { parseBody } from "@/lib/api";
import { taskRoute, checkTaskId, type TaskParams } from "@/server/tasks/http";
import { setMyTaskList } from "@/server/tasks/service";

export const PUT = taskRoute(async (s, req, params: TaskParams) => {
  const input = await parseBody(req, z.object({ listId: z.uuid().nullable() }).strict());
  if (!input.ok) return input.response;
  await setMyTaskList(s, checkTaskId((await params.params).id), input.data.listId);
  return Response.json({ ok: true });
});

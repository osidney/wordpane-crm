import { checkTaskId, taskRoute, type TaskParams } from "@/server/tasks/http";
import { listSubtasks } from "@/server/tasks/service";

export const GET = taskRoute(async (s, _req, { params }: TaskParams) => {
  const items = await listSubtasks(s, checkTaskId((await params).id));
  return Response.json({ items });
});

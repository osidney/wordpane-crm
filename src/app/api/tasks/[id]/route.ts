import { parseBody } from "@/lib/api";
import { checkTaskId, taskRoute, type TaskParams } from "@/server/tasks/http";
import { patchInput } from "@/server/tasks/model";
import { taskDetails, patchTask } from "@/server/tasks/service";

export const GET = taskRoute(async (s, _req, { params }: TaskParams) =>
  Response.json(await taskDetails(s, checkTaskId((await params).id))),
);
export const PATCH = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const body = await parseBody(req, patchInput);
  if (!body.ok) return body.response;
  return Response.json({ task: await patchTask(s, id, body.data) });
});

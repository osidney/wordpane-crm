import { parseBody } from "@/lib/api";
import { checkTaskId, parseTaskBody, taskRoute, type TaskParams } from "@/server/tasks/http";
import { deleteInput, patchInput } from "@/server/tasks/model";
import { deleteTask, taskDetails, patchTask } from "@/server/tasks/service";

export const GET = taskRoute(async (s, _req, { params }: TaskParams) =>
  Response.json(await taskDetails(s, checkTaskId((await params).id))),
);
export const PATCH = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const body = await parseTaskBody(req, patchInput);
  if (!body.ok) return body.response;
  return Response.json({ task: await patchTask(s, id, body.data, body.attachments) });
});

export const DELETE = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const body = await parseBody(req, deleteInput);
  if (!body.ok) return body.response;
  await deleteTask(s, id, body.data.revision);
  return new Response(null, { status: 204 });
});

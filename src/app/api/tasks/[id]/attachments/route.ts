import { readTaskFiles } from "@/server/tasks/attachments";
import { checkTaskId, taskRoute, type TaskParams } from "@/server/tasks/http";
import { attachTaskFiles, listTaskFiles } from "@/server/tasks/service";

export const GET = taskRoute(async (s, _req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  return Response.json({ attachments: await listTaskFiles(s, id) });
});

export const POST = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const files = await readTaskFiles(req, false);
  const attachments = await attachTaskFiles(s, id, files.attachments);
  return Response.json({ attachment: attachments[0], attachments }, { status: 201 });
});

import { readUpload } from "@/server/tasks/attachments";
import { checkTaskId, taskRoute, type TaskParams } from "@/server/tasks/http";
import { attachTaskFile } from "@/server/tasks/service";

export const POST = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const attachment = await attachTaskFile(s, id, await readUpload(req));
  return Response.json({ attachment }, { status: 201 });
});

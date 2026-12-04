import { z } from "zod";
import { parseBody } from "@/lib/api";
import { checkTaskId, taskRoute, type TaskParams } from "@/server/tasks/http";
import { addTaskComment } from "@/server/tasks/service";

export const POST = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const parsed = await parseBody(
    req,
    z.object({ body: z.string().trim().min(1).max(8000) }).strict(),
  );
  if (!parsed.ok) return parsed.response;
  return Response.json(
    { comment: await addTaskComment(s, id, parsed.data.body) },
    { status: 201 },
  );
});

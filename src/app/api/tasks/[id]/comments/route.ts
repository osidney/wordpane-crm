import { z } from "zod";
import { checkTaskId, parseTaskBody, taskRoute, type TaskParams } from "@/server/tasks/http";
import { richTextInput } from "@/server/tasks/model";
import { addTaskComment, olderTaskComments } from "@/server/tasks/service";

export const POST = taskRoute(async (s, req, { params }: TaskParams) => {
  const id = checkTaskId((await params).id);
  const parsed = await parseTaskBody(
    req,
    z.object({ body: z.string().trim().max(8000), bodyHtml: richTextInput, mentions:z.array(z.string().min(1).max(200)).max(100).optional() }).strict(),
  );
  if (!parsed.ok) return parsed.response;
  return Response.json(
    { comment: await addTaskComment(s, id, parsed.data.body, parsed.data.mentions, parsed.data.bodyHtml, parsed.attachments) },
    { status: 201 },
  );
});

export const GET = taskRoute(async (s, req, {params}: TaskParams) => {
  const before = checkTaskId(new URL(req.url).searchParams.get("before") ?? "");
  return Response.json(await olderTaskComments(s,checkTaskId((await params).id),before));
});

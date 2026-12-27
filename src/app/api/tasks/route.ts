import { apiError } from "@/lib/api";
import { parseTaskBody, taskRoute } from "@/server/tasks/http";
import { createInput, scopeSchema } from "@/server/tasks/model";
import { listTasks, createTask } from "@/server/tasks/service";

export const GET = taskRoute(async (s, req) => {
  const scope = scopeSchema.safeParse(
    new URL(req.url).searchParams.get("scope") ?? "mine",
  );
  if (!scope.success)
    return apiError(422, "scope", "Confira o filtro das tarefas.");
  return Response.json(await listTasks(s, scope.data, { includeParent: true }));
});
export const POST = taskRoute(async (s, req) => {
  const body = await parseTaskBody(req, createInput);
  if (!body.ok) return body.response;
  return Response.json(
    { task: await createTask(s, body.data, body.attachments) },
    { status: 201 },
  );
});

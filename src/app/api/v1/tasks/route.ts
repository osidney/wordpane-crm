import { apiError, parseBody } from "@/lib/api";
import { integrationAllows } from "@/lib/integration-permissions";
import { withApiKey } from "@/server/api-v1/handler";
import { tasksEnabled } from "@/server/tasks/access";
import { createInput, scopeSchema, TaskError } from "@/server/tasks/model";
import { createTask, listTasks } from "@/server/tasks/service";
import { TaskLinkError } from "@/server/tasks/sources";
import { z } from "zod";

const input = createInput.pick({ title: true, description: true, dueAt: true, reminderMinutes: true, requestId: true })
  .extend({ contactId: z.string().min(1).max(200).optional(), leadId: z.string().min(1).max(200).optional() });
const linkPaths = { contact: "/api/v1/contacts", lead: "/api/v1/leads" };
const disabled = () => apiError(404, "disabled", "Ative o módulo de tarefas.");
const headers = { "Cache-Control": "private, no-store" };

export const GET = withApiKey("read", async (session, req: Request) => {
  if (!await tasksEnabled(session.organizationId)) return disabled();
  const params = new URL(req.url).searchParams;
  const scope = scopeSchema.safeParse(params.get("scope") ?? "mine");
  const limit = z.coerce.number().int().min(1).max(100).safeParse(params.get("limit") ?? 50);
  if (!scope.success || !limit.success) return apiError(422, "filter", "Confira o filtro e o limite de tarefas.");
  const { items } = await listTasks(session, scope.data);
  return Response.json({
    items: items.slice(0, limit.data).map(({ links: _links, participantIds: _participants, ...task }) => task),
    total: items.length,
  }, { headers });
});

export const POST = withApiKey("operate", async (session, req: Request) => {
  if (!await tasksEnabled(session.organizationId)) return disabled();
  const body = await parseBody(req, input);
  if (!body.ok) return body.response;
  const { contactId, leadId, ...task } = body.data;
  const links = [
    ...(contactId ? [{ kind: "contact" as const, id: contactId }] : []),
    ...(leadId ? [{ kind: "lead" as const, id: leadId }] : []),
  ];
  if (links.some(link => !integrationAllows(session.integrationScopes, linkPaths[link.kind], "GET"))) {
    return apiError(403, "insufficient_scope", "Esta integração não pode acessar o registro vinculado.");
  }
  try {
    return Response.json({ task: await createTask(session, { ...task, links }) }, { status: 201, headers });
  } catch (error) {
    if (error instanceof TaskError) return apiError(error.status, "task", error.message);
    if (error instanceof TaskLinkError) return apiError(422, "task_link", error.message);
    throw error;
  }
});

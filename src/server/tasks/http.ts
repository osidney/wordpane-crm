import { z } from "zod";
import { withAuth, apiError } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { mismoOrigen } from "@/server/oauth/puerta";
import { tasksEnabled } from "./access";
import { TaskError } from "./model";
import { TaskLinkError } from "./sources";

export function taskRoute<T extends unknown[]>(
  handler: (s: SessionContext, req: Request, ...args: T) => Promise<Response>,
) {
  return withAuth(async (s, req: Request, ...args: T) => {
    if (!(await tasksEnabled(s.organizationId)))
      return apiError(404, "disabled", "Ative o módulo de tarefas.");
    if (req.method !== "GET" && !mismoOrigen(req))
      return apiError(403, "origin", "Origem não autorizada.");
    try {
      const result = await handler(s, req, ...args);
      result.headers.set("Cache-Control", "private, no-store");
      return result;
    } catch (error) {
      if (error instanceof TaskError)
        return apiError(error.status, "task", error.message);
      if (error instanceof TaskLinkError)
        return apiError(422, "task_link", error.message);
      throw error;
    }
  });
}
export type TaskParams = { params: Promise<{ id: string }> };
export function checkTaskId(id: string) {
  if (!z.uuid().safeParse(id).success)
    throw new TaskError(404, "Tarefa não encontrada.");
  return id;
}

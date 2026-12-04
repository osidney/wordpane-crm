import { z } from "zod";
import { parseBody } from "@/lib/api";
import { taskRoute } from "@/server/tasks/http";
import { createTaskList, myTaskLists } from "@/server/tasks/lists";

export const GET = taskRoute(async (s) => Response.json({ lists: await myTaskLists(s) }));
export const POST = taskRoute(async (s, req) => {
  const input = await parseBody(req, z.object({ name: z.string().trim().min(1).max(80) }).strict());
  if (!input.ok) return input.response;
  return Response.json({ list: await createTaskList(s, input.data.name) }, { status: 201 });
});

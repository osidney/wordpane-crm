import { taskRoute } from "@/server/tasks/http";
import { searchTaskLinks, TaskLinkError } from "@/server/tasks/sources";
export const GET = taskRoute(async (s, req) => {
  const p = new URL(req.url).searchParams,
    q = p.get("q")?.trim() ?? "",
    id = p.get("id") ?? undefined;
  if (q.length > 200 || (id && id.length > 8192))
    throw new TaskLinkError("Pesquisa muito longa.");
  return Response.json({
    items: await searchTaskLinks(
      s.organizationId,
      s.userId,
      p.get("kind") ?? "contact",
      q,
      id,
      s,
    ),
  });
});

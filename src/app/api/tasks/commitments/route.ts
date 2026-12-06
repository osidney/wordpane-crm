import { taskRoute } from "@/server/tasks/http";
import { personalCommitments } from "@/server/tasks/commitments";
export const GET = taskRoute(async (s, req) => {
  const p = new URL(req.url).searchParams;
  return Response.json(
    await personalCommitments(
      s.organizationId,
      s.userId,
      p.get("from"),
      p.get("to"),
      p.get("upcoming") === "all",
      s,
    ),
  );
});

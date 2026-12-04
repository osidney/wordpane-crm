import { fenceRoute } from "@/server/clientfence/http";
import { linkedProfiles } from "@/server/clientfence/enrichment";

export const GET = fenceRoute(true, async (session, req: Request) => {
  const after = new URL(req.url).searchParams.get("after") || "";
  return Response.json(await linkedProfiles(session.organizationId,after));
});

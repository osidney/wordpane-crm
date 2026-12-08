import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { recoveryDraft } from "@/server/my-day/recovery";

export const GET = withAuth(async (session, req: Request, ctx: {params: Promise<{id:string}>}) => {
  const {id} = await ctx.params;
  const key = z.uuid().safeParse(new URL(req.url).searchParams.get("id"));
  const draft = key.success ? await recoveryDraft(session,id,key.data,todayInTz(new Date(),await businessTimezone(session.organizationId))) : null;
  return draft ? Response.json({draft},{headers:{"Cache-Control":"private, no-store"}})
    : apiError(404,"unavailable","O rascunho de retomada está indisponível.");
});

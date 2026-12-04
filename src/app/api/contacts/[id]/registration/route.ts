import { apiError, withAuth } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { issueRegistration } from "@/server/contact-registration";
import { ContactProfileError } from "@/server/contact-profile";
export const POST = withAuth(
  async (s, req: Request, ctx: { params: Promise<{ id: string }> }) => {
    if (
      req.headers.get("sec-fetch-site") === "cross-site" ||
      (req.headers.get("origin") &&
        req.headers.get("origin") !== new URL(getEnv().APP_BASE_URL).origin)
    )
      return apiError(403, "origin", "Origem inválida.");
    try {
      return Response.json(
        await issueRegistration(s.organizationId, (await ctx.params).id),
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (e) {
      if (e instanceof ContactProfileError)
        return apiError(e.status, "contact", e.message);
      throw e;
    }
  },
);

import { createHash } from "node:crypto";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { getSql } from "@/lib/db";

export const digestAccess = (value: string) => createHash("sha256").update(value).digest("hex");

// No public Better Auth path. The POST handler supplies the browser Origin header.
export function platformLogin() {
  return { id: "wordpane-platform", endpoints: {
    consumePlatformTicket: createAuthEndpoint({
      method: "POST", body: z.object({ticket:z.string().length(43),origin:z.string().url()}),
    }, async ctx => {
      const sql = getSql();
      const [owner] = await sql`update platform_access p set ticket=null,ticket_until=null
        from member m,"user" u where p.ticket=${digestAccess(ctx.body.ticket)}
        and p.ticket_until>now() and p.origin=${ctx.body.origin} and p.subject is not null
        and m.organization_id=p.org and m.user_id=p.owner and m.role='owner'
        and not m.team_invitation_pending and u.id=m.user_id and u.email=p.email
        returning p.owner`;
      if (!owner) throw new APIError("UNAUTHORIZED");
      const user = await ctx.context.internalAdapter.findUserById(owner.owner);
      if (!user) throw new APIError("UNAUTHORIZED");
      const session = await ctx.context.internalAdapter.createSession(user.id);
      if (!session) throw new APIError("INTERNAL_SERVER_ERROR");
      await setSessionCookie(ctx, {session,user});
      return ctx.json({ok:true});
    }),
  }};
}

import { createAuthEndpoint, APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { exchange, redeemGrant } from "./native-grants";

/** No path: only the validated /api/app/exchange handler can call this endpoint. */
export function nativeLogin() {
  return {
    id: "crm-native-login",
    endpoints: {
      exchangeNative: createAuthEndpoint({
        method: "POST", body: exchange,
      }, async ctx => {
        const grant = await redeemGrant(ctx.body);
        const user = grant && await ctx.context.internalAdapter.findUserById(grant.userId);
        if (!user) throw new APIError("UNAUTHORIZED", { message: "Autorização inválida ou expirada." });
        const session = await ctx.context.internalAdapter.createSession(user.id);
        if (!session || !("activeOrganizationId" in session) || session.activeOrganizationId !== grant.org) {
          if (session) await ctx.context.internalAdapter.deleteSession(session.token);
          throw new APIError("FORBIDDEN", { message: "Não foi possível confirmar a empresa." });
        }
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true, expiresAt: session.expiresAt.toISOString() });
      }),
    },
  };
}

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { APIError, createAuthEndpoint, formCsrfMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { sendAccountEmail } from "@/server/mail/smtp";
import { mismoOrigen } from "@/server/oauth/puerta";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const codeSchema = z.string().regex(/^\d{6}$/);
const windowMs = 15 * 60_000;

function digest(org: string, userId: string, email: string, code: string) {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET)
    .update(JSON.stringify(["crm-email-login", org, userId, email, code]))
    .digest("hex");
}

function enforceRateLimit(request: Request | undefined, action: "request" | "verify", email: string) {
  if (!request || !mismoOrigen(request)) throw new APIError("FORBIDDEN");
  const allowedIp = checkRateLimit(`email-login:${action}:${clientIp(request.headers)}`, {
    max: action === "request" ? 10 : 30, windowMs,
  });
  const allowedAddress = checkRateLimit(`email-login:${action}:address:${email}`, {
    max: action === "request" ? 3 : 15, windowMs,
  });
  if (!allowedIp.allowed || !allowedAddress.allowed) {
    throw new APIError("TOO_MANY_REQUESTS", { message: "Muitas tentativas. Aguarde antes de tentar novamente." });
  }
}

async function issueCode(email: string) {
  const db = getSql();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const issued = await db.begin(async tx => {
    const [account] = await tx<{ org: string; userId: string; name: string }[]>`
      select m.organization_id as org, u.id as "userId", u.name
      from "user" u
      join member m on m.user_id=u.id and not m.team_invitation_pending
      join smtp_settings s on s.organization_id=m.organization_id and s.enabled and s.pin_login_enabled
      where u.email=${email} limit 1 for share of s,m,u`;
    if (!account) return;
    const hashed = digest(account.org, account.userId, email, code);
    const [saved] = await tx`
      insert into login_email_code (organization_id,user_id,digest,expires_at)
      values(${account.org},${account.userId},${hashed},now()+interval '10 minutes')
      on conflict (organization_id,user_id) do update set digest=excluded.digest,issued_at=now(),
        expires_at=excluded.expires_at,attempts=0
      where login_email_code.issued_at<=now()-interval '60 seconds'
      returning user_id`;
    return saved ? { ...account, hashed } : undefined;
  });
  if (!issued) return;

  const delivered = await sendAccountEmail({
    kind: "loginCode", org: issued.org, to: email, name: issued.name, code,
    url: new URL("/login", getEnv().APP_BASE_URL).href,
  }).catch(() => false);
  if (!delivered) {
    await db`delete from login_email_code where organization_id=${issued.org}
      and user_id=${issued.userId} and digest=${issued.hashed}`;
  }
}

async function consumeCode(email: string, code: string) {
  return getSql().begin(async tx => {
    const [record] = await tx<{ org: string; userId: string; digest: string }[]>`
      select c.organization_id as org, c.user_id as "userId", c.digest
      from "user" u
      join member m on m.user_id=u.id and not m.team_invitation_pending
      join smtp_settings s on s.organization_id=m.organization_id and s.enabled and s.pin_login_enabled
      join login_email_code c on c.organization_id=m.organization_id and c.user_id=u.id
      where u.email=${email} and c.expires_at>now() and c.attempts<5
      limit 1 for update of c`;
    if (!record) return null;

    const expected = digest(record.org, record.userId, email, code);
    const matches = timingSafeEqual(Buffer.from(record.digest, "hex"), Buffer.from(expected, "hex"));
    if (!matches) {
      await tx`update login_email_code set attempts=attempts+1 where organization_id=${record.org} and user_id=${record.userId}`;
      return null;
    }
    await tx`delete from login_email_code where organization_id=${record.org} and user_id=${record.userId}`;
    return record.userId;
  });
}

export function emailLogin() {
  return {
    id: "crm-email-login",
    endpoints: {
      requestEmailLoginCode: createAuthEndpoint("/login-code/request", {
        method: "POST", body: z.object({ email: emailSchema }), use: [formCsrfMiddleware],
      }, async ctx => {
        enforceRateLimit(ctx.request, "request", ctx.body.email);
        after(() => issueCode(ctx.body.email).catch(() => console.warn("[acesso] falha ao preparar o código por e-mail.")));
        return ctx.json({ ok: true });
      }),
      verifyEmailLoginCode: createAuthEndpoint("/login-code/verify", {
        method: "POST", body: z.object({ email: emailSchema, code: codeSchema }), use: [formCsrfMiddleware],
      }, async ctx => {
        enforceRateLimit(ctx.request, "verify", ctx.body.email);
        const userId = await consumeCode(ctx.body.email, ctx.body.code);
        const user = userId ? await ctx.context.internalAdapter.findUserById(userId) : null;
        if (!user) throw new APIError("UNAUTHORIZED", { message: "Código inválido ou expirado." });
        const session = await ctx.context.internalAdapter.createSession(user.id);
        if (!session) throw new APIError("INTERNAL_SERVER_ERROR", { message: "Não foi possível entrar agora." });
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true });
      }),
    },
  };
}

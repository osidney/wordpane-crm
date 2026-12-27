import { platformLogin } from "@/server/auth/platform-login";
import { after } from "next/server";
import { and, eq, like } from "drizzle-orm";
import { invitationDelivery } from "@/server/mail/team-links";
import { sendAccountEmail } from "@/server/mail/smtp";
import { AsyncLocalStorage } from "node:async_hooks";
import { timingSafeEqual, createHash } from "node:crypto";
import { PRODUCT_NAME } from "@/lib/brand";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { hostOnlyAuthCookies, strictBrowserAuthEnabled } from "@/lib/auth/browser-boundary";
import { AUTH_RATE_LIMIT, checkRateLimit, clientIp } from "@/lib/rate-limit";
import {
  onUserCreated,
  resolveActiveOrganizationId,
  resolveMembership,
} from "@/server/auth/on-signup";
import { isPublicSignupAllowed, needsInstallation } from "@/server/auth/registration";
import { emailLogin } from "@/server/auth/email-login";
import { nativeLogin } from "@/server/auth/native-login";

/**
 * Contexto interno del proceso: permite que el alta de cuentas de equipo
 * (owner → API) atraviese el gate de registro cerrado. No es alcanzable
 * desde fuera: solo envuelve llamadas server-side.
 */
const globalForSignup = globalThis as unknown as {
  __wordpanecrmInternalSignup?: AsyncLocalStorage<boolean>;
};

// En globalThis: los módulos pueden evaluarse más de una vez (una por ruta en
// dev) y todas las copias deben compartir el mismo contexto.
function internalSignupContext(): AsyncLocalStorage<boolean> {
  if (!globalForSignup.__wordpanecrmInternalSignup) {
    globalForSignup.__wordpanecrmInternalSignup = new AsyncLocalStorage<boolean>();
  }
  return globalForSignup.__wordpanecrmInternalSignup;
}

export function runInternalSignup<T>(fn: () => Promise<T>): Promise<T> {
  return internalSignupContext().run(true, fn);
}

function isInternalSignup(): boolean {
  return internalSignupContext().getStore() === true;
}

const RATE_LIMITED_PATHS = new Set(["/sign-in/email", "/sign-up/email"]);

function createAuth() {
  const env = getEnv();
  return betterAuth({
    appName: PRODUCT_NAME,
    baseURL: env.APP_BASE_URL,
    secret: env.BETTER_AUTH_SECRET,
    ...(strictBrowserAuthEnabled() ? { advanced: hostOnlyAuthCookies(env.APP_BASE_URL) } : {}),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        organization: schema.organization,
        member: schema.member,
        invitation: schema.invitation,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        const invitation = invitationDelivery.getStore();
        if (invitation?.platformRelay) {
          if (invitation.recovery && invitation.userId === user.id && invitation.platformRelay.email === user.email) {
            invitation.platformRelay.token = token;
          }
          return;
        }
        const url = new URL("/redefinir-senha", env.APP_BASE_URL);
        url.searchParams.set("token", token);
        if (invitation?.userId === user.id) {
          if (!invitation.recovery) url.searchParams.set("convite", "1");
          invitation.delivered = await sendAccountEmail({
            org: invitation.org, to: user.email, name: user.name, url: url.href, kind: invitation.recovery ? "reset" : "invitation",
          }).catch(() => false);
          return;
        }
        after(async () => {
          const member = await resolveMembership(user.id);
          if (member) await sendAccountEmail({
            org: member.organizationId, to: user.email, name: user.name, url: url.href, kind: "reset",
          }).catch(() => false);
        });
      },
      onPasswordReset: async ({ user }) => {
        const db = getDb();
        await db.transaction(async tx => {
          const owners=await tx.select({org:schema.member.organizationId}).from(schema.member)
            .where(and(eq(schema.member.userId,user.id),eq(schema.member.role,"owner")));
          for(const {org} of owners)await tx.insert(schema.platformAccess).values({org,owner:user.id,email:user.email})
            .onConflictDoUpdate({target:schema.platformAccess.org,set:{subject:null,origin:null,linkedAt:null,
              pairing:null,pairingUntil:null,ticket:null,ticketUntil:null}});
          await tx.update(schema.member)
            .set({ teamInvitationPending: false })
            .where(and(eq(schema.member.userId, user.id), eq(schema.member.teamInvitationPending, true)));
          await tx.delete(schema.verification)
            .where(and(eq(schema.verification.value, user.id), like(schema.verification.identifier, "reset-password:%")));
        });
      },
    },
    plugins: [organization({ creatorRole: "owner" }), emailLogin(), nativeLogin(), platformLogin()],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Rate limit por IP en login/registro (FR-062): 10 / 10 min → 429.
        if (RATE_LIMITED_PATHS.has(ctx.path)) {
          const ip = clientIp(ctx.headers);
          const result = checkRateLimit(`${ctx.path}:${ip}`, AUTH_RATE_LIMIT);
          if (!result.allowed) {
            throw new APIError("TOO_MANY_REQUESTS", {
              message: "Demasiados intentos; espera unos minutos",
            });
          }
        }
        if (ctx.path === "/request-password-reset" && !invitationDelivery.getStore()) {
          const { allowed } = checkRateLimit(`password-reset:${clientIp(ctx.headers)}`, { max: 12, windowMs: 15 * 60 * 1000 });
          if (!allowed) throw new APIError("TOO_MANY_REQUESTS", { message: "Muitas tentativas. Aguarde alguns minutos." });
          const email = typeof ctx.body?.email === "string" ? ctx.body.email.trim().toLowerCase() : "";
          if (email && !checkRateLimit(`password-reset-account:${email}`, { max: 3, windowMs: 15 * 60 * 1000 }).allowed)
            return ctx.json({ status: true });
        }
        // Registro público cerrado tras la primera organización (FR-060).
        if (ctx.path === "/sign-up/email") {
          const token = process.env.SETUP_TOKEN;
          if (token && !isInternalSignup() && (await needsInstallation())) {
            const digest = (value: string) => createHash("sha256").update(value).digest();
            if (!timingSafeEqual(digest(token), digest(ctx.headers?.get("x-setup-token") ?? "")))
              throw new APIError("FORBIDDEN", { message: "Código de instalação inválido." });
          }
          if (!isInternalSignup() && !(await isPublicSignupAllowed())) {
            throw new APIError("FORBIDDEN", {
              message:
                "O cadastro está encerrado. Esta instalação já tem uma empresa.",
            });
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await onUserCreated(user.id, user.name);
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const organizationId = await resolveActiveOrganizationId(
              session.userId
            );
            return {
              data: { ...session, activeOrganizationId: organizationId },
            };
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __wordpanecrmAuth?: Auth };

export function getAuth(): Auth {
  if (!globalForAuth.__wordpanecrmAuth) globalForAuth.__wordpanecrmAuth = createAuth();
  return globalForAuth.__wordpanecrmAuth;
}

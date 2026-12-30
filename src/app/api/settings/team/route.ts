import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { mismoOrigen } from "@/server/oauth/puerta";
import { sendAccountEmail, smtpEnabled } from "@/server/mail/smtp";
import { invitationDelivery } from "@/server/mail/team-links";
import { profilePhoto } from "@/server/profile-photo";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getAuth } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { createBody, invitationResponse } from "@/server/team-invites/http";
import { createTeamAccount } from "@/server/team-invites/service";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  const db = getDb();
  const members = await db
    .select({
      id: schema.member.id,
      role: schema.member.role,
      userId: schema.member.userId,
      invitationPending: schema.member.teamInvitationPending,
      createdAt: schema.member.createdAt,
      name: schema.user.name,
      email: schema.user.email,
      image: schema.user.image,
    })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(scoped(schema.member.organizationId, session.organizationId));
  return Response.json({
    smtpEnabled: session.role === "owner" && await smtpEnabled(session.organizationId),
    canManage: session.role === "owner",
    members: members.map((m) => ({
      id: m.id,
      role: m.role,
      editable: m.userId !== session.userId && m.role !== "owner" && (session.role === "owner" || m.role !== "admin"),
      invitationPending: m.invitationPending,
      name: m.name,
      email: m.email,
      photo: profilePhoto(m.email, m.image),
      createdAt: m.createdAt.toISOString(),
    })),
  });
});

async function deliverInvitation(org: string, userId: string, email: string) {
  const delivery = { org, userId, delivered: false };
  try {
    await invitationDelivery.run(delivery, () => getAuth().api.requestPasswordReset({ body: { email } }));
  } catch {
    // A conta continua pendente. O proprietário pode reenviar pela lista.
  }
  return delivery.delivered ? "accepted" : "failed";
}

export const POST = withAuth((session, req: Request) => invitationResponse(async () => {
  if (session.role !== "owner" || !mismoOrigen(req))
    return apiError(403, "forbidden", "Apenas o proprietário pode criar contas.");

  const body = await parseBody(req, createBody);
  if (!body.ok) return body.response;

  const org = session.organizationId;
  const smtp = await smtpEnabled(org);
  const invited = body.data.password === undefined;
  if (invited && !smtp) return apiError(409, "smtp_required", "Ative o SMTP para enviar convites por e-mail.");
  const { email } = body.data;
  const userId = await createTeamAccount(session, body.data);

  const delivery = invited
    ? await deliverInvitation(org, userId, email)
    : smtp
      ? await sendAccountEmail({
        org, kind: "welcome", to: email, name: body.data.name,
        url: new URL("/login", getEnv().APP_BASE_URL).href,
      }).then(sent => sent ? "accepted" : "failed", () => "failed")
      : "disabled";
  return Response.json({ ok: true, delivery }, { status: 201 });
}));

export const PATCH = withAuth(async (session, req: Request) => {
  if (session.role !== "owner" || !mismoOrigen(req))
    return apiError(403, "forbidden", "Apenas o proprietário pode enviar convites.");
  const body = await parseBody(req, z.object({ memberId: z.string().min(1).max(160) }));
  if (!body.ok) return body.response;
  const org = session.organizationId;
  const [target] = await getDb().select({ userId: schema.member.userId, email: schema.user.email })
    .from(schema.member).innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(scoped(schema.member.organizationId, org, eq(schema.member.id, body.data.memberId), eq(schema.member.teamInvitationPending, true)));
  if (!target) return apiError(404, "missing", "Convite pendente não encontrado.");
  if (!await smtpEnabled(org)) return apiError(409, "smtp_required", "Ative o SMTP para enviar convites por e-mail.");
  if (!checkRateLimit(`team-invite:${org}:${target.userId}`, { max: 1, windowMs: 60_000 }).allowed)
    return apiError(429, "rate_limit", "Aguarde um minuto antes de reenviar.");
  const delivery = await deliverInvitation(org, target.userId, target.email);
  return delivery === "accepted" ? Response.json({ delivery })
    : apiError(502, "smtp_error", "O servidor SMTP não aceitou o convite. Confira a configuração e tente novamente.");
});

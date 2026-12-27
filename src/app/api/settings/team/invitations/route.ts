import { apiError, withAuth } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { invitationId, invitationResponse, invitationWrite, issueBody } from "@/server/team-invites/http";
import { issueInvitation, listInvitations, revokeInvitation } from "@/server/team-invites/service";

export const dynamic = "force-dynamic";

function ownerRoute(handler: (session: SessionContext, req: Request) => Promise<Response>) {
  return withAuth((session, req: Request) => invitationResponse(async () => {
    if (session.role !== "owner")
      return apiError(403, "forbidden", "Apenas o proprietário pode gerenciar convites.");
    return handler(session, req);
  }));
}

export const GET = ownerRoute(async session =>
  Response.json({ invitations: await listInvitations(session) }));

export const POST = ownerRoute((session, req) =>
  invitationWrite(req, issueBody, async data =>
    Response.json(await issueInvitation(session, data), { status: "id" in data ? 200 : 201 }),
  { ownerId: session.userId }));

export const DELETE = ownerRoute((session, req) =>
  invitationWrite(req, invitationId, async ({ id }) => {
    await revokeInvitation(session, id);
    return new Response(null, { status: 204 });
  }, { ownerId: session.userId }));

import { invitationResponse, invitationWrite, previewBody } from "@/server/team-invites/http";
import { previewInvitation } from "@/server/team-invites/service";

export function POST(req: Request) {
  return invitationResponse(() =>
    invitationWrite(req, previewBody, async ({ token }) =>
      Response.json(await previewInvitation(token)), "preview"));
}

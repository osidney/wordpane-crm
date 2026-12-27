import { acceptBody, invitationResponse, invitationWrite } from "@/server/team-invites/http";
import { acceptInvitation } from "@/server/team-invites/service";

export function POST(req: Request) {
  return invitationResponse(() =>
    invitationWrite(req, acceptBody, async data => {
      await acceptInvitation(data);
      return Response.json({ ok: true });
    }, "accept"));
}

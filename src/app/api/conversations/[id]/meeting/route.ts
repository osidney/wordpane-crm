import { withAuth } from "@/lib/api";
import { agendaDisabledResponse, agendaEnabled } from "@/server/agenda/flag";
import { conversationMeeting } from "@/server/agenda/meeting-progress";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, _request: Request, { params }: { params: Promise<{ id: string }> }) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  const { id } = await params;
  const meeting = id && id.length <= 128 ? await conversationMeeting(session, id) : null;
  return Response.json(meeting, { headers: { "Cache-Control": "private, no-store" } });
});

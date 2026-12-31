import { apiError, withAuth } from "@/lib/api";
import { agendaDisabledResponse, agendaEnabled } from "@/server/agenda/flag";
import { meetingHistory } from "@/server/agenda/meeting-progress";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, _request: Request, { params }: { params: Promise<{ id: string }> }) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  const { id } = await params;
  const history = id && id.length <= 128 ? await meetingHistory(session, id) : null;
  if (!history) return apiError(404, "not_found", "Reunião indisponível.");
  return Response.json(history, { headers: { "Cache-Control": "private, no-store" } });
});

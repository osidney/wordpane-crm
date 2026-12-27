import { apiError, parseBody, withAuth } from "@/lib/api";
import { teamQuery, teamRead, teamSend } from "@/lib/team-messages";
import {
  readTeamMessages, sendTeamMessage, teamHistory, teamPeers, teamUnread,
} from "@/server/team/messages";

export const dynamic = "force-dynamic";

function reply(value: unknown) {
  if (value === null) return apiError(404, "unavailable", "Conversa indisponível.");
  return Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
}

export const GET = withAuth(async (session, request: Request) => {
  const parsed = teamQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "invalid_query", "Consulta inválida.");
  const query = parsed.data;
  if ("peer" in query) return reply(await teamHistory(session, query.peer, query.before));
  if ("summary" in query) return reply(await teamUnread(session));
  return reply(await teamPeers(session));
});

export const POST = withAuth(async (session, request: Request) => {
  const input = await parseBody(request, teamSend);
  if (!input.ok) return input.response;
  return reply(await sendTeamMessage(session, input.data));
});

export const PATCH = withAuth(async (session, request: Request) => {
  const input = await parseBody(request, teamRead);
  if (!input.ok) return input.response;
  return reply(await readTeamMessages(session, input.data));
});

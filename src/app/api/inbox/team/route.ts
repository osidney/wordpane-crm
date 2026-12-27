import { apiError, parseBody, withAuth } from "@/lib/api";
import { teamQuery, teamPatch, teamPost } from "@/lib/team-messages";
import {
  readTeamMessages, sendTeamMessage, teamHistory, teamPeers, teamUnread, teamWorkspace,
} from "@/server/team/messages";
import {
  createTeamGroup, readTeamGroupMessages, sendTeamGroupMessage, teamGroupHistory,
} from "@/server/team/groups";

export const dynamic = "force-dynamic";

function reply(value: unknown) {
  if (value === null) return apiError(404, "unavailable", "Conversa indisponível.");
  return Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
}

export const GET = withAuth(async (session, request: Request) => {
  const parsed = teamQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "invalid_query", "Consulta inválida.");
  const query = parsed.data;
  if ("workspace" in query) return reply(await teamWorkspace(session));
  if ("group" in query) return reply(await teamGroupHistory(session, query.group, query.before));
  if ("peer" in query) return reply(await teamHistory(session, query.peer, query.before));
  if ("summary" in query) return reply(await teamUnread(session));
  return reply(await teamPeers(session));
});

export const POST = withAuth(async (session, request: Request) => {
  const input = await parseBody(request, teamPost);
  if (!input.ok) return input.response;
  if ("memberIds" in input.data) return reply(await createTeamGroup(session, input.data));
  if ("group" in input.data) return reply(await sendTeamGroupMessage(session, input.data));
  return reply(await sendTeamMessage(session, input.data));
});

export const PATCH = withAuth(async (session, request: Request) => {
  const input = await parseBody(request, teamPatch);
  if (!input.ok) return input.response;
  if ("group" in input.data) return reply(await readTeamGroupMessages(session, input.data));
  return reply(await readTeamMessages(session, input.data));
});

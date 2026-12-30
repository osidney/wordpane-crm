import { apiError, parseBody, withAuth } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  journeyData,
  journeyMutation,
  mayManageJourneys,
  mutateJourney,
} from "@/server/email-marketing/journey";

const denied = () =>
  apiError(
    403,
    "forbidden",
    "Para gerenciar fluxos, confira as permissões de campanhas, contatos, tarefas e funis.",
  );

export const GET = withAuth(async (session) => {
  if (!mayManageJourneys(session)) return denied();
  return Response.json(await journeyData(session.organizationId), {
    headers: { "Cache-Control": "no-store" },
  });
});
export const POST = withAuth(async (session, request: Request) => {
  if (!mismoOrigen(request) || !mayManageJourneys(session)) return denied();
  const body = await parseBody(request, journeyMutation);
  if (!body.ok) return body.response;
  const result = await mutateJourney(session, body.data);
  if ("error" in result) return apiError(result.status, "journey", result.error);
  return Response.json(result);
});

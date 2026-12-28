import { apiError, parseBody } from "@/lib/api";
import { companyRoute } from "@/server/prospecting/company-http";
import { changeRadar, radarFeed } from "@/server/prospecting/radar";
import { radarInput, radarQuery } from "@/server/prospecting/radar-model";

export const GET = companyRoute(async (session, req) => {
  const query = radarQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return apiError(422, "radar", "Confira os filtros do radar.");
  return Response.json(await radarFeed(session, query.data), { headers: {"Cache-Control":"private, no-store"} });
});

export const POST = companyRoute(async (session, req) => {
  const parsed = await parseBody(req, radarInput);
  if (!parsed.ok) return parsed.response;
  return Response.json(await changeRadar(session, parsed.data));
});

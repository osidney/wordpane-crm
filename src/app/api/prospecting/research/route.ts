import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { companyRoute } from "@/server/prospecting/company-http";
import { researchHistory, startResearch, type ResearchTarget } from "@/server/prospecting/research";
import { researchInput } from "@/server/prospecting/research-model";

function target(req: Request): ResearchTarget | null {
  const params = new URL(req.url).searchParams;
  const company = params.get("company");
  const lead = params.get("lead");
  if (company && !lead && z.uuid().safeParse(company).success) return { company };
  if (lead && !company && /^[A-Za-z0-9_-]{1,200}$/.test(lead)) return { lead };
  return null;
}

export const GET = companyRoute(async (session, req) => {
  const subject = target(req);
  if (!subject) return apiError(422, "invalid_query", "Informe a empresa ou a negociação.");
  return Response.json(await researchHistory(session, subject), { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = companyRoute(async (session, req) => {
  const subject = target(req);
  if (!subject) return apiError(422, "invalid_query", "Informe a empresa ou a negociação.");
  const body = await parseBody(req, researchInput);
  if (!body.ok) return body.response;
  return Response.json(await startResearch(session, subject, body.data), { status: 202 });
});

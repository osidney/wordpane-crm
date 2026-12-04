import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { companyRoute } from "@/server/prospecting/company-http";
import {
  enrichmentHistory,
  startEnrichment,
  reviewEnrichment,
} from "@/server/prospecting/enrichment";
import {
  enrichmentInput,
  reviewInput,
} from "@/server/prospecting/enrichment-model";

export const GET = companyRoute(async (s, req) => {
  const id = new URL(req.url).searchParams.get("company");
  if (id !== null && !z.uuid().safeParse(id).success)
    return apiError(422, "invalid_query", "Informe a empresa.");
  return Response.json(
    await enrichmentHistory(s.organizationId, id, canConfigure(s.role)),
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const POST = companyRoute(async (s, req) => {
  if (!canConfigure(s.role))
    return apiError(
      403,
      "permission",
      "Somente administradores podem autorizar este custo.",
    );
  const body = await parseBody(req, enrichmentInput);
  if (!body.ok) return body.response;
  return Response.json(
    await startEnrichment(s.organizationId, s.userId, body.data),
    { status: 202 },
  );
});
export const PATCH = companyRoute(async (s, req) => {
  const body = await parseBody(req, reviewInput);
  if (!body.ok) return body.response;
  return Response.json(
    await reviewEnrichment(s.organizationId, s.userId, body.data),
  );
});

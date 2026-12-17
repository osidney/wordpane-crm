import { parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";
import { attemptReview } from "@/server/prospecting/attempt-review";
import { reviewSchema } from "@/lib/attempt-review";
import { z } from "zod";
export const GET = companyRoute(async (s, _req, { params }: CompanyParams) => {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return invalidId();
  return Response.json(
    await attemptReview(s.organizationId, s.userId, canConfigure(s.role), id),
    { headers: { "Cache-Control": "no-store" } },
  );
});
export const PATCH = companyRoute(async (s, req, { params }: CompanyParams) => {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return invalidId();
  const body = await parseBody(req, reviewSchema);
  if (!body.ok) return body.response;
  return Response.json(
    await attemptReview(
      s.organizationId,
      s.userId,
      canConfigure(s.role),
      id,
      body.data,
    ),
  );
});

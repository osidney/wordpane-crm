import { z } from "zod";
import { parseBody } from "@/lib/api";
import { companyDetails, patchCompany } from "@/server/prospecting/companies";
import { patchSchema } from "@/server/prospecting/company-model";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";

export const GET = companyRoute(
  async (session, _req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    return Response.json({
      company: await companyDetails(session.organizationId, id),
    });
  },
);
export const PATCH = companyRoute(
  async (session, req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    const body = await parseBody(req, patchSchema);
    if (!body.ok) return body.response;
    return Response.json({
      company: await patchCompany(session.organizationId, id, body.data),
    });
  },
);

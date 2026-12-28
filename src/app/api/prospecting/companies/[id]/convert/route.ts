import { z } from "zod";
import { parseBody } from "@/lib/api";
import { convertSchema } from "@/server/prospecting/company-model";
import { checkCommercialAccess } from "@/server/prospecting/commercial-batch";
import { convertCompany } from "@/server/prospecting/company-conversion";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";

export const POST = companyRoute(
  async (session, req, { params }: CompanyParams) => {
    checkCommercialAccess(session, true);
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    const body = await parseBody(req, convertSchema);
    if (!body.ok) return body.response;
    const result = await convertCompany(
      session.organizationId,
      session.userId,
      id,
      body.data,
    );
    return Response.json(result, { status: result.created ? 201 : 200 });
  },
);

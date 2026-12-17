import { canConfigure } from "@/lib/auth/roles";
import { z } from "zod";
import { cadencePlan } from "@/server/prospecting/cadence";
import { parseBody } from "@/lib/api";
import { cadenceSchema } from "@/lib/prospect-cadence";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";

export const GET = companyRoute(
  async (session, _req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    return Response.json(await cadencePlan(session.organizationId, id));
  },
);
export const PATCH = companyRoute(
  async (session, req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    const body = await parseBody(req, cadenceSchema);
    if (!body.ok) return body.response;
    return Response.json(
      await cadencePlan(
        session.organizationId,
        id,
        body.data,
        canConfigure(session.role) ? undefined : session.userId,
      ),
    );
  },
);

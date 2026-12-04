import { z } from "zod";
import { parseBody } from "@/lib/api";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";
import { setDiscoveryRemoved } from "@/server/prospecting/companies";

const input = z.object({ searchId: z.uuid(), removed: z.boolean() }).strict();
export const PATCH = companyRoute(
  async (session, req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    const body = await parseBody(req, input);
    if (!body.ok) return body.response;
    return Response.json(
      await setDiscoveryRemoved(
        session.organizationId,
        id,
        body.data.searchId,
        body.data.removed,
      ),
    );
  },
);

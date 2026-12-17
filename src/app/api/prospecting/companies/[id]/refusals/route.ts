import { z } from "zod";
import { parseBody } from "@/lib/api";
import {
  companyRefusals,
  refusalSchema,
} from "@/server/prospecting/cadence-refusals";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";

export const GET = companyRoute(
  async (session, _req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    return Response.json(await companyRefusals(session, id), {
      headers: { "Cache-Control": "private, no-store" },
    });
  },
);
export const POST = companyRoute(
  async (session, req, { params }: CompanyParams) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    const body = await parseBody(req, refusalSchema);
    if (!body.ok) return body.response;
    return Response.json(await companyRefusals(session, id, body.data));
  },
);

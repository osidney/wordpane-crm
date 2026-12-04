import { companyReport } from "@/server/prospecting/company-report";
import { companyRoute } from "@/server/prospecting/company-http";
export const GET = companyRoute(async (session) =>
  Response.json(await companyReport(session.organizationId)),
);

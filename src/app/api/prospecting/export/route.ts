import { parseBody } from "@/lib/api";
import { companyRoute } from "@/server/prospecting/company-http";
import { exportInput, exportProspects } from "@/server/prospecting/export";

export const POST = companyRoute(async (session, req) => {
  const parsed = await parseBody(req,exportInput);
  if (!parsed.ok) return parsed.response;
  return exportProspects(session,parsed.data);
});

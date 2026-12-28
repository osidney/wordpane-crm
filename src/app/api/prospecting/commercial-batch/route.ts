import { parseBody } from "@/lib/api";
import { commercialCommand } from "@/lib/prospect-commercial";
import {
  commercialOptions,
  convertSelection,
} from "@/server/prospecting/commercial-batch";
import { companyRoute } from "@/server/prospecting/company-http";

export const GET = companyRoute(async (session) =>
  Response.json(await commercialOptions(session), {
    headers: { "Cache-Control": "private, no-store" },
  }),
);

export const POST = companyRoute(async (session, req) => {
  const parsed = await parseBody(req, commercialCommand);
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;
  const input = {
    ids: data.ids,
    labelIds: data.labelIds,
    ownerIds: data.ownerIds,
    deal: data.deal,
  };
  const result = await convertSelection(
    session,
    input,
    data.action === "apply"
      ? { requestId: data.requestId, revision: data.revision }
      : undefined,
  );
  return Response.json(result);
});

import { parseBody } from "@/lib/api";
import { proposalInput } from "@/lib/proposals";
import { documentRoute } from "@/server/proposals/http";
import { listProposals, saveProposal } from "@/server/proposals/service";
export const GET = documentRoute(async (s, req) =>
  Response.json({
    proposals: await listProposals(
      s.organizationId,
      new URL(req.url).searchParams.get("contactId"),
    ),
  }),
);
export const POST = documentRoute(async (s, req) => {
  const result = await parseBody(req, proposalInput);
  if (!result.ok) return result.response;
  return Response.json(
    await saveProposal(s.organizationId, s.userId, result.data),
    { status: 201 },
  );
});

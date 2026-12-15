import { apiError, withAuth, parseBody } from "@/lib/api";
import { z } from "zod";
import { financeSchema } from "@/lib/agent-finance";
import { report, owners, saveFinance } from "@/server/ai/finance";
const denied = () =>
  apiError(403, "forbidden", "Apenas o proprietário pode consultar os custos.");
async function view(org: string) {
  return Response.json(
    { ...(await report(org)), owners: await owners(org) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export const GET = withAuth(async (s) =>
  s.role === "owner" ? view(s.organizationId) : denied(),
);
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const b = await parseBody(
    req,
    z.strictObject({
      revision: z.int().nonnegative(),
      settings: financeSchema,
    }),
  );
  if (!b.ok) return b.response;
  if (!(await saveFinance(s.organizationId, b.data.revision, b.data.settings)))
    return apiError(
      409,
      "stale",
      "Atualize os dados e confira os destinatários antes de salvar.",
    );
  return view(s.organizationId);
});

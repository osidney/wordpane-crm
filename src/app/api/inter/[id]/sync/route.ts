import { interRoute, result } from "@/server/inter/access";
import { getCharge } from "@/server/inter/read";
import { syncCharge } from "@/server/inter/sync";
export const POST = interRoute(async (s, _req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  await getCharge(s, id);
  await syncCharge(s.organizationId, id, true);
  return result({ charge: await getCharge(s, id) });
});

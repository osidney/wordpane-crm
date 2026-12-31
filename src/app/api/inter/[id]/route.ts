import { interRoute, result } from "@/server/inter/access";
import { getCharge } from "@/server/inter/read";
export const GET = interRoute(async (s, _req: Request, { params }: { params: Promise<{ id: string }> }) =>
  result({ charge: await getCharge(s, (await params).id) }),
);

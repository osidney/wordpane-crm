import { input, interRoute, result } from "@/server/inter/access";
import { listCharges } from "@/server/inter/read";
import { chargeInput } from "@/server/inter/input";
import { createCharge } from "@/server/inter/charges";
export const GET = interRoute(async (s, req: Request) =>
  result(await listCharges(s, new URL(req.url).searchParams)),
);
export const POST = interRoute(async (s, req: Request) =>
  result({ charge: await createCharge(s, chargeInput.parse(await input(req))) }),
);

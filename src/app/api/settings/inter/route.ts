import { configure, settingsInput } from "@/server/inter/connections";
import { input, interRoute, result } from "@/server/inter/access";

export const POST = interRoute(async (s, req: Request) =>
  result(await configure(s.organizationId, settingsInput.parse(await input(req, 70000)))),
);

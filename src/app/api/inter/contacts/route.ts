import { canUseModule } from "@/lib/auth/crm-access";
import { interRoute, result, InterProblem } from "@/server/inter/access";
import { contacts } from "@/server/inter/contacts";

export const GET = interRoute(async (s, req: Request) => {
  if (!canUseModule(s, "finance", true)) throw new InterProblem("Sem autorização para criar cobranças.", 403);
  const p = new URL(req.url).searchParams;
  return result({
    contacts: await contacts(s, p.get("id")?.slice(0, 128) ?? null, p.get("q")?.trim().slice(0, 100)),
  });
});

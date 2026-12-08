import { apiError, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { agroCatalog } from "@/server/agro/service";
import { proposalsEnabled } from "@/server/proposals/access";
import { verticalActive } from "@/server/verticals/access";

export const GET = withAuth(async (actor, request: Request) => {
  const org = actor.organizationId;
  if (!canUseModule(actor,"agro") || !canUseModule(actor,"proposals") || !canUseModule(actor,"inbox") ||
      !await verticalActive(org,"agro") || !await proposalsEnabled(org))
    return apiError(404,"disabled","Catálogo Agro indisponível.");
  const search = (new URL(request.url).searchParams.get("busca") ?? "").trim().slice(0,100);
  return Response.json({ products: await agroCatalog(org,search,true) }, { headers: {"Cache-Control":"private, no-store"} });
});

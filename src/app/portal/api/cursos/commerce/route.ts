import { parseBody, apiError } from "@/lib/api";
import { commerceEnabled } from "@/server/commerce-access";
import { academyEnabled } from "@/server/academy/access";
import { CommerceError } from "@/lib/commerce";
import { mismoOrigen } from "@/server/oauth/puerta";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { school, buy, checkout, offers } from "@/server/academy/commerce";
async function handle(req: Request) {
  const org = await portalOrganization(),
    m = org && (await portalSession(org));
  if (!org || !m || !(await academyEnabled(org)))
    return apiError(403, "forbidden", "Acesso indisponível.");
  const manager = m.role === "manager" && (await commerceEnabled(org));
  if (req.method === "POST") {
    if (!manager || !mismoOrigen(req))
      return apiError(403, "forbidden", "Apenas gestores podem contratar.");
    if (
      !checkRateLimit("academy-checkout:" + org + ":" + m.id, {
        max: 8,
        windowMs: 60000,
      }).allowed
    )
      return Response.json({ error: "Aguarde um minuto." }, { status: 429 });
    const input = await parseBody(req, buy);
    if (!input.ok) return input.response;
    try {
      return Response.json({ id: await checkout(m, input.data) });
    } catch (e) {
      if (e instanceof CommerceError)
        return Response.json({ error: e.message }, { status: 409 });
      throw e;
    }
  }
  return Response.json(
    { brand: await school(org), offers: manager ? await offers(org) : [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export const GET = handle;
export const POST = handle;

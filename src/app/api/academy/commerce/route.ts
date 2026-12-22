import { withAuth, parseBody, apiError } from "@/lib/api";
import { commerceAdmin, commerceEnabled } from "@/server/commerce-access";
import { academyEnabled } from "@/server/academy/access";
import { CommerceError } from "@/lib/commerce";
import { mismoOrigen } from "@/server/oauth/puerta";
import { getSql } from "@/lib/db";
import { school, save, saveSchool } from "@/server/academy/commerce";
const handle = withAuth(async (s, req: Request) => {
  const org = s.organizationId,
    db = getSql();
  if (
    !commerceAdmin(s) ||
    !(await academyEnabled(org)) ||
    (req.method === "POST" && !mismoOrigen(req))
  )
    return apiError(403, "forbidden", "Acesso indisponível.");
  const enabled = await commerceEnabled(org);
  if (req.method === "POST") {
    const input = await parseBody(req, save);
    if (!input.ok) return input.response;
    if (input.data.action === "offer" && !enabled)
      return apiError(403, "forbidden", "Serviços desativados.");
    try {
      await saveSchool(org, input.data);
    } catch (e) {
      if (e instanceof CommerceError)
        return Response.json({ error: e.message }, { status: 409 });
      throw e;
    }
  }
  const plans = enabled
    ? await db`select p.id,p.data->>'name' as name,p.data->>'cycle' as cycle,(p.data->>'price')::int as price,a.revision,a.enabled,a.coupon,a.percent,a.expires::text,array(select course_id from academy_package k where k.organization_id=p.organization_id and k.plan_id=p.id) as courses from commerce_plan p left join academy_offer a on a.organization_id=p.organization_id and a.plan_id=p.id where p.organization_id=${org} order by name`
    : [];
  const courses =
    await db`select id,data->>'title' as title from academy_course where organization_id=${org} order by title`;
  return Response.json(
    { plans, courses, enabled, brand: await school(org) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const GET = handle;
export const POST = handle;

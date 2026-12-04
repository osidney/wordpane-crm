import { withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";

export const GET = withAuth(async (session, req: Request) => {
  const id = new URL(req.url).searchParams.get("contact");
  if (!id || id.length > 200) return Response.json({ items: [] });
  const items = await getSql()`select c.id,c.name,c.unit from prospect_company c
    join settings_module sm on sm.organization_id=c.organization_id and sm.module='prospecting'
    where c.organization_id=${session.organizationId} and c.contact_id=${id} order by c.name,c.unit,c.id`;
  return Response.json({ items });
});

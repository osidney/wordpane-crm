import { getSql } from "@/lib/db";
import { withApiSettingsAuth } from "@/server/api-v1/ajustes";

export const GET = withApiSettingsAuth(async session => {
  const requests = await getSql()`select r.id::text,credential_name as name,credential_type as type,method,endpoint,status,
    r.created_at as "createdAt",u.name as actor from crm_integration_request r
    left join "user" u on u.id=r.actor_id where r.organization_id=${session.organizationId}
    order by r.id desc limit 50`;
  return Response.json({ requests }, { headers: { "Cache-Control": "private, no-store" } });
});

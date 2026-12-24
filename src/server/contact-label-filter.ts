import { sql } from "drizzle-orm";
import { schema } from "@/lib/db";
export function contactLabelFilter(url: URL) {
  const ids = url.searchParams.getAll("label");
  if (!ids.length) return;
  if (ids.length > 20 || ids.some((id) => !/^[-0-9a-f]{36}$/i.test(id)))
    return sql`false`;
  return sql.join(
    ids.map(
      (id) =>
        sql`exists(select 1 from crm_contact_label x join crm_label l2 on l2.organization_id=x.organization_id and l2.id=x.label_id and not l2.archived where x.organization_id=${schema.contact.organizationId} and x.contact_id=${schema.contact.id} and x.label_id::text=${id})`,
    ),
    sql` and `,
  );
}

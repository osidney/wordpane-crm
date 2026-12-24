import {contactLabelFilter} from "@/server/contact-label-filter"
import { asc, isNull } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { contactScope } from "@/server/access/scope";

function cell(value: string | null) {
  const content = value ?? "";
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(content) ? "'" + content : content;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export const GET = withAuth(async (session,req:Request) => {
  if (!canUseModule(session, "contacts") || !hasPermission(session, "exportContacts"))
    return apiError(403, "permission", "Seu perfil não permite exportar contatos.");

  const { contact } = schema;
  const rows = await getDb().select({ name: contact.name, phone: contact.phone, channel: contact.channel })
    .from(contact)
    .where(scoped(contact.organizationId, session.organizationId, isNull(contact.archivedAt), contactScope(session),contactLabelFilter(new URL(req.url))))
    .orderBy(asc(contact.name), asc(contact.id));
  const csv = ["Nome,Telefone,Canal", ...rows.map(row => [row.name, row.phone, row.channel].map(cell).join(","))].join("\r\n");
  return new Response("\uFEFF" + csv, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contatos.csv"',
    },
  });
});

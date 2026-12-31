import { desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { InterPayer } from "@/lib/inter";
import type { SessionContext } from "@/lib/auth/session";
import { contactScope } from "@/server/access/scope";
import { notLabContact } from "@/server/analytics/shared";
import { readContactProfile } from "@/server/contact-profile";
import { readProfile } from "@/server/asaas/profile";
import { InterProblem } from "./access";

export async function contacts(s: SessionContext, id: string | null, q = ""): Promise<InterPayer[]> {
  const c = schema.contact;
  const list = await getDb()
    .select({ contactId: c.id, name: c.name, phone: c.phone })
    .from(c)
    .where(
      scoped(
        c.organizationId,
        s.organizationId,
        isNull(c.archivedAt),
        notLabContact(c.id),
        contactScope(s),
        id
          ? eq(c.id, id)
          : q
            ? sql`strpos(lower(concat_ws(' ',${c.name},${c.phone})),lower(${q}))>0`
            : undefined,
      ),
    )
    .orderBy(desc(c.updatedAt), c.id)
    .limit(20);
  // A busca não inclui os documentos e endereços das pessoas sugeridas.
  if (id && list[0]) {
    const profile =
      (await readProfile(s.organizationId, id)) ?? (await readContactProfile(s.organizationId, id))?.profile;
    const item = list[0];
    if (profile)
      return [
        {
          contactId: id,
          name: ("name" in profile ? profile.name : profile.companyName) || item.name,
          phone: item.phone || ("phone" in profile ? profile.phone : null),
          email: profile.email || null,
          document: profile.cpfCnpj,
          address: profile.address,
          number: profile.addressNumber,
          complement: profile.complement,
          district: profile.province,
          city: profile.city,
          state: profile.state,
          zip: profile.postalCode,
        },
      ];
  }
  return list.map((c) => ({
    ...c,
    email: null,
    document: "",
    address: "",
    number: "",
    complement: "",
    district: "",
    city: "",
    state: "",
    zip: "",
  }));
}
export async function requirePayer(s: SessionContext, id: string) {
  const [row] = await contacts(s, id);
  if (!row) throw new InterProblem("Contato indisponível para esta empresa ou equipe.", 404);
  return row;
}

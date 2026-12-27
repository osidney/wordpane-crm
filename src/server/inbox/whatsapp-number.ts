import { and, inArray, notLike, or, sql } from "drizzle-orm";
import { schema, type getDb } from "@/lib/db";
import { PRIMARY_UAZ, uazIdentity } from "@/lib/uaz-account";

// O WhatsApp pode conservar o identificador de celular anterior ao nono dígito.
// Ordenar sempre do mesmo jeito também serializa cadastros concorrentes.
export function whatsappNumbers(phone: string) {
  const match = /^(55[1-9]\d)9?([6-9]\d{7})$/.exec(phone);
  if (!match) return [phone];
  const [, prefix, mobile] = match;
  return [`${prefix}9${mobile}`, `${prefix}${mobile}`];
}

export async function lockWhatsappNumber(
  tx: Pick<ReturnType<typeof getDb>, "execute">, org: string, account: string, phone: string,
) {
  const key = uazIdentity(account, whatsappNumbers(phone)[0]!);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org + ":contact-number:" + key},0))`);
}

export function whatsappNumberMatch(account: string, phone: string) {
  const numbers = whatsappNumbers(phone);
  const c = schema.contact;
  return or(
    inArray(c.waIdentity, numbers.map(number => uazIdentity(account, number))),
    and(
      inArray(c.phone, numbers),
      notLike(c.waIdentity, "%@g.us"),
      notLike(c.waIdentity, "wame:%"),
      account === PRIMARY_UAZ
        ? notLike(c.waIdentity, "uazacct:%")
        : sql`split_part(${c.waIdentity}, ':', 2)=${account} and ${c.waIdentity} like 'uazacct:%'`,
    ),
  )!;
}

// Em duplicatas antigas, manter o histórico ativo mais antigo como referência.
export const whatsappContactOrder = () => [
  sql`${schema.contact.archivedAt} is not null`, schema.contact.createdAt, schema.contact.id,
];

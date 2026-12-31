import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { payable } from "./payable";
import { validLink } from "./identity";
import { interLocal } from "./flag";
import { connection, credentials } from "./connections";
import { getInterPdf } from "./client";

export type PaymentParams = { id: string; token: string };
export async function publicInvoice({ id, token }: PaymentParams) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^[-_a-zA-Z0-9]{43}$/.test(token))
    return null;
  const sql = getSql();
  // O identificador público determina a organização. Nenhum dado do pagador sai neste endpoint.
  const [owner] =
    await sql`select organization_id from inter_charge where id=${id}`;
  if (!owner || !validLink(owner.organization_id, id, token)) return null;
  const [row] =
    await sql`select b.state,b.reference,b.amount_cents,b.description,b.due_date::text as due,b.environment,
 b.provider_id,b.simulated,b.payment_codes,${payable(sql)} as payable,
 o.name as business from inter_charge b join organization o on o.id=b.organization_id
 join settings_module m on m.organization_id=b.organization_id and m.module='inter'
 where b.id=${id} and b.organization_id=${owner.organization_id} and b.simulated=${interLocal()}`;
  if (!row) return null;
  const available = Boolean(row.payable);
  const codes =
    available && row.payment_codes
      ? (JSON.parse(decryptSecret(row.payment_codes as EncryptedValue)) as {
          line: string;
          pix: string | null;
        })
      : null;
  return {
    business: String(row.business),
    description: String(row.description),
    amount: Number(row.amount_cents),
    due: String(row.due),
    reference: String(row.reference),
    paid: row.state === "paid",
    available,
    codes,
    environment: row.environment as "production" | "sandbox",
    simulated: Boolean(row.simulated),
    org: String(owner.organization_id),
    providerId: row.provider_id as string | null,
  };
}
export async function publicPdf(params: PaymentParams) {
  const invoice = await publicInvoice(params);
  if (!invoice?.codes || !invoice.providerId || invoice.simulated) return null;
  const conn = await connection(invoice.org, invoice.environment);
  if (!conn) return null;
  return getInterPdf(credentials(conn), invoice.providerId);
}

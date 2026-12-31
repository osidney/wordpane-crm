import type { TransactionSql } from "postgres";
import { documentHash } from "@/server/inter/identity";
import { FiscalError, type Config } from "./provider";

// The same source must still be paid when the draft is saved and when the DPS
// is reserved. Match the actual tax recipient, not just the contact's name.
export async function lockInterPayment(
  tx: TransactionSql,
  org: string,
  paymentRef: string,
  environment: Config["environment"],
  contactId: string,
  amount: number,
  document?: string,
) {
  const [payment] = await tx`
    select i.document_hash from inter_charge i
    join contact c on c.organization_id=i.organization_id and c.id=i.contact_id
    join settings_module m on m.organization_id=i.organization_id and m.module='inter'
    where i.organization_id=${org} and i.environment=${environment}
      and i.id=${paymentRef.slice("inter:".length)} and i.contact_id=${contactId}
      and c.archived_at is null and i.state='paid' and i.paid_at is not null
      and not i.simulated and i.provider_id is not null
      and i.amount_cents=${amount}
    for share of i, c, m`;
  if (!payment)
    throw new FiscalError(
      "Confira o módulo Banco Inter, a baixa, o ambiente e os dados da cobrança.",
    );
  if (!document || !payment.document_hash || payment.document_hash !== documentHash(org, document))
    throw new FiscalError(
      "Confira a ficha de faturamento. O CPF ou CNPJ do tomador deve ser o mesmo da cobrança do Inter.",
    );
}

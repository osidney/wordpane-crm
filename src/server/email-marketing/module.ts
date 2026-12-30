import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";

export class MarketingError extends Error {}

// Durante uma gravação, a remoção do módulo aguarda o fim da transação.
// Se o DELETE do catálogo chegou primeiro, a consulta já retorna sem a linha.
export async function emailMarketingEnabled(org: string, tx?: TransactionSql): Promise<boolean> {
  const sql = tx ?? getSql();
  const [row] = await sql`select 1 from settings_module
    where organization_id=${org} and module='email_marketing' ${tx ? sql`for share` : sql``}`;
  return !!row;
}

export async function requireEmailMarketing(tx: TransactionSql, org: string) {
  if (!(await emailMarketingEnabled(org, tx)))
    throw new MarketingError("Ative o módulo E-mail Marketing nesta empresa.");
}

// O catálogo chama esta função na mesma transação, após remover a instalação.
// Retomar uma campanha ou jornada é uma ação explícita, mesmo após reinstalar.
export async function pauseEmailMarketing(tx: TransactionSql, org: string) {
  await tx`update email_marketing_settings set enabled=false,updated_at=now()
    where organization_id=${org} and enabled`;
  await tx`update email_marketing_campaigns set previous_state=state,state='paused',updated_at=now()
    where organization_id=${org} and state in ('scheduled','running','testing','review')`;
  await tx`update email_marketing_journeys set active=false,revision=revision+1,updated_at=now()
    where organization_id=${org} and active`;
}

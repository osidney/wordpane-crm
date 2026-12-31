import type { getSql } from "@/lib/db";

// Fatura, PDF e painel só liberam o pagamento com o último retorno válido do banco.
// A consulta chama a tabela inter_charge de b.
export function payable(sql: ReturnType<typeof getSql>) {
  return sql`(b.state='open' and b.due_date>=(now() at time zone 'America/Sao_Paulo')::date
    and (b.simulated or (b.issue is null and b.payment_codes is not null
      and b.verified_at>=now()-interval '1 hour')))`;
}

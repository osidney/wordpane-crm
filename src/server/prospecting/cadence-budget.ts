import { z } from "zod";
import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import type { Channel } from "@/lib/prospect-cadence";
import { CompanyError } from "./company-model";

const cents = z.int().min(0).max(100000000).nullable();
export const budgetSchema = z.strictObject({
  revision: z.int().nonnegative(),
  whatsapp: cents,
  email: cents,
  call: cents,
  ceiling: cents,
});
export type Budget = z.infer<typeof budgetSchema>;
export async function changeBudget(s: SessionContext, input: Budget) {
  if (!canConfigure(s.role))
    throw new CompanyError(
      403,
      "Apenas a administração pode ajustar os custos.",
    );
  const sql = getSql();
  const [updated] =
    input.revision === 0
      ? await sql`insert into prospect_cadence_budget(organization_id,whatsapp,email,"call",ceiling) values(${s.organizationId},${input.whatsapp},${input.email},${input.call},${input.ceiling}) on conflict do nothing returning revision`
      : await sql`update prospect_cadence_budget set revision=revision+1, whatsapp=${input.whatsapp},email=${input.email},"call"=${input.call},ceiling=${input.ceiling} where organization_id=${s.organizationId} and revision=${input.revision} returning revision`;
  if (!updated)
    throw new CompanyError(409, "Os custos mudaram. Atualize a ficha.");
  return updated;
}
export function checkAmount(
  ceiling: number | null,
  used: number,
  missing: number,
  estimate: number | null,
) {
  if (ceiling === null) return null;
  if (estimate === null)
    return "A administração precisa informar a tarifa do canal antes de usar um limite por plano.";
  if (missing > 0)
    return "Informe o custo das tentativas sem preço antes de continuar.";
  if (used + estimate > ceiling)
    return "Esta ação ultrapassa o limite de custo do plano.";
  return null;
}
export async function quote(
  sql: TransactionSql | ReturnType<typeof getSql>,
  org: string,
  id: string,
  channel: Channel,
) {
  const [b] = await sql<
    Budget[]
  >`select revision,whatsapp,email,"call",ceiling from prospect_cadence_budget where organization_id=${org} for share`;
  const [usage] =
    await sql`select coalesce(sum(coalesce(e.final_cents,e.estimated_cents)),0) as used,count(*) filter(where e.final_cents is null and e.estimated_cents is null) as missing from prospect_cadence_execution e join prospect_company c on c.id=e.company_id and c.organization_id=e.organization_id and c.cadence_started_at=e.started_at where e.organization_id=${org} and e.company_id=${id}`;
  const estimate = b?.[channel] ?? null,
    ceiling = b?.ceiling ?? null,
    used = Number(usage?.used),
    missing = Number(usage?.missing);
  return {
    revision: b?.revision ?? 0,
    estimate,
    ceiling,
    used,
    missing,
    block: checkAmount(ceiling, used, missing, estimate),
  };
}
export async function history(s: SessionContext, id: string, page: number) {
  const sql = getSql(),
    org = s.organizationId;
  const [row] =
    await sql`select c.cadence_owner=m.id as assigned from prospect_company c join member m on m.organization_id=c.organization_id and m.user_id=${s.userId} where c.organization_id=${org} and c.id=${id}`;
  if (!row || (!canConfigure(s.role) && !row.assigned))
    throw new CompanyError(
      403,
      "Histórico exclusivo do responsável e da administração.",
    );
  const [budget] =
    await sql`select revision,whatsapp,email,"call",ceiling from prospect_cadence_budget where organization_id=${org}`;
  const items =
    await sql`select e.id,e.actor=${s.userId} as own,e.created_at,e.channel,e.estimated_cents,crm_cadence_delivery(e) as delivery from prospect_cadence_execution e where e.organization_id=${org} and e.company_id=${id} order by e.created_at desc,e.id desc limit 11 offset ${(page - 1) * 10}`;
  return {
    admin: canConfigure(s.role),
    budget: budget ?? {
      revision: 0,
      whatsapp: null,
      email: null,
      call: null,
      ceiling: null,
    },
    items: items.slice(0, 10),
    more: items.length > 10,
  };
}

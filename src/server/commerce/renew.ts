import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import type { PlanData } from "@/lib/commerce";
import { commerceEnabled } from "@/server/commerce-access";
import { todayInBrazil } from "@/server/asaas/types";
import { assemble } from "./service";

export async function prepararRenovacoes(org: string) {
  if (!(await commerceEnabled(org))) return;
  const sql = getSql(),
    today = todayInBrazil();
  const due = await sql<
    { id: string; ends_on: string; contact_id: string; snapshot: PlanData }[]
  >`
 select c.id,c.ends_on::text,c.contact_id,c.snapshot from commerce_contract c
 join contact p on p.id=c.contact_id and p.organization_id=c.organization_id and p.archived_at is null
 where c.organization_id=${org} and c.state='active' and (c.snapshot->>'autoRenew')::boolean
 and c.ends_on between ${today}::date and ${today}::date+30
 and (c.parent_id is null or c.is_renewal)
 and not exists(select 1 from commerce_contract r where r.organization_id=c.organization_id and r.parent_id=c.id and r.is_renewal)
 order by c.ends_on,c.id`;
  for (const row of due) {
    try {
      const id = randomUUID(),
        plan = { ...row.snapshot, setup: 0, trialDays: 0 };
      const terms = await assemble(
        org,
        row.contact_id,
        plan,
        row.ends_on,
        id,
        "Renovação do contrato " + row.id,
      );
      await sql`insert into commerce_contract(id,organization_id,contact_id,lead_id,plan_id,external_id,parent_id,is_renewal,state,snapshot,body,body_hash,starts_on,ends_on,minimum_until)
      select ${id},organization_id,contact_id,lead_id,plan_id,external_id,id,true,'pending',${JSON.stringify(plan)}::text::jsonb,${terms.body},${terms.hash},ends_on,${terms.end},${terms.minimum}
      from commerce_contract where organization_id=${org} and id=${row.id} and state='active'
      on conflict do nothing`;
    } catch {
      console.warn(
        "[contratos] Não foi possível preparar a renovação.",
        row.id,
      );
    }
  }
}

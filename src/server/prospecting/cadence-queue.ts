import { z } from "zod";
import { getSql } from "@/lib/db";
import type { Cadence } from "@/lib/prospect-cadence";
import { CompanyError } from "./company-model";

export const queueQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  owner: z.string().trim().max(200).default(""),
  period: z
    .enum(["today", "late", "future", "stopped", "all"])
    .default("today"),
});
export const queueAction = z.strictObject({
  id: z.uuid(),
  revision: z.int().nonnegative(),
  status: z.enum(["done", "skipped"]),
});
export type QueueItem = {
  id: string;
  name: string;
  owner: string | null;
  revision: number;
  step: Cadence["steps"][number];
  position: number;
  total: number;
  reason: string | null;
  late: boolean;
};
export type QueuePage = {
  items: QueueItem[];
  total: number;
  pageSize: number;
  timezone: string;
};
export async function dailyQueue(
  org: string,
  timezone: string,
  query: z.infer<typeof queueQuery>,
): Promise<QueuePage> {
  const sql = getSql(),
    pageSize = 10;
  const [data] = await sql<{ items: QueueItem[]; total: number }[]>`
 with active as materialized (
 select c.id,c.name,c.cadence_owner as owner,c.cadence_revision as revision,
 jsonb_array_length(c.cadence_steps) as total,next_step.position,next_step.step,
 (next_step.step->>'due')::timestamptz as due,crm_cadence_stop(c) as reason
 from prospect_company c
 cross join lateral (
 select e.step,e.position from jsonb_array_elements(c.cadence_steps) with ordinality as e(step,position)
 where e.step->>'status'='planned' order by e.position limit 1
 ) next_step
 where c.organization_id=${org} and c.cadence_steps<>'[]'::jsonb ${query.owner ? sql`and c.cadence_owner=${query.owner}` : sql``}
 ), filtered as (
 select *, due<now() as late from active
 where case ${query.period}::text
 when 'stopped' then reason is not null
 when 'late' then reason is null and due<now()
 when 'today' then reason is null and (due at time zone ${timezone})::date <= (now() at time zone ${timezone})::date
 when 'future' then reason is null and (due at time zone ${timezone})::date > (now() at time zone ${timezone})::date
 else reason is null end
 )
 select count(*)::int as total, coalesce((select jsonb_agg(to_jsonb(f)-'due' order by f.due,f.id)
 from (select * from filtered order by due,id limit ${pageSize} offset ${(query.page - 1) * pageSize}) f),'[]'::jsonb) as items from filtered`;
  return { ...data!, pageSize, timezone };
}

export async function progressQueue(
  org: string,
  user: string,
  manage: boolean,
  input: z.infer<typeof queueAction>,
) {
  return getSql().begin(async (tx) => {
    const [company] =
      await tx`select c.cadence_revision,c.cadence_owner,c.cadence_steps
 from prospect_company c where c.organization_id=${org} and c.id=${input.id} for update`;
    if (!company) throw new CompanyError(404, "Empresa não encontrada.");
    if (!manage) {
      const [allowed] =
        await tx`select 1 from member where organization_id=${org} and user_id=${user} and id=${company.cadence_owner} for share`;
      if (!allowed)
        throw new CompanyError(
          403,
          "Apenas o responsável ou a administração pode alterar esta etapa.",
        );
    }
    const index = (company.cadence_steps as Cadence["steps"]).findIndex(
      (s) => s.status === "planned",
    );
    if (index < 0 || company.cadence_revision !== input.revision)
      throw new CompanyError(
        409,
        "Esta etapa mudou. Confira a fila atualizada.",
      );
    const rows =
      await tx`update prospect_company c set cadence_steps=jsonb_set(cadence_steps,array[${String(index)}::text,'status'],to_jsonb(${input.status}::text)), cadence_revision=cadence_revision+1
 where c.organization_id=${org} and c.id=${input.id} and crm_cadence_stop(c) is null returning cadence_revision as revision`;
    if (!rows.length)
      throw new CompanyError(
        409,
        "Cadência interrompida. Consulte a ficha da empresa.",
      );
    return rows[0]!;
  });
}

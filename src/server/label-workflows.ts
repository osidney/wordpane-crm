import { sql } from "drizzle-orm";
import { getSql } from "@/lib/db";
import { moveLeadToStage } from "@/server/leads/stage-history";

// A fila só contém os IDs do evento. Os efeitos e a baixa do item pertencem à mesma transação.
export async function processLabelWorkflows(organizationId?: string) {
  const pg = getSql();
  const jobs = await pg<
    {
      org: string;
      id: string;
      lead: string | null;
      stage: string | null;
      target: string | null;
    }[]
  >`
 select j.organization_id org,j.id,j.lead_id lead,j.stage_id stage,r.config->>'move' target
 from crm_label_run j left join crm_label_workflow r on r.organization_id=j.organization_id and r.id=j.workflow_id and r.version=j.version and r.active
 where j.state='pending' ${organizationId ? pg`and j.organization_id=${organizationId}` : pg``}
 order by j.created_at,j.id limit 100`;
  for (const { org, id, lead, stage, target } of jobs) {
    try {
      if (!target) {
        await pg`select crm_workflow_execute(${org},${id})`;
        continue;
      }
      const result =
        lead &&
        stage &&
        (await moveLeadToStage({
          organizationId: org,
          leadId: lead,
          toStageId: target,
          expectedStageId: stage,
          source: "sistema",
          guard: async (tx) => {
            const [row] = await tx.execute(
              sql`select crm_workflow_execute(${org},${id},${target}) as ok`,
            );
            return row?.ok === true;
          },
        }));
      if (!result || !result.ok)
        await pg`update crm_label_run set state='skipped',summary='Negociação ou etapa incompatível',finished_at=now()
 where organization_id=${org} and id=${id} and state='pending'`;
    } catch {
      await pg`update crm_label_run set state='error',summary='Falha ao executar ações. Confira as configurações.',finished_at=now()
 where organization_id=${org} and id=${id} and state='pending'`;
    }
  }
  return jobs.length;
}

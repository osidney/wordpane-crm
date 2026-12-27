import type { ISql } from "postgres";
import { z } from "zod";

export const deliveryRevision = z.object({
  op: z.literal("reviseDelivery"),
  delivery: z.uuid(),
  project: z.uuid(),
  previous: z.enum(["draft", "changes"]),
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(4000),
  due: z.union([z.iso.date(), z.literal("")]).transform(value => value || null),
  artifact: z.string().trim().max(2048).refine(value => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }).transform(value => value || null),
});

// A versão corrigida só entra no portal no mesmo passo em que volta à aprovação.
export async function reviseDelivery(
  db: ISql, org: string, account: string, revision: z.infer<typeof deliveryRevision>,
) {
  const resubmit = revision.previous === "changes";
  const [saved] = await db`
    update agency_delivery d set title=${revision.title},description=${revision.description},
      artifact_url=${revision.artifact},due_date=${revision.due}::date,
      state=case when ${resubmit} then 'review' else 'draft' end,
      submitted_at=case when ${resubmit} then now() else d.submitted_at end
    from agency_project p
    where d.organization_id=${org} and p.organization_id=d.organization_id
      and p.account_id=${account} and p.id=d.project_id and p.id=${revision.project}
      and d.id=${revision.delivery} and d.state=${revision.previous}
      and (not ${resubmit} or (p.published and exists (
        select 1 from agency_contact ac join contact c
          on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
        where ac.organization_id=p.organization_id and ac.account_id=p.account_id and ac.role in ('main','approval')
      ) and exists (
        select 1 from settings_module sm where sm.organization_id=p.organization_id and sm.module='customer_portal'
      )))
    returning d.id`;
  if (!saved) return { error: resubmit
    ? "Confira se o projeto está compartilhado, se há um aprovador e se a entrega ainda aguarda ajustes."
    : "Este rascunho não está mais disponível. Atualize a página." };
  return { notice: resubmit ? "Entrega reenviada para aprovação." : "Rascunho atualizado." };
}

import { z } from "zod";
import type { SessionContext } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { CompanyError } from "./company-model";
import type { Channel } from "@/lib/prospect-cadence";

export type RefusalState = {
  admin: boolean;
  canRecord: boolean;
  targets: {
    channel: Channel;
    destination: string;
    refusal: string | null;
    since: string | null;
  }[];
};
export const refusalSchema = z.strictObject({
  channel: z.enum(["whatsapp", "email", "call"]),
  destination: z.string().trim().min(1).max(320),
  refusal: z.uuid().nullable(),
  evidence: z.string().trim().min(8).max(320),
  confirmed: z.literal(true),
});

export async function companyRefusals(
  session: SessionContext,
  id: string,
  input?: z.infer<typeof refusalSchema>,
): Promise<RefusalState> {
  const org = session.organizationId;
  return getSql().begin(async (tx) => {
    const [row] =
      await tx`select m.role,coalesce(c.cadence_owner,c.owner_id)=m.id assigned
    from prospect_company c join member m on m.organization_id=c.organization_id and m.user_id=${session.userId}
    where c.organization_id=${org} and c.id=${id} ${input ? tx`for update of c for share of m` : tx``}`;
    if (!row) throw new CompanyError(404, "Empresa não encontrada.");
    const admin = canConfigure(row.role) && canConfigure(session.role);
    const canRecord = admin || !!row.assigned;
    const targets = async () => tx<RefusalState["targets"]>`
    select v.channel,v.destination,r.id refusal,r.refused_at as since from prospect_company c
    cross join lateral (values
      ('whatsapp',crm_cadence_destination(c,'whatsapp')),
      ('email',crm_cadence_destination(c,'email')),
      ('call',crm_cadence_destination(c,'call'))
    ) v(channel,destination)
    left join lateral (select id,refused_at from prospect_cadence_refusal r
      where r.organization_id=c.organization_id and r.channel=v.channel and r.destination=v.destination
      and r.released_at is null order by refused_at desc,id desc limit 1) r on true
    where c.organization_id=${org} and c.id=${id} and length(v.destination) between 1 and 320`;
    if (input) {
      if (!canRecord || (input.refusal && !admin))
        throw new CompanyError(
          403,
          "Sem permissão para alterar o bloqueio de cadências.",
        );
      const current = (await targets()).find(
        (t) => t.channel === input.channel,
      );
      if (
        !current ||
        current.destination !== input.destination ||
        current.refusal !== input.refusal
      )
        throw new CompanyError(
          409,
          "O destino ou o bloqueio mudou. Atualize a ficha.",
        );
      if (input.refusal) {
        // A concurrent refusal must not be released by a stale browser confirmation.
        const changed =
          await tx`update prospect_cadence_refusal r set released_at=clock_timestamp(),released_by=${session.userId},evidence=${input.evidence}
         where organization_id=${org} and channel=${input.channel} and destination=${input.destination}
         and released_at is null and (refused_at,id)<=(select refused_at,id from prospect_cadence_refusal
           where organization_id=${org} and id=${input.refusal} and released_at is null)
         returning id`;
        if (!changed.some((r) => r.id === input.refusal))
          throw new CompanyError(
            409,
            "Bloqueio já alterado. Atualize a ficha.",
          );
      } else {
        await tx`insert into prospect_cadence_refusal(organization_id,channel,destination,actor,source)
         values(${org},${input.channel},${input.destination},${session.userId},${input.evidence})`;
      }
      await tx`update prospect_company set cadence_revision=cadence_revision+1 where organization_id=${org} and id=${id}`;
    }
    return { admin, canRecord, targets: await targets() };
  });
}

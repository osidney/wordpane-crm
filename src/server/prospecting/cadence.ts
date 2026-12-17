import { getSql } from "@/lib/db";
import { cadenceChecks, type Cadence } from "@/lib/prospect-cadence";
import { CompanyError, companyPhone } from "./company-model";
export async function cadencePlan(
  org: string,
  id: string,
  update?: Cadence,
  sellerUser?: string,
) {
  return getSql().begin(async (tx) => {
    const [row] =
      await tx`select crm_cadence_stop(c) as stop,cadence_steps,cadence_revision,cadence_owner,permissions,phone,whatsapp,email,status from prospect_company c where organization_id=${org} and id=${id} ${update ? tx`for update` : tx``}`;
    if (!row) throw new CompanyError(404, "Empresa não encontrada.");
    const phone = companyPhone(row.phone),
      whatsapp = companyPhone(row.whatsapp || row.phone);
    const [wa] =
      await tx`select allowed from wa_marketing_permission where organization_id=${org} and phone=${whatsapp}`;
    const checks = cadenceChecks({
      discarded: row.status === "discarded",
      phone,
      whatsapp,
      email: row.email,
      waAllowed: wa?.allowed ?? null,
      permissions: row.permissions,
    });
    if (!update)
      return {
        revision: row.cadence_revision,
        owner: row.cadence_owner,
        stop: row.stop,
        steps: row.cadence_steps,
        checks,
      };
    if (row.cadence_revision !== update.revision)
      throw new CompanyError(
        409,
        "O plano mudou. Reabra a ficha antes de editar.",
      );
    if (sellerUser) {
      const [seller] =
        await tx`select id from member where organization_id=${org} and user_id=${sellerUser} and id=${update.owner} for share`;
      if (!seller || (row.cadence_owner && row.cadence_owner !== seller.id))
        throw new CompanyError(
          403,
          "Apenas o responsável ou a administração pode alterar o plano.",
        );
    }
    if (row.stop && update.steps.length)
      throw new CompanyError(409, "Cadência interrompida. " + row.stop);
    const [member] =
      await tx`select id from member where organization_id=${org} and id=${update.owner} for share`;
    if (!member)
      throw new CompanyError(422, "Selecione um responsável da equipe.");
    // The plan records internal work only. Never enqueue a message or change consent.
    await tx`update prospect_company set cadence_started_at=case when ${update.steps.length > 0} then coalesce(cadence_started_at,clock_timestamp()) end,cadence_revision=cadence_revision+1,cadence_owner=${update.steps.length ? update.owner : null},cadence_steps=${JSON.stringify(update.steps)}::text::jsonb where organization_id=${org} and id=${id}`;
    return {
      ...update,
      stop: null,
      owner: update.steps.length ? update.owner : null,
      revision: update.revision + 1,
      checks,
    };
  });
}

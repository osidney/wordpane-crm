import { getSql } from "@/lib/db";
import { cadenceChecks, type Cadence } from "@/lib/prospect-cadence";
import { CompanyError, companyPhone } from "./company-model";
export async function cadencePlan(org: string, id: string, update?: Cadence) {
  return getSql().begin(async (tx) => {
    const [row] =
      await tx`select cadence_steps,cadence_revision,cadence_owner,permissions,phone,whatsapp,email,status from prospect_company where organization_id=${org} and id=${id} ${update ? tx`for update` : tx``}`;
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
        steps: row.cadence_steps,
        checks,
      };
    if (row.cadence_revision !== update.revision)
      throw new CompanyError(
        409,
        "O plano mudou. Reabra a ficha antes de editar.",
      );
    const [member] =
      await tx`select id from member where organization_id=${org} and id=${update.owner} for share`;
    if (!member)
      throw new CompanyError(422, "Selecione um responsável da equipe.");
    // The plan records internal work only. Never enqueue a message or change consent.
    await tx`update prospect_company set cadence_revision=cadence_revision+1,cadence_owner=${update.steps.length ? update.owner : null},cadence_steps=${JSON.stringify(update.steps)}::text::jsonb where organization_id=${org} and id=${id}`;
    return {
      ...update,
      owner: update.steps.length ? update.owner : null,
      revision: update.revision + 1,
      checks,
    };
  });
}

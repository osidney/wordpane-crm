import { getSql } from "@/lib/db";
import { config, FiscalError } from "./provider";
import { audit, lockModule } from "./national-settings";

export async function reviseDraft(
  org: string,
  id: string,
  actor: string,
  action: "refresh" | "discard" | "replace",
  replacement?: { amount: number; description: string; reason: string },
) {
  return getSql().begin(async (tx) => {
    await lockModule(tx, org);
    const [row] =
      await tx`select contract_id,state,environment,config,provider,remote_id,replaces_id,payment_ref,amount from fiscal_invoice
      where organization_id=${org} and id=${id} for update`;
    if (!row) throw new FiscalError("Nota indisponível.");
    const national = row.provider === "nacional";
    const editable =
      row.state === "review" ||
      (national && row.state === "error" && !row.remote_id);
    const [pref] =
      await tx`select config from fiscal_preferences where organization_id=${org} for update`;
    const current = config.safeParse(pref?.config);
    if (
      !current.success ||
      current.data.provider !== row.provider ||
      current.data.environment !== row.environment ||
      (national && current.data.national?.cnpj !== row.config.national?.cnpj)
    )
      throw new FiscalError(
        "Confira o emissor, o ambiente e a empresa da nota.",
      );
    const c = current.data;
    if (action === "discard" && national && editable && row.replaces_id) {
      await tx`update fiscal_invoice set state='discarded',updated_at=clock_timestamp() where organization_id=${org} and id=${id}`;
      await audit(tx, org, actor, action, row.environment, id, "discarded");
      return row.replaces_id as string;
    }

    if (action === "refresh" && editable) {
      if (national && row.config.code !== c.code && (row.replaces_id || (row.contract_id &&
        (await tx`select 1 from commerce_contract where organization_id=${org} and id=${row.contract_id} and nullif(snapshot->>'fiscalCode','') is not null`)[0])))
        throw new FiscalError(
          "O código de serviço não corresponde ao rascunho.",
        );
      await tx`update fiscal_invoice set config=${JSON.stringify(c)}::text::jsonb,state='review',reason=null,updated_at=clock_timestamp(),
        dps_id=null,request_cipher=null,request_iv=null,request_tag=null,issuer_test=null
        where organization_id=${org} and id=${id}`;
      await audit(tx, org, actor, action, row.environment, id, "review");
      return id;
    }
    if (
      action === "replace" &&
      national &&
      row.state === "issued" &&
      row.remote_id &&
      !row.replaces_id &&
      replacement &&
      c.code === row.config.code &&
      c.national?.municipality === row.config.national?.municipality
    ) {
      if (row.payment_ref.startsWith("inter:") && replacement.amount !== row.amount)
        throw new FiscalError("O valor da nota deve corresponder ao pagamento do Banco Inter.");
      const [draft] =
        await tx`insert into fiscal_invoice(organization_id,contact_id,contract_id,payment_ref,amount,title,config,provider,environment,
         competence,replaces_id,replacement_reason)
         select organization_id,contact_id,contract_id,'replacement:'||gen_random_uuid()::text,${replacement.amount},${replacement.description},
           ${JSON.stringify(c)}::text::jsonb,provider,environment,competence,id,${replacement.reason}
         from fiscal_invoice where organization_id=${org} and id=${id} on conflict do nothing returning id`;
      if (!draft)
        throw new FiscalError("Já existe uma substituição para esta nota.");
      await audit(tx, org, actor, action, row.environment, draft.id, "review");
      return draft.id as string;
    }
    throw new FiscalError(
      "Operação indisponível. Confira o serviço e a situação da nota.",
    );
  });
}

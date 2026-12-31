import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import type { SessionContext } from "@/lib/auth/session";
import { connection, credentials } from "./connections";
import { createInterCharge, InterError, validateInterInput } from "./client";
import { chargeInput, bankPayer } from "./input";
import { InterProblem } from "./access";
import { requirePayer } from "./contacts";
import { getCharge } from "./read";
import { documentHash, orderSignature } from "./identity";
import { interLocal } from "./flag";

export async function createCharge(
  session: SessionContext,
  input: z.infer<typeof chargeInput>,
) {
  const sql = getSql(),
    org = session.organizationId,
    local = interLocal();
  const { payer, requestId, environment, amountCents, dueDate, description } =
    input;
  const { contactId } = payer;
  const contact = await requirePayer(session, contactId);
  const signature = orderSignature(
    org,
    JSON.stringify([
      environment,
      local,
      contactId,
      payer.document,
      amountCents,
      dueDate,
      description,
    ]),
  );
  const id = randomUUID(),
    reference = randomBytes(8).toString("hex").slice(0, 15);
  const body = {
    reference,
    amountCents,
    dueDate,
    description,
    payer: bankPayer(payer),
  };
  const prior =
    await sql`select id,signature from inter_charge where organization_id=${org} and request_id=${requestId}`;
  if (prior[0]) {
    if (prior[0].signature !== signature)
      throw new InterProblem(
        "Esta solicitação já está vinculada a outra cobrança.",
        409,
      );
    return getCharge(session, prior[0].id);
  }
  if (local && environment !== "sandbox")
    throw new InterProblem("A demonstração só permite simulações.");
  validateInterInput(body);
  const row = await connection(org, environment);
  if (!row && !local)
    throw new InterProblem("Conecte o Inter antes de emitir.", 409);
  const access = row ? credentials(row) : null;
  // Não manter uma transação aberta durante a chamada bancária. Reservar o
  // identificador primeiro, incluindo proteção contra duplo clique em duas abas.
  const existing = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"inter:" + org},0))`;
    const [installed] =
      await tx`select 1 from settings_module where organization_id=${org} and module='inter' for share`;
    if (!installed) throw new InterProblem("Módulo desativado.", 409);
    if (!local) {
      const [locked] =
        await tx`select 1 from inter_connection where organization_id=${org} and environment=${environment}
   and active and credentials_iv=${row!.credentials_iv} for share`;
      if (!locked)
        throw new InterProblem(
          "A conta ativa mudou. Confira os dados antes de continuar.",
          409,
        );
    }
    const [match] =
      await tx`select id,signature from inter_charge where organization_id=${org} and
  (request_id=${requestId} or (signature=${signature} and state not in ('cancelled','failed','expired')
   and (created_at>now()-interval '30 minutes' or state in ('issuing','review')))) order by (request_id=${requestId}) desc limit 1`;
    if (match) {
      if (match.signature !== signature)
        throw new InterProblem("A solicitação já foi utilizada.", 409);
      return String(match.id);
    }
    await tx`insert into inter_charge (id,organization_id,environment,simulated,contact_id,reference,request_id,signature,payer_name,document_hash,payer,description,amount_cents,due_date,state,created_by,next_check)
  values(${id},${org},${environment},${local},${contactId},${reference},${requestId},${signature},${payer.name},${documentHash(org, payer.document)},
  ${JSON.stringify(encryptSecret(JSON.stringify({ ...payer, phone: payer.phone || contact.phone })))}::jsonb,${description},${amountCents},${dueDate},${local ? "open" : "issuing"},${session.userId},
  ${local ? null : tx`now()+interval '2 minutes'`})`;
    return null;
  });
  if (existing) return getCharge(session, existing);
  if (access) {
    try {
      const providerId = await createInterCharge(access, body);
      await sql`update inter_charge set provider_id=${providerId},next_check=now(),updated_at=now()
    where organization_id=${org} and id=${id} and provider_id is null and state='issuing'`;
    } catch (e) {
      const rejected = e instanceof InterError && e.rejected;
      await sql`update inter_charge set state=${rejected ? "failed" : "review"},updated_at=now(),
    issue=${rejected ? e.message : "Emissão sem confirmação. Vamos consultar a referência no banco. Não emita novamente."},
    next_check=${rejected ? null : sql`now()+interval '1 minute'`}
    where organization_id=${org} and id=${id} and state='issuing' and provider_id is null`;
    }
  }
  return getCharge(session, id);
}

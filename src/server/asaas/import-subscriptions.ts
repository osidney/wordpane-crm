import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import type { ImportChoice, ImportContact, ImportHistory, ImportResult } from "@/lib/asaas-import";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { cycles, type Cycle } from "@/lib/recurring-billing";
import { BillingError, ProviderError, type Access } from "./client";
import { canLinkImportContacts, readImportSnapshot, trackedSubscriptions } from "./discover-subscriptions";
import { realContact } from "./recurring-recipient";
import { activeAccess } from "./subscriptions";
import { environments } from "./types";

const choice = z.strictObject({
  id: z.string().regex(/^sub_[a-zA-Z0-9_-]{1,100}$/),
  customer: z.string().regex(/^cus_[a-zA-Z0-9_-]{1,100}$/),
  value: z.number().positive(),
  cycle: z.enum(Object.keys(cycles) as [Cycle, ...Cycle[]]),
  description: z.string().max(4096),
  status: z.enum(["ACTIVE", "INACTIVE", "EXPIRED"]),
  nextDueDate: z.iso.date().nullable(),
  contactId: z.string().trim().min(1).max(160).nullable(),
});
export const importInput = z.strictObject({
  environment: z.enum(environments),
  items: z.array(choice).min(1).max(100).refine(
    items => new Set(items.map(row => row.id)).size === items.length,
    "Selecione cada assinatura uma única vez.",
  ),
});

function requireOperator(session: SessionContext) {
  if (!canUseModule(session, "finance", true))
    throw new BillingError("Seu perfil não permite importar assinaturas.", 403);
}

export async function searchImportContacts(session: SessionContext, query: string): Promise<ImportContact[]> {
  requireOperator(session);
  if (!canLinkImportContacts(session))
    throw new BillingError("Seu perfil não permite vincular contatos.", 403);
  const sql = getSql();
  const digits = query.replace(/\D/g, "");
  const rows = await sql<{ id: string; name: string; suffix: string | null }[]>`
    select p.id, p.name, right(regexp_replace(p.phone,'[^0-9]','','g'),4) as suffix
    from contact p where p.organization_id=${session.organizationId} and ${realContact(sql)}
      and (strpos(lower(p.name), lower(${query})) > 0 or
        (${digits.length >= 3} and strpos(regexp_replace(p.phone,'[^0-9]','','g'),${digits}) > 0))
    order by p.name, p.id limit 30`;
  return rows.map(({id, name, suffix}) => ({
    id, name, ...(suffix ? {hint: "Telefone •••• " + suffix} : {}),
  }));
}

export async function importHistory(session: SessionContext): Promise<ImportHistory[]> {
  requireOperator(session);
  const rows = await getSql()<(Omit<ImportHistory,"createdAt"> & {createdAt:Date | string})[]>`
    select b.id, b.created_at as "createdAt", b.created, b.existing, b.failed,
      coalesce(u.name, 'Usuário removido') as actor
    from finance_import b
    join asaas_connection a on a.organization_id=b.organization_id and a.environment=b.environment and a.active
    left join "user" u on u.id=b.actor_id
    where b.organization_id=${session.organizationId} order by b.created_at desc limit 10`;
  return rows.map(row => ({...row, createdAt:new Date(row.createdAt).toISOString()}));
}

// Keep network calls outside the transaction. The operator must review any changed terms again.
async function verify(access: Access, item: ImportChoice) {
  try {
    const row = await readImportSnapshot(access, item.id);
    if (row.id !== item.id || row.customer !== item.customer || row.value !== item.value ||
        row.cycle !== item.cycle || row.description !== item.description ||
        row.status !== item.status || row.nextDueDate !== item.nextDueDate)
      return { message: "Os dados da assinatura mudaram. Atualize a lista e confira novamente." };
    return { row };
  } catch (err) {
    if (!(err instanceof BillingError)) throw err;
    if (err instanceof ProviderError && [401, 403].includes(err.httpStatus)) throw err;
    return { message: "Não foi possível confirmar a assinatura no Asaas. Atualize a lista e tente novamente." };
  }
}

export async function importSubscriptions(
  session: SessionContext,
  input: z.infer<typeof importInput>,
): Promise<ImportResult> {
  requireOperator(session);
  const org = session.organizationId;
  const { environment, items } = input;
  const contacts = items.flatMap(item => item.contactId ? [item.contactId] : []);
  if (contacts.length && !canLinkImportContacts(session))
    throw new BillingError("Seu perfil não permite vincular contatos.", 403);
  const access = await activeAccess(org, environment);
  const sql = getSql();
  const checked: Awaited<ReturnType<typeof verify>>[] = [];
  for (let offset = 0; offset < items.length; offset += 5) {
    checked.push(...await Promise.all(items.slice(offset, offset + 5).map(item => verify(access, item))));
  }

  return sql.begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"asaas:" + org}, 0))`;
    const [account] = await tx<{api_key: EncryptedValue}[]>`
      select api_key from asaas_connection where organization_id=${org}
        and environment=${environment} and active for share`;
    if (!account || decryptSecret(account.api_key) !== access.key)
      throw new BillingError("A conexão do Asaas mudou. Consulte as assinaturas novamente.");
    const available = new Set((await tx<{id:string}[]>`
      select p.id from contact p where p.organization_id=${org}
        and p.id=any(${contacts}::text[]) and ${realContact(tx)} for share`).map(row => row.id));
    const payers = await tx<{customer_id:string;contact_id:string|null}[]>`
      select customer_id,contact_id from asaas_payer_link where organization_id=${org}
        and environment=${environment} and linked and customer_id=any(${items.map(i=>i.customer)}::text[]) for share`;
    const mapping = new Map(payers.map(p => [p.customer_id, p.contact_id]));
    const ids = items.map(item => item.id);
    const refs = checked.flatMap(r => r.row?.externalReference ? [r.row.externalReference] : []);
    const { known, pending } = await trackedSubscriptions(tx, org, environment, ids, refs);
    const batchId = randomUUID();
    const result: ImportResult = { batchId, created: [], existing: [], failed: [] };
    await tx`insert into finance_import (id,organization_id,environment,actor_id,created,existing,failed)
      values (${batchId},${org},${environment},${session.userId},0,0,0)`;
    for (const [index, item] of items.entries()) {
      const { id, contactId } = item;
      const { row, message } = checked[index]!;
      if (known.has(id) || (row?.externalReference && pending.has(row.externalReference))) {
        result.existing.push(id);
      } else if (!row) {
        result.failed.push({ id, message });
      } else if (contactId && (!available.has(contactId) ||
        (mapping.has(row.customer) && mapping.get(row.customer) !== contactId))) {
        result.failed.push({id, message: "Contato indisponível ou diferente do vínculo do pagador. Revise o contato ou acompanhe sem vínculo."});
      } else {
        const inserted = await tx`insert into finance_selection
          (organization_id,environment,provider_id,title,customer_id,contact_id,batch_id)
          values (${org},${environment},${row.id},${row.description || row.id},${row.customer},${contactId},${batchId})
          on conflict (organization_id,environment,provider_id) do nothing returning provider_id`;
        (inserted.length ? result.created : result.existing).push(id);
      }
    }
    await tx`update finance_import set created=${result.created.length},existing=${result.existing.length},
      failed=${result.failed.length} where organization_id=${org} and environment=${environment} and id=${batchId}`;
    return result;
  });
}

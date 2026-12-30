import { z } from "zod";
import type { ImportContact, ImportItem } from "@/lib/asaas-import";
import { normalizeLookupCode } from "@/lib/contact-lookup";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { realContact } from "./recurring-recipient";

type Suggestion = Pick<ImportItem, "match" | "contact" | "reason">;
type ContactRow = ImportContact & {
  directory_profile: EncryptedValue | null;
  details: EncryptedValue | null;
};
const documentField = z.object({ cpfCnpj: z.string().nullish() });

export function normalizeDocument(value: string | null | undefined) {
  const digits = normalizeLookupCode("cnpj", value || "");
  return /^(?:\d{11}|[A-Z0-9]{12}\d{2})$/.test(digits) && !/^(\d)\1+$/.test(digits) ? digits : "";
}

function documentsFor(row: ContactRow) {
  const documents = new Set<string>();
  for (const encrypted of [row.directory_profile, row.details]) {
    if (!encrypted) continue;
    const { cpfCnpj } = documentField.parse(JSON.parse(decryptSecret(encrypted)));
    const document = normalizeDocument(cpfCnpj);
    if (document) documents.add(document);
  }
  return documents;
}

// Compare only the requested documents in memory. Stale links, conflicting
// billing profiles and partial scans must not create automatic suggestions.
export async function importContacts(
  org: string, environment: string, customers: Map<string, { document: string }>, warnings: Set<string>,
) {
  const sql = getSql();
  const rows = await sql<{ customer_id: string; contact_id: string | null }[]>`
    select customer_id,contact_id from asaas_payer_link
    where organization_id=${org} and environment=${environment} and linked
      and customer_id=any(${[...customers.keys()]}::text[])`;
  const links = new Map(rows.map((row) => [row.customer_id, row.contact_id]));
  const linkedIds = new Set(rows.flatMap((row) => row.contact_id ? [row.contact_id] : []));
  const targets = new Set([...customers.values()].map((c) => c.document).filter(Boolean));
  const linked = new Map<string, { contact: ImportContact; documents: Set<string> }>();
  const byDocument = new Map<string, Suggestion>();
  let complete = true;
  if (targets.size || linkedIds.size) {
    const linkIds = [...linkedIds];
    // The encrypted profiles cannot be filtered by document in SQL. Bound
    // memory use, prioritizing explicit links even on very large directories.
    const contacts = await sql<ContactRow[]>`
      select p.id,p.name,p.directory_profile,b.details
      from contact p left join billing_profile b on b.organization_id=p.organization_id and b.contact_id=p.id
      where p.organization_id=${org} and ${realContact(sql)}
        and (p.id=any(${linkIds}::text[]) or
          (${targets.size > 0} and (p.directory_profile is not null or b.details is not null)))
      order by (p.id=any(${linkIds}::text[])) desc, p.id limit 5001`;
    complete = contacts.length <= 5000;
    for (const row of contacts) {
      if (!complete && !linkedIds.has(row.id)) continue;
      const contact = { id: row.id, name: row.name };
      let documents;
      try {
        documents = documentsFor(row);
      } catch {
        complete = false;
        continue;
      }
      if (linkedIds.has(row.id)) linked.set(row.id, { contact, documents });
      for (const doc of documents) {
        if (!targets.has(doc)) continue;
        if (byDocument.has(doc))
          byDocument.set(doc, { match: "ambiguous", contact: null, reason: "Mais de um contato com este documento." });
        else if (documents.size > 1)
          byDocument.set(doc, { match: "conflict", contact: null, reason: "Os documentos do contato e do faturamento divergem." });
        else byDocument.set(doc, { match: "document", contact });
      }
    }
    if (!complete)
      warnings.add("Não foi possível conferir todos os documentos. Escolha os contatos sem vínculo manualmente.");
  }

  return (id: string, document: string): Suggestion => {
    if (links.has(id)) {
      const found = linked.get(links.get(id) ?? "");
      if (!found || (document && found.documents.size &&
        (found.documents.size > 1 || !found.documents.has(document))))
        return { match: "conflict", contact: null, reason: "O vínculo do pagador precisa de revisão." };
      return { match: "payer", contact: found.contact };
    }
    return (complete && document && byDocument.get(document)) || { match: "missing", contact: null };
  };
}

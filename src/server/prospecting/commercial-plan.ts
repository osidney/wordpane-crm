import type {
  CommercialRow,
  CommercialSelection,
} from "@/lib/prospect-commercial";
import { companyPhone } from "./company-model";

export type Candidate = {
  id: string;
  name: string;
  status: string;
  contact_id: string | null;
  lead_id: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  cnpj: string | null;
  website: string | null;
  search_id: string | null;
};
export type Person = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  cnpj: string | null;
  available: boolean;
  wa_identity?: string | null;
};
export type Offer = {
  id: string;
  contact_id: string;
  company_id: string | null;
  is_primary: boolean;
  available: boolean;
  matches: boolean;
  owner_id: string | null;
};
export function candidatePhones(p: Candidate) {
  return [companyPhone(p.whatsapp), companyPhone(p.phone)].filter(
    (phone): phone is string => !!phone,
  );
}
export function identifiers(p: Candidate) {
  return {
    phone: companyPhone(p.whatsapp) ?? companyPhone(p.phone),
    email: (p.email || "").trim().toLowerCase(),
    cnpj: (p.cnpj || "").replace(/\D/g, ""),
  };
}
const keys = (v: ReturnType<typeof identifiers>) =>
  [
    v.phone && "p:" + v.phone,
    v.email && "e:" + v.email,
    v.cnpj && "c:" + v.cnpj,
  ].filter(Boolean) as string[];

export function planConversion(
  selected: CommercialSelection,
  companies: Candidate[],
  people: Person[],
  offers: Offer[],
  automated = false,
) {
  const assigned = new Set<string>();
  const matches = new Map<string, Set<Person>>();
  for (const person of people) {
    const tokens = keys({
      phone: companyPhone(person.phone),
      email: person.email || "",
      cnpj: person.cnpj || "",
    });
    if (person.wa_identity?.startsWith("prospect-email:"))
      tokens.push(
        "e:" + person.wa_identity.slice("prospect-email:".length).toLowerCase(),
      );
    else if (person.wa_identity && /^[0-9]{8,15}$/.test(person.wa_identity)) {
      const phone = companyPhone(person.wa_identity);
      if (phone) tokens.push("p:" + phone);
    }
    for (const key of ["id:" + person.id, ...tokens]) {
      const entries = matches.get(key) || new Set<Person>();
      entries.add(person);
      matches.set(key, entries);
    }
  }
  let cursor = 0;
  return companies.map<CommercialRow>((p) => {
    const identity = identifiers(p);
    const tokens = keys(identity);
    for (const phone of candidatePhones(p)) tokens.push("p:" + phone);
    // Um vínculo explícito é a decisão do operador após revisar correspondências ambíguas.
    const lookup = p.contact_id ? ["id:" + p.contact_id] : tokens;
    const candidates = [
      ...new Set(lookup.flatMap((k) => [...(matches.get(k) || [])])),
    ];
    const person = candidates[0];
    const row: CommercialRow = {
      id: p.id,
      name: p.name,
      status: "new",
      operation: "contact",
      contactId: null,
      contactName: null,
      leadId: null,
      ownerId: null,
      detail: "Criar contato",
    };
    function skip(
      detail: string,
      status: "conflict" | "duplicate" = "conflict",
    ): CommercialRow {
      return { ...row, status, operation: "skip", detail };
    }
    if (p.status === "discarded")
      return skip("Empresa descartada. Reative na ficha.");
    if (candidates.length > 1)
      return skip("Vários contatos encontrados. Escolha um na ficha.");
    if ((p.contact_id && !person) || (person && !person.available))
      return skip("Contato indisponível. Revise o cadastro.");
    if (!person && !identity.phone && !identity.email)
      return skip("Informe telefone ou e-mail ou vincule um contato.");
    if (person && identity.cnpj && person.cnpj && identity.cnpj !== person.cnpj)
      return skip("CNPJ divergente. Revise o cadastro.");
    if (person) {
      tokens.push("id:" + person.id);
      row.contactId = person.id;
      row.contactName = person.name;
      row.status = "matched";
      row.detail = "Usar contato existente";
    }
    if (tokens.some((t) => assigned.has(t)))
      return skip("Contato repetido nesta seleção.", "duplicate");
    if (selected.deal) {
      const same = offers.filter(
        (o) =>
          o.matches && (o.contact_id === person?.id || o.company_id === p.id),
      );
      if (same.some((o) => o.company_id === p.id))
        return skip("Serviço já vinculado a esta empresa.", "duplicate");
      if (same.length > 1)
        return skip("Há várias negociações para o serviço. Revise o funil.");
      const existing = same[0];
      if (existing) {
        if (existing.company_id)
          return skip("Negociação vinculada a outra empresa.");
        if (!existing.available)
          return skip(
            "Serviço com negociação encerrada ou removida. Revise o funil.",
          );
        if (automated)
          return skip(
            "Serviço existente. Revise o vínculo manualmente.",
            "duplicate",
          );
        row.operation = "link";
        row.detail = "Vincular sem alterar etapa ou responsável";
        row.leadId = existing.id;
        row.ownerId = existing.owner_id;
      } else {
        row.operation = "create";
        row.detail =
          person && offers.some((o) => o.contact_id === person.id)
            ? "Criar negociação separada"
            : "Criar negociação";
      }
    }
    if (
      (row.operation === "create" ||
        (row.operation === "contact" && !p.lead_id)) &&
      selected.ownerIds.length
    )
      row.ownerId = selected.ownerIds[cursor++ % selected.ownerIds.length]!;
    tokens.forEach((t) => assigned.add(t));
    return row;
  });
}

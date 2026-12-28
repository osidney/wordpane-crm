import { proposalLogo, type ProposalLogo } from "./logo";
import { readIssuer } from "./issuer";
import { createHash, createHmac } from "node:crypto";
import { getSql } from "@/lib/db";
import {
  decryptSecret,
  encryptSecret,
  type EncryptedValue,
} from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import {
  total,
  type Document,
  type Product,
  type ProposalInput,
  type ProposalDeal,
  type Summary,
} from "@/lib/proposals";
import { readContactProfile } from "@/server/contact-profile";
import { getBranding } from "@/server/branding";
import { todayInBrazil } from "@/server/asaas/types";
import { proposalsEnabled } from "./access";
import { nativeLinkFilter } from "@/server/access/scope";

export class ProposalError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
  }
}
type Content = Pick<
  ProposalInput,
  "items" | "description" | "terms" | "deliveryTerms" | "visibleFields"
> & Pick<Document,"issuer" | "issuerProfile"> & { logo?: ProposalLogo };
type Customer = {
  name: string;
  phone: string;
  cpfCnpj: string;
  email: string;
  website: string;
  postalCode: string;
  address: string;
  addressNumber: string;
  complement: string;
  province: string;
  city: string;
  state: string;
  country: string;
};
type Row = {
  id: string;
  organization_id: string;
  contact_id: string;
  lead_id: string | null;
  deal_title?: string | null;
  deal_cycle?: ProposalDeal["cycle"] | null;
  title: string;
  total_cents: number;
  billing_type: ProposalInput["billingType"];
  due_date: string;
  valid_until: string;
  status: Summary["status"];
  content: Content;
  payer_snapshot: EncryptedValue;
};
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
function tokenFor(org: string, id: string) {
  return createHmac("sha256", Buffer.from(getEnv().ENCRYPTION_KEY, "base64"))
    .update(JSON.stringify(["commercial-proposal-v1", org, id]))
    .digest("base64url");
}
function links(org: string, id: string) {
  const url = new URL("/p/" + tokenFor(org, id), getEnv().APP_BASE_URL).href;
  return { url, pdfUrl: url + "/pdf" };
}
/** Usado só após a consulta da proposta pelo contato autenticado no portal. */
export function portalProposalPaths(org: string, id: string, tokenHash: string) {
  return hash(tokenFor(org, id)) === tokenHash ? links(org, id) : null;
}
function jsonValue<T>(value: T | string): T {
  return typeof value === "string" ? JSON.parse(value) : value;
}
const customerOf = (row: Row): Customer =>
  JSON.parse(decryptSecret(jsonValue<EncryptedValue>(row.payer_snapshot)));
async function rowById(org: string, id: string) {
  const [row] = await getSql()<
    Row[]
  >`select p.*,p.due_date::text,p.valid_until::text,l.deal_cycle,
      coalesce(l.deal_title,l.service_name,case when l.id is not null then 'Negociação · ' || st.name end) as deal_title
    from crm_proposal p
    left join lead l on l.organization_id=p.organization_id and l.contact_id=p.contact_id and l.id=p.lead_id
    left join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
    where p.organization_id=${org} and p.id=${id}`;
  if (!row) throw new ProposalError("Proposta não encontrada.", 404);
  return row;
}
export async function proposalPayer(org: string, id: string) {
  return customerOf(await rowById(org, id));
}
function publicDocument(row: Row): Document {
  const content = jsonValue<Content>(row.content);
  const source = customerOf(row),
    customer: Document["customer"] = { name: source.name };
  const fullAddress = [
    source.address,
    source.addressNumber,
    source.complement,
    source.province,
    source.city,
    source.state,
    source.postalCode,
    source.country,
  ]
    .filter(Boolean)
    .join(", ");
  for (const field of content.visibleFields)
    customer[field] = field === "address" ? fullAddress : source[field];
  const { items, issuer, description, deliveryTerms, terms } = content;
  return {
    id: row.id,
    issuer,
    issuerProfile: content.issuerProfile,
    title: row.title,
    customer,
    items,
    description,
    deliveryTerms,
    terms,
    totalCents: row.total_cents,
    validUntil: row.valid_until,
    dueDate: row.due_date,
    billingType: row.billing_type,
    status: row.status,
  };
}
export async function proposalDetail(org: string, id: string, showDeals = false) {
  const row = await rowById(org, id);
  return {
    proposal: {
      ...publicDocument(row),
      contactId: row.contact_id,
      ...(showDeals ? { leadId: row.lead_id, dealTitle: row.deal_title, dealCycle: row.deal_cycle } : {}),
      visibleFields: jsonValue<Content>(row.content).visibleFields,
    },
    links: row.status === "draft" ? null : links(org, id),
  };
}
export async function listProposals(
  org: string, contactId: string | null, limit?: number,
  options: { showDeals?: boolean; leadId?: string; session?: import("@/lib/auth/session").SessionContext } = {},
) {
  const sql = getSql();
  return sql<
    Summary[]
  >`select p.id,p.title,p.contact_id as "contactId",coalesce(c.name,'Contato') as "customerName",p.status,p.total_cents as "totalCents",
    ${options.showDeals ? sql`l.id as "leadId", l.deal_cycle as "dealCycle", coalesce(l.deal_title,l.service_name,
      case when l.id is not null then 'Negociação · ' || st.name end) as "dealTitle",` : sql``}
    p.due_date::text as "dueDate",p.valid_until::text as "validUntil",p.updated_at as "updatedAt"
    from crm_proposal p join contact c on c.organization_id=p.organization_id and p.contact_id=c.id
    ${options.showDeals ? sql`left join lead l on l.organization_id=p.organization_id and l.id=p.lead_id and l.contact_id=p.contact_id
      left join pipeline_stage st on st.id=l.stage_id and st.organization_id=l.organization_id` : sql``}
    where p.organization_id=${org} ${options.leadId ? sql`and p.lead_id=${options.leadId}` : sql``}
      ${nativeLinkFilter(sql,options.session,"contact","c")}
      ${contactId ? sql`and p.contact_id=${contactId}` : sql``}
    order by p.updated_at desc,p.id ${limit ? sql`limit ${limit}` : sql``}`;
}
export async function proposalDeals(org: string, contact: string) {
  return getSql()<ProposalDeal[]>`
    select l.id,coalesce(l.deal_title,l.service_name,'Negociação · ' || st.name) title,
      l.service_name as service,st.name stage,f.name funnel,l.deal_cycle cycle,l.currency,l.amount_cents as "amountCents"
    from lead l
    join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
    join sales_funnel f on f.organization_id=st.organization_id and f.id=st.funnel_id
    where l.organization_id=${org} and l.contact_id=${contact} and l.removed_from_funnel_at is null
    order by l.is_primary desc, l.created_at desc, l.id`;
}

// A contact without a funnel can still receive a proposal. When several cards
// exist, even the primary card is not evidence of the intended service.
export async function resolveProposalLead(
  tx: import("postgres").ISql, org: string, contact: string, requested?: string | null,
) {
  const matches = await tx<{id: string}[]>`select id from lead
    where organization_id=${org} and contact_id=${contact} and removed_from_funnel_at is null
      ${requested ? tx`and id=${requested}` : tx``} limit 2 for share`;
  if (requested && !matches.length)
    throw new ProposalError("A negociação não está disponível para este contato. Confira a seleção.", 409);
  if (matches.length > 1)
    throw new ProposalError("Este contato tem várias negociações. Escolha a negociação no rascunho da proposta.", 409);
  return matches[0]?.id ?? null;
}

export async function prepareProposalWrite(org: string, input: ProposalInput) {
  const [record, branding, issuer] = await Promise.all([
    readContactProfile(org, input.contactId),
    getBranding(org),
    readIssuer(org),
  ]);
  if (!record) throw new ProposalError("Contato não encontrado.", 404);
  const { profile, contact } = record;
  const customer: Customer = {
    name: (profile.kind === "company" && profile.companyName) || contact.name || profile.email || contact.phone || "",
    phone: contact.phone || "",
    cpfCnpj: profile.cpfCnpj,
    email: profile.email,
    website: profile.website,
    postalCode: profile.postalCode,
    address: profile.address,
    addressNumber: profile.addressNumber,
    complement: profile.complement,
    province: profile.province,
    city: profile.city,
    state: profile.state,
    country: profile.country,
  };
  const content: Content = {
    issuer: issuer?.companyName || branding.name,
    issuerProfile: issuer ?? undefined,
    items: input.items,
    description: input.description,
    terms: input.terms,
    visibleFields: [...new Set(input.visibleFields)],
    deliveryTerms: input.deliveryTerms,
  };
  const snapshot = encryptSecret(JSON.stringify(customer));
  return {
    title: input.title,
    contact_id: input.contactId,
    content: JSON.stringify(content),
    payer_snapshot: JSON.stringify(snapshot),
    billing_type: input.billingType,
    due_date: input.dueDate,
    valid_until: input.validUntil,
    total_cents: total(input.items),
  };
}

export async function saveProposal(
  org: string,
  user: string,
  input: ProposalInput,
  id?: string,
  showDeals = false,
) {
  const prepared = await prepareProposalWrite(org, input);
  const sql = getSql();
  const saved = await sql.begin(async (tx) => {
    const [current] = id ? await tx<{ contact_id:string; lead_id:string|null }[]>`select contact_id,lead_id
      from crm_proposal where organization_id=${org} and id=${id} and status='draft' for update` : [];
    if (id && !current) return null;
    const requested = input.leadId ?? (current?.contact_id === input.contactId ? current.lead_id : null);
    const values = { ...prepared, lead_id: await resolveProposalLead(tx, org, input.contactId, requested) };
    const [row] = id
      ? await tx`update crm_proposal set ${tx(values)},agro_property_id=case when contact_id=${input.contactId} then agro_property_id else null end,updated_at=now() where organization_id=${org} and id=${id} and status='draft' returning id`
      : await tx`insert into crm_proposal ${tx({ ...values, organization_id: org, created_by: user, agro_property_id: input.agroPropertyId ?? null })} returning id`;
    return row;
  });
  if (!saved)
    throw new ProposalError(
      "Somente rascunhos podem ser editados. Atualize a proposta.",
      409,
    );
  return proposalDetail(org, saved.id, showDeals);
}
export async function publishProposal(
  org: string,
  id: string,
  destination: {
    environment: "sandbox" | "production";
    recipientId: string;
    contactId: string;
    leadId: string | null;
    phone: string;
  },
) {
  const sql = getSql(),
    token = tokenFor(org, id);
  const logo = await proposalLogo(org);
  await sql.begin(async (tx) => {
    const [row] = await tx<
      Row[]
    >`select *,valid_until::text,due_date::text from crm_proposal where organization_id=${org} and id=${id} for update`;
    if (!row) throw new ProposalError("Proposta não encontrada.", 404);
    if (row.status !== "accepted" && row.valid_until < todayInBrazil())
      throw new ProposalError("A validade desta proposta terminou.", 409);
    if (row.lead_id !== destination.leadId)
      throw new ProposalError("A negociação da proposta mudou. Confira o vínculo antes de enviar.", 409);
    const customer = customerOf(row);
    if (
      row.contact_id !== destination.contactId ||
      customer.phone !== destination.phone
    )
      throw new ProposalError(
        "O destinatário da proposta mudou. Confira os dados e envie novamente.",
        409,
      );
    if (
      customer.name.trim().length < 2 ||
      !/^(?:\d{11}|\d{14})$/.test(customer.cpfCnpj) ||
      !/^\+?\d{10,15}$/.test(customer.phone)
    ) {
      throw new ProposalError(
        "Complete nome, CPF ou CNPJ e WhatsApp no contato. Depois salve o rascunho para atualizar os dados.",
      );
    }
    const leadId = row.status === "draft" ? await resolveProposalLead(tx, org, row.contact_id, row.lead_id) : row.lead_id;
    const [binding] =
      await tx`insert into crm_proposal_fulfillment(organization_id,proposal_id,environment,recipient_id,lead_id)
      values(${org},${id},${destination.environment},${destination.recipientId},${leadId}) on conflict(proposal_id) do update set recipient_id=excluded.recipient_id
      where crm_proposal_fulfillment.environment=excluded.environment and crm_proposal_fulfillment.recipient_id=excluded.recipient_id returning proposal_id`;
    if (!binding)
      throw new ProposalError(
        "O ambiente Asaas ou o destinatário difere da publicação original.",
        409,
      );
    if (row.status !== "draft") return;
    const issuer = await readIssuer(org, tx);
    const content = jsonValue<Content>(row.content);
    content.logo = logo;
    if (issuer) {
      content.issuer = issuer.companyName;
      content.issuerProfile = issuer;
    }
    await tx`update crm_proposal set lead_id=${leadId},content=${JSON.stringify(content)},status='published',token_hash=${hash(token)},updated_at=now() where organization_id=${org} and id=${id}`;
  });
  return links(org, id);
}
async function publicRow(token: string) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return null;
  const [row] = await getSql()<
    Row[]
  >`select *,valid_until::text,due_date::text from crm_proposal where token_hash=${hash(token)} and status in ('published','accepted')`;
  return row && (await proposalsEnabled(row.organization_id)) ? row : null;
}
export async function markProposalOpened(token: string) {
  const row=await publicRow(token);
  if(!row || row.status!=="published") return;
  await getSql()`update crm_proposal set opened_at=now()
    where id=${row.id} and organization_id=${row.organization_id} and token_hash=${hash(token)}
    and status='published' and opened_at is null and valid_until>=(now() at time zone 'America/Sao_Paulo')::date`;
}
export async function getPublicDocument(token: string) {
  const row = await publicRow(token);
  return row ? publicDocument(row) : null;
}
export async function getPublicPdfDocument(token: string) {
  const row = await publicRow(token);
  if (!row) return null;
  const logo = jsonValue<Content>(row.content).logo ?? await proposalLogo(row.organization_id);
  return { doc: publicDocument(row), logo };
}
export async function acceptProposal(token: string) {
  const row = await publicRow(token);
  if (!row) throw new ProposalError("Proposta indisponível.", 404);
  if (row.status !== "accepted") {
    const [accepted] =
      await getSql()`update crm_proposal set accepted_at=coalesce(accepted_at,now()),status='accepted',updated_at=now()
      where organization_id=${row.organization_id} and id=${row.id} and token_hash=${hash(token)}
        and (status='accepted' or (status='published' and valid_until>=${todayInBrazil()}::date)) returning id`;
    if (!accepted)
      throw new ProposalError(
        "A validade desta proposta terminou. Solicite uma nova proposta.",
        409,
      );
  }
  return { org: row.organization_id, id: row.id };
}
export async function listProducts(org: string) {
  return getSql()<
    Product[]
  >`select id,name,description,unit_cents as "unitCents" from proposal_product where organization_id=${org} and archived_at is null order by name,id`;
}
export async function saveProduct(
  org: string,
  item: Omit<Product, "id">,
  id?: string,
) {
  const sql = getSql(),
    values = {
      name: item.name,
      description: item.description,
      unit_cents: item.unitCents,
    };
  const [row] = id
    ? await sql`update proposal_product set ${sql(values)} where organization_id=${org} and id=${id} and archived_at is null returning id`
    : await sql`insert into proposal_product ${sql({ ...values, organization_id: org })} returning id`;
  if (!row) throw new ProposalError("Produto não encontrado.", 404);
  return { id: row.id, ...item };
}
export async function archiveProduct(org: string, id: string) {
  await getSql()`update proposal_product set archived_at=now() where organization_id=${org} and id=${id} and archived_at is null`;
}

export async function deleteProposal(org: string, id: string) {
  const sql = getSql();
  await sql.begin(async tx => {
    const [proposal] = await tx`select status from crm_proposal where organization_id=${org} and id=${id} for update`;
    if (!proposal) throw new ProposalError("Proposta não encontrada.", 404);
    if (proposal.status === "accepted") throw new ProposalError("Propostas aceitas fazem parte do histórico financeiro.", 409);
    const [operation] = await tx`select 1 from crm_proposal_operation where proposal_id=${id} and expires_at > now()`;
    if (operation) throw new ProposalError("Há uma operação em andamento. Tente novamente em instantes.", 409);
    await tx`delete from crm_proposal where organization_id=${org} and id=${id}`;
  });
}

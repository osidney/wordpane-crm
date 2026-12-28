import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { type ISql } from "postgres";
import { getSql } from "@/lib/db";
import { clientIp } from "@/lib/rate-limit";
import { signedBy, signatureData } from "@/lib/contract-signature";
import {
  encryptSecret,
  decryptSecret,
  type EncryptedValue,
} from "@/lib/crypto";
import { commerceEnabled } from "@/server/commerce-access";
import type { PortalMember } from "@/server/customer-portal/access";
import { todayInBrazil } from "@/server/asaas/types";
import { getBranding } from "@/server/branding";
import { readContactProfile } from "@/server/contact-profile";
import { readIssuer } from "@/server/proposals/issuer";
import {
  CommerceError,
  amount,
  fillModel,
  standardText,
  cycleLabels,
  addMonths,
  minimumTotal,
  localDay,
  trialEnd,
  type Contract,
  type Plan,
  type Model,
  type PlanData,
} from "@/lib/commerce";

export async function portalCommerce(member: PortalMember) {
  const { org, contactId } = member;
  if (member.role === "support" || !(await commerceEnabled(org)))
    return {
      plans: [] as Plan[],
      contracts: [] as (Contract & {
        serviceId: string | null;
        hasCourses?: boolean;
        signerName: string | null;
      })[],
    };
  const sql = getSql();
  const [plans, contracts] = await Promise.all([
    sql<
      Plan[]
    >`select id,data,published from commerce_plan where organization_id=${org} and published order by (data->>'featured')::boolean desc,data->>'name'`,
    sql<
      (Contract & { serviceId: string | null; hasCourses: boolean; evidence: EncryptedValue | null })[]
    >`select evidence,id,lead_id as "serviceId",plan_id,parent_id,is_renewal,external_id,state,starts_on::text,ends_on::text,minimum_until::text,created_at::text,accepted_at::text,body,body_hash,snapshot
, exists(select 1 from settings_module s where s.organization_id=${org} and s.module='academy' and (
 exists(select 1 from academy_package k where k.organization_id=s.organization_id and k.plan_id=commerce_contract.plan_id)
 or exists(select 1 from academy_grant g where g.organization_id=s.organization_id and g.service_id=commerce_contract.plan_id))) as "hasCourses"
 from commerce_contract where organization_id=${org} and contact_id=${contactId} order by created_at desc`,
  ]);
  return {
    plans,
    contracts: contracts.map(({ evidence, ...c }) => ({
      signerName: evidence
        ? signedBy(JSON.parse(decryptSecret(evidence)), c.id, c.body_hash)
        : null,
      ...c,
      body: decryptSecret(JSON.parse(c.body)),
    })),
  };
}

export async function assemble(
  org: string,
  contactId: string,
  plan: PlanData,
  start: string,
  contract: string,
  source?: string,
) {
  const [detail, issuer, brand] = await Promise.all([
    readContactProfile(org, contactId),
    readIssuer(org),
    getBranding(org),
  ]);
  if (!detail) throw new CommerceError("Contato não encontrado.");
  const { profile, contact } = detail;
  const end = addMonths(start, plan.term),
    minimum = addMonths(start, plan.minimum);
  const first = trialEnd(start, plan.trialDays);
  if (first >= end)
    throw new CommerceError(
      "O período de teste deve terminar antes do fim do contrato.",
    );
  const customer = profile.companyName || contact.name;
  const company = issuer?.companyName || brand.name;
  const [model] = plan.templateId
    ? await getSql()<
        Model[]
      >`select * from commerce_template where organization_id=${org} and id=${plan.templateId}`
    : [];
  if (plan.templateId && !model)
    throw new CommerceError("Modelo não encontrado.");
  const values = {
    "cliente.nome": customer,
    "cliente.documento": profile.cpfCnpj || "",
    "cliente.endereco": [
      profile.address,
      profile.addressNumber,
      profile.complement,
      profile.province,
      profile.city,
      profile.state,
      profile.postalCode,
    ]
      .filter(Boolean)
      .join(", "),
    "empresa.razao_social": company,
    "servico.nome": plan.name,
    "plano.valor": amount(plan.price),
    "contrato.inicio": localDay(start),
    "contrato.fim": localDay(end),
    "contrato.fidelidade": plan.minimum
      ? plan.minimum + " meses"
      : "Sem permanência mínima",
    "contrato.reajuste": plan.adjustment || "Sem reajuste definido",
    "cobranca.periodicidade": cycleLabels[plan.cycle],
    "cobranca.vencimento":
      "A partir de " +
      localDay(first) +
      " ou na emissão da cobrança, se posterior",
  };
  const body = [
    "Contrato " + contract,
    source,
    "Contratada: " +
      [company, issuer?.cnpj, issuer?.address, issuer?.email]
        .filter(Boolean)
        .join(" · "),
    "Contratante: " + [customer, profile.cpfCnpj].filter(Boolean).join(" · "),
    "Serviço: " + plan.name,
    plan.description,
    plan.benefits,
    "Preço: " +
      amount(plan.price) +
      " · " +
      cycleLabels[plan.cycle] +
      (plan.discount
        ? " · desconto de " + plan.discount + "% já incluído"
        : ""),
    plan.trialDays
      ? "Teste de " +
        plan.trialDays +
        " dias dentro da vigência, até " +
        localDay(first) +
        " (data exclusiva)."
      : "",
    "Primeiro vencimento do serviço: " + values["cobranca.vencimento"] + ".",
    "Implantação: " +
      amount(plan.setup) +
      (plan.setup ? " · vencimento na emissão" : ""),
    "Compromisso mínimo com implantação: " + amount(minimumTotal(plan, start)),
    "Vigência: " +
      localDay(start) +
      " até " +
      localDay(end) +
      " (data final exclusiva, " +
      plan.term +
      " meses)",
    plan.minimum
      ? "Permanência mínima: " +
        plan.minimum +
        " meses, até " +
        localDay(minimum) +
        " (data exclusiva)"
      : "Sem permanência mínima",
    "Renovação: " +
      (plan.autoRenew
        ? "proposta preparada automaticamente, sujeita a novo aceite"
        : "mediante nova negociação"),
    "Cancelamento: " +
      (plan.cancellation || "Solicite pelo atendimento do portal."),
    "Reajuste: " + values["contrato.reajuste"],
    model ? model.name + " · versão " + model.revision : "Condições gerais",
    fillModel(model?.body ?? standardText, values),
  ]
    .filter(Boolean)
    .join("\n\n");
  if (body.length > 60000)
    throw new CommerceError("O contrato excede o limite de 60 mil caracteres.");
  return {
    end,
    minimum,
    body: JSON.stringify(encryptSecret(body)),
    hash: createHash("sha256").update(body).digest("hex"),
  };
}

export async function actor(tx: ISql, id: string) {
  await tx`select set_config('commerce.actor',${id},true)`;
}

export type IssueOptions = {
  org: string;
  contactId: string;
  actorId: string;
  planId: string;
  start: string;
  external?: string;
  parent?: string;
  approval?: string;
  price?: number;
  portal?: boolean;
  academy?: {
    titles: string[];
    revision: string;
    plan: PlanData;
    coupon: string;
  };
};
export async function issue(options: IssueOptions): Promise<string> {
  const {
    org,
    contactId,
    planId,
    start,
    actorId,
    external,
    parent,
    approval,
    price,
    portal,
  } = options;
  const sql = getSql();
  const [plan] = await sql<
    Plan[]
  >`select id,data,published from commerce_plan where organization_id=${org} and id=${planId}`;
  if (!plan || (portal && !plan.published))
    throw new CommerceError("Serviço indisponível.");
  if (
    start < "1900-01-01" ||
    start > "9900-12-31" ||
    addMonths(start, plan.data.term) <= todayInBrazil()
  )
    throw new CommerceError("A vigência precisa permitir o aceite no portal.");
  if (trialEnd(start, plan.data.trialDays) >= addMonths(start, plan.data.term))
    throw new CommerceError(
      "O teste precisa terminar antes do fim da vigência.",
    );
  const id = approval || randomUUID();
  const snapshot = {
    ...plan.data,
    price: price ?? plan.data.price,
    discount:
      price !== undefined && price !== plan.data.price ? 0 : plan.data.discount,
  };
  const state = portal && snapshot.mode !== "direct" ? "requested" : "pending";
  if (state === "pending" && !snapshot.price)
    throw new CommerceError("Defina o valor da contratação.");
  const terms =
    state === "requested"
      ? {
          end: addMonths(start, snapshot.term),
          minimum: addMonths(start, snapshot.minimum),
          body: JSON.stringify(
            encryptSecret(
              "Solicitação em análise. Aguarde as condições para aceite.",
            ),
          ),
          hash: "",
        }
      : await assemble(
          org,
          contactId,
          snapshot,
          start,
          id,
          options.academy
            ? "Treinamentos incluídos: " +
                options.academy.titles.join(" · ") +
                (options.academy.coupon
                  ? "\nCupom aplicado: " + options.academy.coupon
                  : "")
            : parent
              ? "Aditivo ao contrato " + parent
              : external
                ? "Pedido vinculado #" + external
                : undefined,
        );
  return sql.begin(async (tx) => {
    await actor(tx, actorId);
    if (portal) {
      const [member] =
        await tx`select 1 from customer_portal_member where organization_id=${org} and contact_id=${contactId} and id=${actorId.slice(7)} and active and role='manager' for share`;
      if (!member)
        throw new CommerceError("Apenas o gestor da conta pode contratar.");
    }
    const [contact] =
      await tx`select id from contact where organization_id=${org} and id=${contactId} and archived_at is null for update`;
    if (!contact) throw new CommerceError("Contato indisponível.");
    const [current] =
      await tx`select id from commerce_plan where organization_id=${org} and id=${planId} and data=${JSON.stringify(plan.data)}::text::jsonb and (published or ${!portal}) for share`;
    if (!current)
      throw new CommerceError("O plano mudou. Confira as condições novamente.");
    if (options.academy) {
      const offer = options.academy;
      const [valid] =
        await tx`select 1 from academy_offer a join commerce_plan p on p.organization_id=a.organization_id and p.id=a.plan_id
        where a.organization_id=${org} and a.plan_id=${planId} and a.enabled and a.revision=${offer.revision}
        and p.data=${JSON.stringify(offer.plan)}::text::jsonb
        and (${!offer.coupon} or (a.coupon=${offer.coupon} and (a.expires is null or a.expires>=${todayInBrazil()})))
        and not exists(select 1 from academy_package ap join academy_course ac using(organization_id)
          where ap.organization_id=a.organization_id and ap.plan_id=a.plan_id and ac.id=ap.course_id and ac.data->>'published'<>'true')
        for share of a`;
      if (!valid)
        throw new CommerceError("Oferta alterada. Atualize o catálogo.");
      const [prior] =
        await tx`select id from commerce_contract where organization_id=${org} and contact_id=${contactId} and plan_id=${planId}
        and (state in ('pending','requested','accepted') or (state='active' and ends_on>${todayInBrazil()}))`;
      if (prior)
        throw new CommerceError(
          "Já existe uma contratação deste plano. Consulte seus contratos.",
        );
    }
    if (parent) {
      const [base] =
        await tx`select id from commerce_contract where organization_id=${org} and contact_id=${contactId} and id=${parent} and accepted_at is not null and state='active' for share`;
      if (!base) throw new CommerceError("Contrato de origem indisponível.");
    }
    if (approval) {
      const [row] =
        await tx`update commerce_contract set state='pending',snapshot=${JSON.stringify(snapshot)}::text::jsonb,body=${terms.body},body_hash=${terms.hash},starts_on=${start},ends_on=${terms.end},minimum_until=${terms.minimum}
    where organization_id=${org} and contact_id=${contactId} and id=${approval} and plan_id=${planId} and state='requested' returning id`;
      if (!row) throw new CommerceError("Solicitação já processada.");
      return id;
    }
    const [row] =
      await tx`insert into commerce_contract(id,organization_id,contact_id,plan_id,external_id,parent_id,state,snapshot,body,body_hash,starts_on,ends_on,minimum_until)
    values(${id},${org},${contactId},${planId},${external || null},${parent || null},${state},${JSON.stringify(snapshot)}::text::jsonb,${terms.body},${terms.hash},${start},${terms.end},${terms.minimum})
    on conflict do nothing returning id`;
    if (row) return id;
    const [existing] =
      await tx`select id from commerce_contract where organization_id=${org} and contact_id=${contactId} and plan_id=${planId} and external_id is null and parent_id is null and state in ('pending','requested')`;
    if (portal && existing) return String(existing.id);
    throw new CommerceError(
      "Já existe uma solicitação ou um vínculo para este serviço.",
    );
  });
}

export async function requestPlan(member: PortalMember, planId: string) {
  if (member.role !== "manager" || !(await commerceEnabled(member.org)))
    throw new CommerceError("Apenas o gestor da conta pode contratar.");
  return issue({
    org: member.org,
    contactId: member.contactId,
    actorId: "portal:" + member.id,
    planId,
    start: todayInBrazil(),
    portal: true,
  });
}

export async function acceptContract(
  member: PortalMember,
  contractId: string,
  bodyHash: string,
  signature: Parameters<typeof signatureData>[0],
) {
  if (member.role !== "manager" || !(await commerceEnabled(member.org)))
    throw new CommerceError("Apenas o gestor da conta pode aceitar.");
  const h = await headers();
  const evidence = encryptSecret(
    JSON.stringify({
      id: member.id,
      email: member.email,
      name: member.name,
      ip: clientIp(h),
      agent: h.get("user-agent")?.slice(0, 512),
      ...signatureData(signature),
      contractId,
      hash: bodyHash,
    }),
  );
  await getSql().begin(async (tx) => {
    await actor(tx, "portal:" + member.id);
    const [row] =
      await tx`update commerce_contract c set accepted_at=now(),evidence=${JSON.stringify(evidence)}::text::jsonb,state='accepted' where organization_id=${member.org} and contact_id=${member.contactId} and id=${contractId} and state='pending' and body_hash<>'' and body_hash=${bodyHash} and ends_on>${todayInBrazil()}::date
   and exists(select 1 from customer_portal_member m where m.id=${member.id} and m.organization_id=c.organization_id and m.contact_id=c.contact_id and m.active and m.role='manager') returning c.body`;
    if (!row)
      throw new CommerceError(
        "Confira a versão e a vigência. Este contrato não está mais disponível para aceite.",
      );
    // A transação também desfaz o histórico se o texto salvo não corresponder à versão lida.
    const body = decryptSecret(JSON.parse(row.body));
    if (createHash("sha256").update(body).digest("hex") !== bodyHash)
      throw new CommerceError(
        "O conteúdo do contrato mudou. Consulte a empresa antes de assinar.",
      );
  });
}

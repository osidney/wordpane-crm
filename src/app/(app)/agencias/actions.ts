"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { verticalActive } from "@/server/verticals/access";
import { getSql } from "@/lib/db";
import type { ActionFeedback } from "@/components/automation/action-form";
import { agencyEnabled, reviewAgencyDelivery } from "@/server/agency/service";
import { deliveryRevision, reviseDelivery } from "@/server/agency/delivery";
import { portalEnabled, portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { asaasEnabled } from "@/server/asaas/access";
import { makePortalTask } from "../atendimento-portal/actions";

const id = z.uuid();
const title = z.string().trim().min(1).max(140);
const text = z.string().trim().max(3000).default("");
const date = z.union([z.iso.date(), z.literal("")]).default("").transform(value => value || null);
const optionalId = z.union([id, z.literal("")]).default("").transform(value => value || null);
const optionalArtifact = z.string().trim().max(2048).default("").refine(value => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}).transform(value => value || null);

const baseAccount = { account: id };
const agencyInput = z.discriminatedUnion("op", [
  z.object({ op: z.literal("account"), name: title, brand: text, channels: text }),
  z.object({ op: z.literal("accountDetails"), ...baseAccount, name: title, brand: text, channels: text }),
  z.object({ op: z.literal("contact"), ...baseAccount, contact: z.string().min(1).max(250), role: z.enum(["main","approval","finance"]) }),
  z.object({ op: z.literal("removeContact"), ...baseAccount, contact: z.string().min(1).max(250) }),
  z.object({ op: z.literal("project"), ...baseAccount, title, summary: text, due: date }),
  z.object({ op: z.literal("projectState"), ...baseAccount, project: id, state: z.enum(["planned","active","done","paused"]), publish: z.enum(["yes","no"]) }),
  z.object({ op: z.literal("delivery"), ...baseAccount, project: id, title, description: text, artifact: optionalArtifact, due: date }),
  z.object({ op: z.literal("sendReview"), ...baseAccount, delivery: id }),
  deliveryRevision.extend(baseAccount),
  z.object({ op: z.literal("contract"), ...baseAccount, title, scope: text, starts: z.iso.date(), renews: date,
    monthly: z.union([z.string().regex(/^\d{1,7}(?:\.\d{1,2})?$/),z.literal("")]).default("")
      .transform(value => value ? Math.round(Number(value)*100) : null),
    proposal: optionalId, recurring: optionalId }),
  z.object({ op: z.literal("contractState"), ...baseAccount, contract: id, state: z.enum(["active","ended"]), renews: date }),
  z.object({ op: z.literal("requestTask"), ...baseAccount, request: id }),
]);

function changed(rows: readonly unknown[], message = "Confira os vínculos desta conta e tente novamente."): ActionFeedback {
  return rows.length ? { notice: "Alteração registrada." } : { error: message };
}

export async function agencyAction(_: ActionFeedback, data: FormData): Promise<ActionFeedback> {
  const staff = await getSessionOrNull();
  if (!staff || !canUseModule(staff, "agency", true) || needsConversationFilter(staff) ||
      !await agencyEnabled(staff.organizationId)) notFound();
  const parsed = agencyInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { error: "Confira os campos informados. Para arquivos, use um link HTTPS." };
  const e = parsed.data;
  const org = staff.organizationId;
  const db = getSql();
  let result: ActionFeedback;
  try {
    switch (e.op) {
      case "account":
        result = changed(await db`insert into agency_account (organization_id,name,brand,channels)
          values (${org},${e.name},${e.brand},${e.channels}) on conflict do nothing returning id`,
        "Já existe uma conta com esse nome.");
        break;
      case "accountDetails":
        result = changed(await db`update agency_account set name=${e.name},brand=${e.brand},channels=${e.channels}
          where organization_id=${org} and id=${e.account} returning id`);
        break;
      case "contact":
        if (!canUseModule(staff,"contacts")) notFound();
        result = changed(await db`insert into agency_contact (organization_id,account_id,contact_id,role)
          select a.organization_id,a.id,c.id,${e.role}
          from agency_account a join contact c on c.organization_id=a.organization_id and c.id=${e.contact} and c.archived_at is null
          where a.organization_id=${org} and a.id=${e.account}
          and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
          on conflict (organization_id,account_id,contact_id) do update set role=excluded.role returning contact_id`,
        "Selecione um contato disponível do CRM.");
        break;
      case "removeContact":
        if (!canUseModule(staff,"contacts")) notFound();
        result = changed(await db`delete from agency_contact where organization_id=${org} and account_id=${e.account}
          and contact_id=${e.contact} returning contact_id`);
        break;
      case "project":
        result = changed(await db`insert into agency_project (organization_id,account_id,title,summary,due_date)
          select organization_id,id,${e.title},${e.summary},${e.due}::date from agency_account
          where organization_id=${org} and id=${e.account} returning id`);
        break;
      case "projectState":
        result = changed(await db`update agency_project set state=${e.state},published=${e.publish==="yes"}
          where organization_id=${org} and account_id=${e.account} and id=${e.project} returning id`);
        break;
      case "delivery":
        result = changed(await db`insert into agency_delivery (organization_id,project_id,title,description,artifact_url,due_date)
          select organization_id,id,${e.title},${e.description},${e.artifact},${e.due}::date from agency_project
          where organization_id=${org} and account_id=${e.account} and id=${e.project} returning id`);
        break;
      case "reviseDelivery":
        result = await reviseDelivery(db, org, e.account, e);
        break;
      case "sendReview":
        if (!await portalEnabled(org)) return { error: "Ative o portal do cliente para solicitar a aprovação." };
        result = changed(await db`update agency_delivery d set state='review',submitted_at=now()
          from agency_project p where p.organization_id=d.organization_id and p.id=d.project_id
          and d.organization_id=${org} and d.id=${e.delivery} and d.state='draft'
          and p.account_id=${e.account} and p.published
          and exists (
            select 1 from agency_contact ac join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
            where ac.organization_id=p.organization_id and ac.account_id=p.account_id and ac.role in ('main','approval')
          ) returning d.id`,
        "Compartilhe o projeto no portal e vincule um contato responsável pela aprovação.");
        break;
      case "contract":
        if (e.renews && e.renews < e.starts) return { error: "A renovação precisa ser posterior ao início do contrato." };
        if (e.monthly === 0) return { error: "Informe uma mensalidade maior que zero ou deixe o valor em branco." };
        if ((e.monthly || e.recurring) && !canUseModule(staff,"finance",true)) notFound();
        if (e.recurring && !asaasEnabled()) notFound();
        if (e.proposal && (!canUseModule(staff,"proposals") || !await proposalsEnabled(org))) notFound();
        result = changed(await db`insert into agency_contract
          (organization_id,account_id,title,scope,monthly_cents,starts_on,renews_on,proposal_id,recurring_id)
          select a.organization_id,a.id,${e.title},${e.scope},${e.monthly},${e.starts}::date,${e.renews}::date,${e.proposal},${e.recurring}
          from agency_account a where a.organization_id=${org} and a.id=${e.account}
          and (${e.proposal}::uuid is null or exists (
            select 1 from crm_proposal p join agency_contact ac on ac.organization_id=p.organization_id
              and ac.contact_id=p.contact_id and ac.account_id=a.id
            where p.organization_id=a.organization_id and p.id=${e.proposal}
          )) and (${e.recurring}::uuid is null or exists (
            select 1 from recurring_billing b join lead l on l.organization_id=b.organization_id and l.id=b.lead_id
            join agency_contact ac on ac.organization_id=l.organization_id and ac.contact_id=l.contact_id and ac.account_id=a.id
            where b.organization_id=a.organization_id and b.id=${e.recurring} and b.provider_id is not null
          )) returning id`,
        "Selecione uma proposta e uma recorrência vinculadas a esta conta.");
        break;
      case "contractState":
        result = changed(await db`update agency_contract set state=${e.state},renews_on=${e.renews}::date
          where organization_id=${org} and account_id=${e.account} and id=${e.contract}
          and (${e.renews}::date is null or ${e.renews}::date>=starts_on) returning id`,
        "Confira se a nova data de renovação é posterior ao início do contrato.");
        break;
      case "requestTask": {
        if (!canUseModule(staff,"inbox",true) || !canUseModule(staff,"tasks",true)) notFound();
        const [request] = await db`select 1 from customer_portal_request r join agency_contact ac
          on ac.organization_id=r.organization_id and ac.contact_id=r.contact_id
          where r.organization_id=${org} and ac.account_id=${e.account} and r.id=${e.request}`;
        if (!request) return { error: "A solicitação não está vinculada a esta conta." };
        await makePortalTask(e.request);
        result = { notice: "Tarefa interna vinculada à solicitação." };
        break;
      }
    }
  } catch (error) {
    if ((error as { code?: string })?.code === "23505") return { error: "Já existe uma conta com esse nome." };
    throw error;
  }
  if (!result.error) {
    for (const path of ["/agencias", "/projetos", "/agenda", "/meu-dia", "/portal", "/inbox"]) revalidatePath(path);
  }
  return result;
}

export async function respondToAgencyDelivery(_: ActionFeedback, data: FormData): Promise<ActionFeedback> {
  const org = await portalOrganization();
  const member = org ? await portalSession(org) : null;
  if (!org || !member || !portalPermissions(member.role).support || !(await agencyEnabled(org) || await verticalActive(org,"projects"))) notFound();
  const input = z.object({ delivery: id, decision: z.enum(["approved","changes"]), note: text }).safeParse(Object.fromEntries(data));
  if (!input.success) return { error: "Confira a decisão e a observação." };
  if (input.data.decision === "changes" && !input.data.note)
    return { error: "Descreva o que precisa ser ajustado." };
  if (!await reviewAgencyDelivery(org, member.contactId, input.data.delivery, input.data.decision, input.data.note))
    return { error: "A entrega não está mais disponível para aprovação." };
  for (const path of ["/portal", "/agencias", "/projetos", "/agenda", "/meu-dia"]) revalidatePath(path);
  return { notice: input.data.decision === "approved" ? "Entrega aprovada." : "Pedido de ajustes registrado." };
}

"use server";

import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import type { PortalFormState } from "@/app/portal/actions";
import { emailInput, portalRole, portalUrl } from "@/server/customer-portal/access";
import { invitePortalMember, revokePortalMember } from "@/server/customer-portal/members";
import { portalStaff, canManagePortal } from "@/server/customer-portal/staff";
import { replyRequest, readAttachment, requestStates } from "@/server/customer-portal/requests";
import { sendAccountEmail } from "@/server/mail/smtp";

export async function grantAccess(_: PortalFormState, form: FormData): Promise<PortalFormState> {
  const staff = await portalStaff();
  if (!canManagePortal(staff)) notFound();
  const input = z.object({ contactId: z.string().min(1).max(250), email: emailInput, role: portalRole }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Selecione um contato, preencha o e-mail e escolha o acesso." };
  const { contactId, email, role } = input.data;
  const error = await invitePortalMember(staff.organizationId, contactId, email, role);
  revalidatePath("/atendimento-portal");
  return error ? { error } : { notice: "Convite enviado." };
}

export async function removeAccess(id: string) {
  const staff = await portalStaff();
  if (!canManagePortal(staff) || !z.uuid().safeParse(id).success) notFound();
  await revokePortalMember(staff.organizationId, id);
  revalidatePath("/atendimento-portal");
}

export async function answerRequest(id: string, _: PortalFormState, form: FormData): Promise<PortalFormState> {
  const staff = await portalStaff();
  if (!canUseModule(staff, "inbox", true) || !z.uuid().safeParse(id).success) notFound();
  const data = z.object({ status: requestStates, expected:z.uuid().optional(), body: z.string().trim().max(6000) }).safeParse(Object.fromEntries(form));
  if (!data.success) return { error: "Confira a situação e o texto de até 6.000 caracteres." };
  let file;
  try { file = await readAttachment(form); }
  catch (error) { return { error: (error as Error).message }; }
  const org = staff.organizationId;
  const contactId = await replyRequest(org, id, data.data.body, file, { kind: "team", expected:data.data.expected, status: data.data.status });
  if (!contactId) return {error:"A conversa mudou. Confira as novas mensagens antes de responder."};
  after(async () => {
    const recipients = await getSql()<{ email: string }[]>`select email from customer_portal_member
      where organization_id=${org} and contact_id=${contactId} and active and role in ('manager','support') order by created_at limit 20`;
    const results = await Promise.allSettled(recipients.map(({ email }) => sendAccountEmail({
      org, to: email, name: "", kind: "portalUpdate", url: portalUrl("?guia=solicitacoes&solicitacao=" + id),
    })));
    if (results.some(result => result.status === "rejected" || !result.value)) console.warn("[portal] Uma atualização de solicitação não foi entregue por e-mail.");
  });
  revalidatePath("/atendimento-portal");
  return { notice: "Atualização publicada no portal." };
}

export async function makePortalTask(id: string) {
  const staff = await portalStaff();
  if (!canUseModule(staff, "inbox", true) || !canUseModule(staff, "tasks", true) || !z.uuid().safeParse(id).success) notFound();
  const org = staff.organizationId;
  await getSql().begin(async tx => {
    const [request] = await tx<{ title: string; task_id: string | null; lead_id: string | null }[]>`
      select r.title,r.task_id,l.id as lead_id from customer_portal_request r
      left join lead l on l.organization_id=r.organization_id and l.id=r.lead_id and l.contact_id=r.contact_id
        and l.removed_from_funnel_at is null and ${canUseModule(staff,"pipeline")}
      where r.organization_id=${org} and r.id=${id} for update of r`;
    if (!request) notFound();
    if (request.task_id) return;
    const [member] = await tx<{ id: string }[]>`
      select m.id from member m join settings_module s on s.organization_id=m.organization_id and s.module='tasks'
      where m.organization_id=${org} and m.user_id=${staff.userId} and not m.team_invitation_pending limit 1`;
    if (!member) notFound();
    const hash = createHash("sha256").update(JSON.stringify(["customer-portal", id, request.title])).digest("hex");
    const description = "Solicitação do Portal do cliente. Abra /atendimento-portal?solicitacao=" + id + " para acompanhar o atendimento.";
    const links = request.lead_id ? [{ kind: "lead", id: request.lead_id }] : [];
    const [task] = await tx<{ id: string }[]>`insert into crm_task (organization_id, creator_id, assignee_id, title, description, request_id, request_hash, links)
      values (${org},${member.id},${member.id},${request.title},${description},${id},${hash},${JSON.stringify(links)}::text::jsonb)
      on conflict (organization_id,creator_id,request_id) do update set request_hash=crm_task.request_hash returning id`;
    if (!task) throw new Error("Não foi possível criar a tarefa.");
    await tx`update customer_portal_request set task_id=${task.id} where organization_id=${org} and id=${id}`;
  });
  revalidatePath("/atendimento-portal");
  revalidatePath("/tarefas");
}

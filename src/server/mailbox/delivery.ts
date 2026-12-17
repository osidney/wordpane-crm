import type {TransactionSql} from "postgres";
import {canDispatchCadence} from "@/server/prospecting/cadence-dispatch";
import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import type { ComposeMail, MailAttachment } from "@/lib/mailbox";
import { canUseModule } from "@/lib/auth/crm-access";
import { prospectingEnabled } from "@/server/prospecting/access";
import type { SessionContext } from "@/lib/auth/session";
import { mailboxScope } from "./access";
import { MailboxError, sendMailboxMail, type Credentials } from "./transport";

export async function saveMessage(session: SessionContext, input: ComposeMail, registerCadence?: (tx: TransactionSql) => Promise<void>) {
  const pg = getSql();
  return pg.begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${input.id},0))`;
    const [box] = await tx`select b.id,b.email,b.signature from crm_mailbox b
      where b.organization_id=${session.organizationId} and b.id=${input.mailbox} and b.active ${mailboxScope(session,true)} for share`;
    if (!box) throw new MailboxError("Caixa de e-mail indisponível para envio.",404);
    const [previous] = await tx`select state,thread_id,creator_id,mailbox_id,refs,attachments from crm_mail_message where id=${input.id}`;
    if (previous && (previous.mailbox_id !== box.id || previous.creator_id !== session.userId))
      throw new MailboxError("Rascunho indisponível.",404);
    if (previous && previous.state !== "draft") return { id: input.id, state: previous.state };
    const [parent] = input.reply ? await tx`select thread_id,refs,internet_id from crm_mail_message
      where id=${input.reply} and mailbox_id=${box.id} and state in ('sent','received')` : [];
    if (input.reply && !parent) throw new MailboxError("A mensagem original está indisponível.",404);
    const thread = parent?.thread_id ?? previous?.thread_id ?? input.id;
    if (previous && thread !== previous.thread_id) throw new MailboxError("Este rascunho pertence a outra conversa.",409);
    const refs: string[] = parent ? [...parent.refs, parent.internet_id].filter(Boolean).slice(-40) : previous?.refs ?? [];
    const state = input.mode === "draft" ? "draft" : "queued";
    const due = input.due ?? new Date().toISOString();
    const subject = input.subject || "(Rascunho)";
    const body = state === "queued" && box.signature ? input.body + "\n\n" + box.signature : input.body;
    let prospect: string | null = null;
    if (input.prospect) {
      if (!canUseModule(session,"prospecting") || !await prospectingEnabled(session.organizationId))
        throw new MailboxError("A empresa está indisponível.",404);
      const [company] = await tx`select id,email from prospect_company where id=${input.prospect} and organization_id=${session.organizationId}`;
      if (!company || (input.mode==="send" && !input.to.some(email=>email.toLowerCase()===String(company.email).trim().toLowerCase())))
        throw new MailboxError("Confirme o e-mail da empresa prospectada.");
      prospect=company.id;
    }
    await tx`insert into crm_mail_thread(id,mailbox_id,subject,unread,prospect_id)
      values(${thread},${box.id},${subject},false,${prospect}) on conflict do nothing`;


    await tx`insert into crm_mail_message(id,thread_id,mailbox_id,internet_id,sender,subject,body,recipients,attachments,refs,outgoing,state,due_at,creator_id)
      values(${input.id},${thread},${box.id},${"<" + input.id + "@" + String(box.email).split("@").at(-1) + ">"},${box.email},${subject},
        ${body},${JSON.stringify({to:input.to,cc:input.cc,bcc:input.bcc})}::text::jsonb,${JSON.stringify(input.attachments ?? previous?.attachments ?? [])}::text::jsonb,${tx.array(refs)}::text[],
        true,${state},${due}::timestamptz,${session.userId})
      on conflict(id) do update set subject=excluded.subject,body=excluded.body,recipients=excluded.recipients,attachments=excluded.attachments,
        state=excluded.state,due_at=excluded.due_at,created_at=now()`;
    if (!parent && !refs.length) await tx`update crm_mail_thread set subject=${subject},updated_at=now() where id=${thread}`;
    if(registerCadence){
      await registerCadence(tx);
      await tx`update crm_mail_message set prospect_cadence=true where id=${input.id}`;
    }
    return { id: input.id,state };
  });
}

type Delivery = { organization_id:string; prospect_cadence?:boolean; id: string; thread_id: string; mailbox_id: string; internet_id: string; sender: string; name: string;
  subject: string; body: string; refs: string[]; recipients: Pick<ComposeMail,"to"|"cc"|"bcc">;
  attachments: MailAttachment[]; credentials: EncryptedValue };
export async function deliverMailboxMessage() {
  const pg = getSql();
  await pg`update crm_mail_message set state='uncertain', error='Confirme o envio no provedor antes de reenviar.'
    where state='sending' and claimed_at < now()-interval '5 minutes'`;
  const [mail] = await pg<Delivery[]>`update crm_mail_message m set state='sending',claimed_at=now()
    from crm_mailbox b where m.mailbox_id=b.id and m.id=(
      select q.id from crm_mail_message q join crm_mailbox box on box.id=q.mailbox_id and box.active
      join settings_module s on s.organization_id=box.organization_id and s.module='mailbox'
      join member actor on actor.organization_id=box.organization_id and actor.user_id=q.creator_id
      where q.state='queued' and q.due_at<=now()
        and (actor.role='owner' or ((actor.crm_policy is null or actor.crm_policy->'modules'->>'mailbox'='operate') and exists(
          select 1 from crm_mailbox_member g where g.mailbox_id=box.id and g.member_id=actor.id and g.can_send)))
      order by q.due_at limit 1 for update of q skip locked)
    returning m.*,b.name,b.credentials,b.organization_id`;
  if (!mail) return;
  let state = "uncertain";
  let error: string | null = "O envio não pôde ser confirmado. Confira a pasta Enviados do provedor.";
  try {
    if(mail.prospect_cadence && !(await canDispatchCadence(mail.organization_id,mail.id,"email",mail.recipients.to[0] ?? ""))){
      await pg`update crm_mail_message set state='failed',error='Cadência interrompida. Confira a ficha e a autorização antes de continuar.' where id=${mail.id} and state='sending'`;
      return;
    }
    const credentials = JSON.parse(decryptSecret(mail.credentials)) as Credentials;
    const result = await sendMailboxMail(credentials.smtp,{
      ...mail.recipients, name:mail.name, from:mail.sender, subject:mail.subject, text:mail.body, refs:mail.refs,
      id:mail.internet_id, attachments:mail.attachments,
    });
    state = result.accepted.length ? "sent" : "failed";
    error = result.rejected.length ? "O servidor recusou um ou mais destinatários." : null;
  } catch (failure) {
    const code = (failure as { code?: string }).code;
    if (["EAUTH","EENVELOPE","ECONNECTION","EDNS"].includes(code ?? "") || failure instanceof MailboxError) {
      state = "failed";
      error = "O servidor SMTP recusou a conexão, a autenticação ou os destinatários.";
    }
  }
  await pg.begin(async tx => {
    await tx`update crm_mail_message set state=${state},error=${error},
      created_at=case when ${state === 'sent'} then now() else created_at end where id=${mail.id} and state='sending'`;
    if (state === "sent") await tx`update crm_mail_thread set updated_at=now() where id=${mail.thread_id}`;
  });
}

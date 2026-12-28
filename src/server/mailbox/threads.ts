import { newId } from "@/lib/db/ids";
import { emptyContactProfile } from "@/lib/contact-profile";
import { encryptSecret } from "@/lib/crypto";
import { emailAddress } from "@/lib/mailbox";
import { and, eq } from "drizzle-orm";
import { getSql, getDb, schema } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { canReadContact, canReadConversation, nativeVisibility } from "@/server/access/scope";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { mailboxScope, mailboxThread, threadUnread } from "./access";
import { renderMailHtml } from "./html";
import { MailboxError } from "./transport";
import { linkThreadReplies } from "./thread-timeline";

type MailboxFilter = { box: string; q: string; prospect: string };

function threadFilters(session: SessionContext, {box,q,prospect}: MailboxFilter, view: string) {
  const pg = getSql();
  return pg`b.organization_id=${session.organizationId} ${mailboxScope(session)} and (${!box} or b.id=${box})
    and (${!prospect} or t.prospect_id::text=${prospect})
    and case ${view} when 'archived' then t.archived when 'unread' then ${threadUnread()} and not t.archived
      when 'inbox' then not t.archived else true end
    and (${!q} or exists(select 1 from crm_mail_message m where m.thread_id=t.id
      and (m.trashed_at is not null)=${view === "trash"}
      and (m.state not in ('draft','queued','cancelled') or m.creator_id=${session.userId})
      and strpos(lower(concat_ws(' ',m.subject,m.sender,m.body)),lower(${q}))>0))`;
}

// Totais por mensagem, independentemente da busca e da página de conversas.
export async function folderCounts(session: SessionContext, box: string, prospect: string) {
  const pg = getSql();
  const [counts] = await pg`select
    count(*) filter (where not t.archived and m.state not in ('draft','queued') and m.trashed_at is null)::int as inbox,
    count(*) filter (where not t.archived and m.unread and m.state not in ('draft','queued') and m.trashed_at is null)::int as unread,
    count(*) filter (where m.state='sent' and m.trashed_at is null)::int as sent,
    count(*) filter (where m.state='draft' and m.trashed_at is null)::int as draft,
    count(*) filter (where m.state='queued' and m.trashed_at is null)::int as scheduled,
    count(*) filter (where t.archived and m.state not in ('draft','queued') and m.trashed_at is null)::int as archived,
    count(*) filter (where m.trashed_at is not null)::int as trash,
    (extract(epoch from max(m.trashed_at))*1000000)::bigint::text as "trashVersion"
    from crm_mail_message m join crm_mail_thread t on t.id=m.thread_id and t.mailbox_id=m.mailbox_id
    join crm_mailbox b on b.id=m.mailbox_id and b.active
    where b.organization_id=${session.organizationId} ${mailboxScope(session)} and (${!box} or b.id=${box})
      and (${!prospect} or t.prospect_id::text=${prospect}) and m.state<>'cancelled'
      and (m.state not in ('draft','queued') or m.creator_id=${session.userId})`;
  return counts;
}

// A confirmação vale apenas para as mensagens já na lixeira naquele instante.
export async function emptyTrash(session: SessionContext, box: string, version: string, expected: number) {
  const pg = getSql();
  await pg.begin(async tx => {
    const deleted = await tx`delete from crm_mail_message m using crm_mailbox b
      where m.mailbox_id=b.id and b.active and b.organization_id=${session.organizationId}
        ${mailboxScope(session)} and (${!box} or b.id=${box})
        and m.state in ('received','sent','failed') and m.trashed_at is not null
        and (extract(epoch from m.trashed_at)*1000000)::bigint <= ${version}::bigint`;
    if (deleted.count !== expected) throw new MailboxError("A lixeira mudou. Confira o total e tente novamente.",409);
  });
}

export async function threadList(session: SessionContext, options: MailboxFilter & { view: string; page: number }) {
  const pg = getSql();
  const {view,page} = options;
  return pg`select t.id,t.subject,${threadUnread()} as unread,t.archived,head.created_at as "updatedAt",b.name as account,
      head.sender,head.preview,head.state,
      exists(select 1 from crm_mail_message m where m.thread_id=t.id and m.trashed_at is null
        and m.state in ('received','sent','failed')) as "canTrash"
    from crm_mail_thread t join crm_mailbox b on b.id=t.mailbox_id and b.active
    join lateral (select m.sender,left(m.body,180) preview,m.state,m.created_at from crm_mail_message m
      where m.thread_id=t.id and (m.trashed_at is not null)=${view === 'trash'} and (m.state not in ('draft','queued','cancelled') or m.creator_id=${session.userId})
        and case ${view} when 'draft' then m.state='draft' when 'scheduled' then m.state='queued'
          when 'sent' then m.state='sent' else m.state not in ('draft','queued','cancelled') end
      order by m.created_at desc,m.id limit 1) head on true
    where ${threadFilters(session,options,view)}
    order by head.created_at desc,t.id limit 31 offset ${(page-1)*30}`;
}

export async function readThread(session: SessionContext, id: string, trash = false, note = "") {
  const row = await mailboxThread(session,id);
  if (!row) throw new MailboxError("Conversa de e-mail indisponível.",404);
  const pg = getSql();
  const messages = await pg<(Record<string, unknown> & { id: string; internetId: string | null; refs: string[] })[]>`select m.id,m.internet_id as "internetId",m.refs,m.subject,m.sender,m.body,m.recipients - case when m.creator_id=${session.userId} then '' else 'bcc' end as recipients,
      m.outgoing,m.state,m.unread,(m.html_body is not null) as "hasHtml",m.created_at as "createdAt",m.due_at as due,m.error,
      coalesce((select jsonb_agg(jsonb_build_object('name',file->>'name','index',ord-1))
          from jsonb_array_elements(m.attachments) with ordinality f(file,ord)),'[]') as attachments
    from crm_mail_message m join crm_mailbox b on b.id=m.mailbox_id and b.active
    where m.thread_id=${id} and (m.trashed_at is not null)=${trash} and b.organization_id=${session.organizationId} ${mailboxScope(session)}
      and (m.state not in ('draft','queued','cancelled') or m.creator_id=${session.userId}) order by m.created_at desc,m.id desc limit 100`;
  const contactAllowed = row.contactId && canUseModule(session,"contacts") && await canReadContact(session,row.contactId);
  const [contact] = contactAllowed ? await pg`select id,name,phone from contact
    where organization_id=${session.organizationId} and id=${row.contactId} and archived_at is null` : [];
  const [chat] = contact && canUseModule(session,"inbox") ? await pg`select c.id from conversation c
    join contact on contact.id=c.contact_id and contact.channel='whatsapp' and contact.phone is not null
    where c.contact_id=${contact.id} and c.organization_id=${session.organizationId} and not c.is_test ${nativeVisibility(pg,session,"c")}
    order by c.last_message_at desc nulls last limit 1` : [];
  const assignees = await pg`select m.id,u.name from crm_mailbox_member g join member m on m.id=g.member_id
    join "user" u on u.id=m.user_id where g.mailbox_id=${row.mailbox} and m.organization_id=${session.organizationId} order by u.name`;
  const notes = await pg`select n.id,u.name,n.body,n.created_at as "createdAt" from crm_mail_note n
    left join "user" u on u.id=n.author_id
    join crm_mail_thread t on t.id=n.thread_id join crm_mailbox b on b.id=t.mailbox_id and b.active
    where t.id=${id} and b.organization_id=${session.organizationId} ${mailboxScope(session)}
    order by (n.id=${note}) desc,n.created_at desc limit 50`;
  const bookings = canUseModule(session,"calendar") ? await pg`select bk.id,bk.title,bk.scheduled_at as date
    from crm_mail_booking link join booking bk on bk.id=link.booking_id and bk.organization_id=${session.organizationId}
    where link.thread_id=${id} and bk.status <> 'cancelada' order by bk.scheduled_at limit 10` : [];
  return { notes:notes.reverse(),bookings,thread: { ...row, contactId: contact?.id ?? null, leadId: contact && canUseModule(session,"pipeline") ? row.leadId : null },
    messages: linkThreadReplies(messages.reverse()), contact: contact ?? null,
    conversationId: chat && await canReadConversation(session,chat.id) ? chat.id : null, assignees };
}

export async function moveToTrash(session: SessionContext, id: string, trash: boolean) {
  const pg = getSql();
  const [moved] = await pg`update crm_mail_message m set trashed_at=case when ${trash} then now() else null end
    from crm_mailbox b where b.id=m.mailbox_id and b.active and b.organization_id=${session.organizationId}
      and m.id=${id} and m.state in ('received','sent','failed') ${mailboxScope(session)}
    returning m.id`;
  if (!moved) throw new MailboxError("Mensagem indisponível.",404);
}

export async function trashInboxThreads(session: SessionContext, filter: MailboxFilter, ids?: string[]) {
  const pg = getSql();
  const selected = ids ? pg`and t.id=any(${pg.array(ids)}::text[])` : pg``;
  const [result] = await pg<{threads: number}[]>`with moved as (
    update crm_mail_message m set trashed_at=now()
    from crm_mail_thread t join crm_mailbox b on b.id=t.mailbox_id and b.active
    where m.thread_id=t.id and m.mailbox_id=b.id and m.trashed_at is null and m.state in ('received','sent','failed')
      and ${threadFilters(session,filter,"inbox")} ${selected}
    returning m.thread_id
  ) select count(distinct thread_id)::int as threads from moved`;
  return { moved: result?.threads ?? 0 };
}

export async function readMessageHtml(session: SessionContext, id: string, remote: boolean) {
  const pg = getSql();
  const [row] = await pg`select m.html_body as html,m.attachments from crm_mail_message m
    join crm_mailbox b on b.id=m.mailbox_id and b.active
    where b.organization_id=${session.organizationId} and m.id=${id} ${mailboxScope(session)}
      and (m.state not in ('draft','queued','cancelled') or m.creator_id=${session.userId})`;
  if (!row?.html) throw new MailboxError("Versão HTML indisponível.",404);
  return renderMailHtml(row.html,row.attachments,remote);
}

export async function markMessagesRead(session: SessionContext, thread: string, ids: string[]) {
  const pg = getSql();
  await pg`update crm_mail_message m set unread=false
    from crm_mailbox b where b.id=m.mailbox_id and b.active and b.organization_id=${session.organizationId}
      and m.thread_id=${thread} and m.id=any(${pg.array(ids)}::text[])
      and m.unread and m.trashed_at is null ${mailboxScope(session)}`;
}

export async function updateThread(session: SessionContext,id: string, values: { archived?: boolean; unread?: boolean; assignee?: string | null }) {
  if (!await mailboxThread(session,id)) throw new MailboxError("Conversa indisponível.",404);
  const pg = getSql();
  const assignee = values.assignee;
  await pg.begin(async tx => {
    const [row] = await tx`update crm_mail_thread t set
        archived=coalesce(${values.archived ?? null},t.archived),unread=coalesce(${values.unread ?? null},t.unread),
        assignee_id=case when ${assignee !== undefined} then ${assignee ?? null} else t.assignee_id end
      from crm_mailbox b where b.id=t.mailbox_id and b.active and b.organization_id=${session.organizationId}
        and t.id=${id} ${mailboxScope(session)}
        and (${assignee ?? null}::text is null or exists(select 1 from crm_mailbox_member where mailbox_id=b.id and member_id=${assignee ?? null}))
      returning t.mailbox_id`;
    if (!row) throw new MailboxError("Escolha um responsável com acesso à caixa.");
    if (values.unread === undefined) return;
    if (values.unread) {
      await tx`update crm_mail_message set unread=true where id=(
        select id from crm_mail_message where thread_id=${id} and mailbox_id=${row.mailbox_id}
          and state not in ('draft','queued','cancelled') and trashed_at is null
        order by created_at desc,id desc limit 1)`;
    } else {
      await tx`update crm_mail_message set unread=false
        where thread_id=${id} and mailbox_id=${row.mailbox_id} and unread and trashed_at is null`;
    }
  });
}

export async function linkContact(session: SessionContext,thread: string,contact: string,stage?: string) {
  const row = await mailboxThread(session,thread);
  if (!row || !canUseModule(session,"contacts",true) || !await canReadContact(session,contact))
    throw new MailboxError("A conversa ou o contato está indisponível.",404);
  if (stage && !canUseModule(session,"pipeline",true)) throw new MailboxError("Você não pode criar negociações.",403);
  const db = getDb(), org = session.organizationId;
  return db.transaction(async tx => {
    const [person] = await tx.select({id:schema.contact.id,archived:schema.contact.archivedAt}).from(schema.contact)
      .where(and(eq(schema.contact.organizationId,org),eq(schema.contact.id,contact))).for("share");
    if (!person || person.archived) throw new MailboxError("Selecione um contato ativo.");
    let lead: string | null = null;
    if (stage) {
      const [allowedStage] = await tx.select({id:schema.pipelineStage.id}).from(schema.pipelineStage)
        .where(and(eq(schema.pipelineStage.organizationId,org),eq(schema.pipelineStage.id,stage),eq(schema.pipelineStage.kind,"open"))).for("share");
      if (!allowedStage) throw new MailboxError("Escolha uma etapa aberta do funil.");
      const [existing] = await tx.select({id:schema.lead.id,removed:schema.lead.removedFromFunnelAt}).from(schema.lead)
        .where(and(eq(schema.lead.organizationId,org),eq(schema.lead.isPrimary, true), eq(schema.lead.contactId,contact)));
      if (existing?.removed) throw new MailboxError("Este contato tem uma negociação removida. Restaure pelo contato antes de vincular.",409);
      const created = existing ?? await createLeadForContact({ organizationId:org,contactId:contact,stageId:stage,
        source:"dueno",actorUserId:session.userId,at:new Date() },tx);
      if (!created) throw new MailboxError("Uma negociação já existe. Tente vincular novamente.",409);
      lead = created.id;
    }
    const linked = await tx.update(schema.crmMailThread).set({contactId:contact,leadId:lead ?? (row.contactId === contact ? row.leadId : null)})
      .where(and(eq(schema.crmMailThread.mailboxId,row.mailbox),eq(schema.crmMailThread.id,thread))).returning({id:schema.crmMailThread.id});
    if (!linked.length) throw new MailboxError("A conversa está indisponível.",404);
    return { lead };
  });
}

export async function downloadAttachment(session: SessionContext, id: string,index: number) {
  const pg = getSql();
  const [row] = await pg`select m.attachments->${index}::int as file from crm_mail_message m
    join crm_mailbox b on b.id=m.mailbox_id and b.active
    where b.organization_id=${session.organizationId} and m.id=${id} ${mailboxScope(session)}
      and (m.state not in ('draft','queued','cancelled') or m.creator_id=${session.userId})`;
  if (!row?.file) throw new MailboxError("Anexo indisponível.",404);
  const name = encodeURIComponent(String(row.file.name).replace(/[!'()*]/g,"_"));
  return new Response(new Uint8Array(Buffer.from(row.file.data,"base64")),{
    headers: { "Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename*=UTF-8''"+name,
      "X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store" },
  });
}

export async function createContactFromEmail(session: SessionContext, thread: string, name: string) {
  if (!canUseModule(session,"contacts",true) || !await mailboxThread(session,thread))
    throw new MailboxError("Conversa indisponível.",404);
  const pg=getSql(),org=session.organizationId;
  const [mail]=await pg<{sender:string}[]>`select m.sender from crm_mail_message m join crm_mailbox b on b.id=m.mailbox_id and b.active
    where m.thread_id=${thread} and m.state='received' and m.trashed_at is null and b.organization_id=${org} ${mailboxScope(session)}
    order by m.created_at desc limit 1`;
  const address=emailAddress.safeParse(mail?.sender.toLowerCase());
  if (!address.success) throw new MailboxError("A conversa não tem um remetente válido.");
  const email=address.data, identity="prospect-email:"+email;
  const id=await pg.begin(async tx=>{
    await tx`select pg_advisory_xact_lock(hashtextextended(${org+":prospect-contact:"+identity},0))`;
    const matches=await tx`select id,archived_at from contact where organization_id=${org}
      and (wa_identity=${identity} or (archived_at is null and lower(coalesce(ficha->>'E-mail',ficha->>'email',ficha->>'Email'))=${email}))
      order by id limit 2`;
    if(matches.length>1) throw new MailboxError("Há mais de um cadastro para este e-mail. Selecione o contato manualmente.",409);
    if(matches[0]?.archived_at) throw new MailboxError("Restaure o contato arquivado antes de vinculá-lo.",409);
    if(matches[0]) return String(matches[0].id);
    const [contact]=await tx`insert into contact(id,organization_id,name,name_source,wa_identity,source,ficha,directory_profile)
      values(${newId("contact")},${org},${name},'manual',${identity},'otro',
        ${JSON.stringify({Origem:"Caixa de e-mail","E-mail":email})}::text::jsonb,
        ${JSON.stringify(encryptSecret(JSON.stringify({...emptyContactProfile(),email})))}::text::jsonb)
      returning id`;
    return String(contact?.id);
  });
  await linkContact(session,thread,id);
  return { id };
}

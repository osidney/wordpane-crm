import { sql } from "drizzle-orm";
import type { ISql } from "postgres";
import { getDb, getSql } from "@/lib/db";
import { canUseModule, type CrmModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { canReadContact, canReadConversation, readCrmAccess } from "@/server/access/scope";
import { readableLead } from "@/server/access/authorize";
import { mailboxScope, mailboxThread } from "@/server/mailbox/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { prospectingEnabled } from "@/server/prospecting/access";
import { mentionHref, type MentionKind } from "@/lib/mentions";

const modules = { conversation:"inbox", lead:"pipeline", mail:"mailbox", proposal:"proposals", prospect:"prospecting" } satisfies Record<MentionKind,CrmModule>;
type Target = { label: string };
type Recipient = { id: string; name: string; email: string; userId: string; role: string };

export class MentionError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}

export async function mentionTarget(session: SessionContext, kind: MentionKind, record: string, write = false): Promise<Target | null> {
  if (!canUseModule(session,modules[kind],write)) return null;
  const pg = getSql(), org = session.organizationId;
  switch (kind) {
    case "conversation": {
      const [row] = await pg<Target[]>`select ct.name as label from conversation c join contact ct
        on ct.id=c.contact_id and ct.organization_id=c.organization_id
        where c.organization_id=${org} and c.id=${record} and not c.is_test`;
      return row && await canReadConversation(session,record) ? row : null;
    }
    case "lead": {
      const [row] = await pg<Target[]>`select ct.name as label from lead l join contact ct
        on ct.id=l.contact_id and ct.organization_id=l.organization_id
        where l.organization_id=${org} and l.id=${record} and l.removed_from_funnel_at is null`;
      return row && await readableLead(session,record) ? row : null;
    }
    case "mail": {
      const thread = await mailboxThread(session,record);
      if (!thread) return null;
      if (write) {
        const [allowed] = await pg`select b.id from crm_mailbox b where id=${thread.mailbox} and organization_id=${org} and active
          ${mailboxScope(session,true)}`;
        if (!allowed) return null;
      }
      return {label:thread.subject};
    }
    case "prospect": {
      if (!await prospectingEnabled(org)) return null;
      const [row] = await pg<(Target & {contact: string|null})[]>`select name as label,contact_id as contact
        from prospect_company where organization_id=${org} and id::text=${record}`;
      return row && (!row.contact || await canReadContact(session,row.contact)) ? row : null;
    }
    case "proposal": {
      if (!await proposalsEnabled(org)) return null;
      const [row] = await pg<(Target & {contact: string})[]>`select title as label,contact_id as contact
        from crm_proposal where organization_id=${org} and id::text=${record}`;
      return row && await canReadContact(session,row.contact) ? row : null;
    }
  }
}

export async function mentionCandidates(session: SessionContext,kind:MentionKind,record:string,ids?:string[],query = "") {
  if (!await mentionTarget(session,kind,record,true)) throw new MentionError("Registro indisponível.",404);
  const pg=getSql();
  const people = await pg<Recipient[]>`select m.id,u.name,u.email,u.id as "userId",m.role from member m
    join "user" u on u.id=m.user_id where m.organization_id=${session.organizationId} and u.id<>${session.userId}
    ${ids ? pg`and m.id=any(${pg.array(ids)}::text[])` : pg`and (strpos(lower(u.name),lower(${query}))>0 or strpos(lower(u.email),lower(${query}))>0)`}
    order by u.name,m.id`;
  const allowed: {id:string;name:string;email:string}[] = [];
  for (const person of people) {
    const viewer = {...session,userId:person.userId,role:person.role,
      access:person.role === "owner" ? undefined : await readCrmAccess(session.organizationId,person.userId)};
    if (await mentionTarget(viewer,kind,record)) allowed.push({id:person.id,name:person.name,email:person.email});
    if (!ids && allowed.length === 30) break;
  }
  return allowed;
}

export async function requireMentionRecipients(session: SessionContext,kind:MentionKind,record:string,ids?:string[]) {
  const distinct = [...new Set(ids ?? [])];
  if (!distinct.length) return distinct;
  const allowed = await mentionCandidates(session,kind,record,distinct);
  if (allowed.length !== distinct.length) throw new MentionError("Uma pessoa selecionada perdeu o acesso a este registro. Revise as menções.");
  return distinct;
}

type Note = { kind: MentionKind; record: string; note: string };
export async function writeMentions(tx: Pick<ReturnType<typeof getDb>,"execute">, session: Pick<SessionContext,"organizationId"|"userId">, {kind,record,note}:Note, recipients:string[]) {
  if (!recipients.length) return;
  const values = sql.join(recipients.map(id => sql`(${session.organizationId},${id},${session.userId},${kind},${record},${note})`),sql`,`);
  await tx.execute(sql`insert into crm_mention(organization_id,recipient_id,author_id,kind,record_id,note_id)
    values ${values} on conflict do nothing`);
}
export async function writePgMentions(tx: ISql,session:SessionContext,{kind,record,note}:Note,recipients:string[]) {
  if (!recipients.length) return;
  await tx`insert into crm_mention(organization_id,recipient_id,author_id,kind,record_id,note_id)
    select ${session.organizationId},member_id,${session.userId},${kind},${record},${note}
    from unnest(${tx.array(recipients)}::text[]) as people(member_id) on conflict do nothing`;
}

export async function unreadMentions(session:SessionContext) {
  const pg=getSql();
  const rows=await pg<{id:string;kind:MentionKind;record:string;note:string;createdAt:string | Date;author:string|null}[]>`
    select n.id,n.kind,n.record_id as record,n.note_id as note,n.created_at as "createdAt",a.name as author
    from crm_mention n join member m on m.id=n.recipient_id and m.organization_id=n.organization_id
    left join "user" a on a.id=n.author_id
    where n.organization_id=${session.organizationId} and m.user_id=${session.userId} and n.seen_at is null
    and case n.kind
      when 'conversation' then exists(select 1 from conversation_note c where c.id=n.note_id and c.conversation_id=n.record_id and c.organization_id=n.organization_id)
      when 'lead' then exists(select 1 from lead_activity l where l.id=n.note_id and l.lead_id=n.record_id)
      when 'mail' then exists(select 1 from crm_mail_note e where e.id=n.note_id and e.thread_id=n.record_id)
      else exists(select 1 from crm_internal_comment c where c.id::text=n.note_id and c.record_id=n.record_id
        and c.kind=n.kind and c.organization_id=n.organization_id) end
    order by n.created_at desc,n.id desc limit 60`;
  const allowed = await Promise.all(rows.map(async row => {
    const target=await mentionTarget(session,row.kind,row.record);
    return target ? {id:row.id,version:1,kind:"crmMention" as const,contact:target.label,
      action:(row.author || "Uma pessoa da equipe") + " mencionou você",
      due:new Date(row.createdAt).toISOString(),href:mentionHref(row.kind,row.record,row.note)} : null;
  }));
  return allowed.filter(item=>item!==null).slice(0,30);
}

export async function markMentionSeen(session:SessionContext,id:string) {
  await getSql()`update crm_mention n set seen_at=now() from member m
    where m.id=n.recipient_id and m.organization_id=n.organization_id
      and n.organization_id=${session.organizationId} and m.user_id=${session.userId} and n.id=${id} and n.seen_at is null`;
}

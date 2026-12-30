import { connectionAllowed } from "@/server/channels/connection-access";
import { conversationScope } from "@/server/access/scope";
import { active, canReceiveInboxEmail, emailRecipientFields } from "@/server/team/access";
import {randomUUID} from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { publish } from "@/server/events/bus";
import { accountAccess, verifyThread } from "@/server/zernio/inbox-extra";
import { isEmailPlatform } from "@/lib/zernio-inbox";

const ref = z.string().min(1).max(2048);
const input = z.object({
  summary:z.string().trim().max(2500).optional(),
  id: ref, previous: ref.nullable(), assignee: ref.nullable(),
  email: z.object({ accountId: ref, proof: z.string().length(64) }).optional(),
});
const conflict = () => apiError(409, "assignment_changed", "Outro atendente alterou o responsável. Confira a seleção atual.");

export const PUT = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, input);
  if (!parsed.ok) return parsed.response;
  const {id, previous, assignee, email} = parsed.data;
  const org = session.organizationId;
  const {member, conversation, emailAssignment: mail} = schema;
  let mailbox: string | undefined;
  if (email) {
    const access = verifyThread(org, email.accountId, id, email.proof) && await connectionAllowed(session,"zernio:"+email.accountId) && await accountAccess(org, email.accountId);
    if (!access || !isEmailPlatform(access.platform)) return apiError(404, "not_found", "Conversa não encontrada.");
    mailbox = access.mailbox;
  }
  const result = await getDb().transaction(async tx => {
    if (assignee) {
      const [target] = await tx.select({id:member.id, ...(email ? emailRecipientFields(org) : {})}).from(member)
        .where(and(active(org, true), eq(member.id, assignee))).for("share");
      if (!target) return apiError(422, "invalid_member", "Selecione um integrante ativo com permissão para operar a Caixa de entrada.");
      if (email && !canReceiveInboxEmail(target))
        return apiError(422, "email_scope", "O perfil deste usuário não permite acessar as conversas de e-mail da Zernio.");
      const [account] = email
        ? [{key:"zernio:"+email.accountId}]
        : await tx.select({key:sql<string | null>`crm_contact_connection(${schema.contact.channel},${schema.contact.waIdentity})`})
          .from(conversation).innerJoin(schema.contact,and(eq(schema.contact.organizationId,org),eq(schema.contact.id,conversation.contactId)))
          .where(scoped(conversation.organizationId,org,eq(conversation.id,id),conversationScope(session)));
      if (!account) return apiError(404,"not_found","Conversa não encontrada.");
      const [access] = await tx.select({allowed:sql<boolean>`crm_can_use_connection(${org},${account.key},${assignee})`}).from(member)
        .where(scoped(member.organizationId,org,eq(member.id,assignee)));
      if (!access?.allowed) return apiError(422,"connection_scope","Este usuário precisa ter acesso à conexão para receber a conversa.");
    }
    if (mailbox) {
      const where = scoped(mail.organizationId,org,eq(mail.mailbox,mailbox),eq(mail.threadId,id));
      if (previous) {
        const match = scoped(mail.organizationId,org,where,eq(mail.assigneeId,previous));
        const rows = assignee ? await tx.update(mail).set({assigneeId:assignee}).where(match).returning()
          : await tx.delete(mail).where(match).returning();
        if (!rows.length) return conflict();
      } else if (assignee) {
        const rows = await tx.insert(mail).values({organizationId:org,mailbox,threadId:id,assigneeId:assignee}).onConflictDoNothing().returning();
        if (!rows.length) return conflict();
      }
    } else {
      const rows = await tx.update(conversation).set({assigneeId:assignee, updatedAt:new Date()})
        .where(scoped(conversation.organizationId,org,eq(conversation.id,id),eq(conversation.isTest,false), conversationScope(session),
          previous ? eq(conversation.assigneeId,previous) : isNull(conversation.assigneeId))).returning({id:conversation.id});
      if (!rows.length) return conflict();
    }
    if(assignee && parsed.data.summary){
      if(mailbox)await tx.execute(sql`insert into email_handoff(organization_id,mailbox,thread,summary) values(${org},${mailbox},${id},${parsed.data.summary}) on conflict(organization_id,mailbox,thread) do update set summary=excluded.summary`);
      else await tx.insert(schema.conversationNote).values({id:randomUUID(),organizationId:org,conversationId:id,authorUserId:session.userId,texto:"Resumo da transferência\n"+parsed.data.summary});
    }
    return Response.json({ok:true});
  });
  if (result.ok) publish(org,{type:"assignment.changed",data:{email:!!email}});
  return result;
});

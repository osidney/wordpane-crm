import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { publish } from "@/server/events/bus";
import { accountAccess, verifyThread } from "@/server/zernio/inbox-extra";
import { isEmailPlatform } from "@/lib/zernio-inbox";

const ref = z.string().min(1).max(2048);
const input = z.object({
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
    const access = verifyThread(org, email.accountId, id, email.proof) && await accountAccess(org, email.accountId);
    if (!access || !isEmailPlatform(access.platform)) return apiError(404, "not_found", "Conversa não encontrada.");
    mailbox = access.mailbox;
  }
  const result = await getDb().transaction(async tx => {
    if (assignee) {
      const [target] = await tx.select({id:member.id}).from(member)
        .where(scoped(member.organizationId, org, eq(member.id, assignee))).for("key share");
      if (!target) return apiError(422, "invalid_member", "Selecione um integrante da equipe.");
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
        .where(scoped(conversation.organizationId,org,eq(conversation.id,id),eq(conversation.isTest,false),
          previous ? eq(conversation.assigneeId,previous) : isNull(conversation.assigneeId))).returning({id:conversation.id});
      if (!rows.length) return conflict();
    }
    return Response.json({ok:true});
  });
  if (result.ok) publish(org,{type:"assignment.changed",data:{email:!!email}});
  return result;
});

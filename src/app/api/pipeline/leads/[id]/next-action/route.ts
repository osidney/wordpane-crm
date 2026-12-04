import { teamDirectory } from "@/server/team/directory";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const input = z.object({ version:z.number().int().nonnegative(),
  action:z.object({reminderMinutes:z.union([z.literal(5),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]).nullable().optional(),title:z.string().trim().min(1).max(200),due:z.iso.datetime(),owner:z.string().min(1).max(128)}).nullable() });
export const GET = withAuth(async (session, _request: Request, ctx:{params:Promise<{id:string}>}) => {
  const {id} = await ctx.params;
  const {lead, conversation} = schema;
  const [record] = await getDb().select({id:lead.id,nextAction:lead.nextAction,nextDue:lead.nextDue,
    reminderMinutes:lead.reminderMinutes,nextOwner:lead.nextOwner,nextVersion:lead.nextVersion,conversationOwner:conversation.assigneeId})
    .from(lead).leftJoin(conversation,and(eq(conversation.contactId,lead.contactId),eq(conversation.organizationId,lead.organizationId),eq(conversation.isTest,false)))
    .where(scoped(lead.organizationId, session.organizationId, eq(lead.id,id), isNull(lead.removedFromFunnelAt))).limit(1);
  if (!record) return apiError(404,"not_found","Oferta não encontrada.");
  return Response.json({lead:record,team:await teamDirectory(session.organizationId,session.userId)}, {headers:{"Cache-Control":"no-store"}});
});
export const PUT = withAuth(async(session,request:Request,ctx:{params:Promise<{id:string}>})=>{
  const parsed=await parseBody(request,input);
  if(!parsed.ok) return parsed.response;
  const {id}=await ctx.params, org=session.organizationId;
  const {version,action}=parsed.data;
  const {member,lead}=schema;
  return getDb().transaction(async tx=>{
    if(action){
      const [owner]=await tx.select({id:member.id}).from(member)
        .where(scoped(member.organizationId,org,eq(member.id,action.owner))).for("key share");
      if(!owner) return apiError(422,"invalid_member","Selecione um integrante da equipe.");
    }
    const [previous] = await tx.select({ title: lead.nextAction, due: lead.nextDue }).from(lead)
      .where(scoped(lead.organizationId, org, eq(lead.id,id), isNull(lead.removedFromFunnelAt), eq(lead.nextVersion,version))).for("update");
    if (!previous) return apiError(409,"action_changed","A oferta foi alterada. Confira a próxima ação atualizada.");
    const rows=await tx.update(lead).set({nextAction:action?.title??null,nextDue:action?new Date(action.due):null,
      reminderMinutes:action ? action.reminderMinutes : 15,
      nextOwner:action?.owner??null,nextVersion:version+1})
      .where(scoped(lead.organizationId,org,eq(lead.id,id), isNull(lead.removedFromFunnelAt),eq(lead.nextVersion,version))).returning({id:lead.id});
    const title = action?.title ?? previous.title;
    if (rows.length && title) {
      await tx.insert(schema.leadActivity).values({ id: crypto.randomUUID(), leadId: id, actorId: session.userId,
        kind: action ? (previous.title ? "updated" : "scheduled") : "completed",
        body: title, due: action ? new Date(action.due) : previous.due });
    }
    return rows.length?Response.json({ok:true}):apiError(409,"action_changed","A oferta foi alterada. Confira a próxima ação atualizada.");
  });
});

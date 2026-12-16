import { additionalActions } from "@/server/leads/pending-actions";
import { conversationScope } from "@/server/access/scope";
import { teamDirectory } from "@/server/team/directory";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const input = z.object({ target:z.union([z.literal("current"),z.literal("new"),z.uuid()]).default("current"), version:z.number().int().nonnegative(),
  action:z.object({reminderMinutes:z.union([z.literal(5),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]).nullable().optional(),title:z.string().trim().min(1).max(200),due:z.iso.datetime(),owner:z.string().min(1).max(128)}).nullable() });
export const GET = withAuth(async (session, _request: Request, ctx:{params:Promise<{id:string}>}) => {
  const {id} = await ctx.params;
  const {lead, conversation} = schema;
  const [record] = await getDb().select({additionalActions,id:lead.id,nextAction:lead.nextAction,nextDue:lead.nextDue,
    reminderMinutes:lead.reminderMinutes,nextOwner:lead.nextOwner,nextVersion:lead.nextVersion,conversationOwner:conversation.assigneeId})
    .from(lead).leftJoin(conversation,and(conversationScope(session),eq(conversation.contactId,lead.contactId),eq(conversation.organizationId,lead.organizationId),eq(conversation.isTest,false)))
    .where(scoped(lead.organizationId, session.organizationId, eq(lead.id,id), isNull(lead.removedFromFunnelAt))).limit(1);
  if (!record) return apiError(404,"not_found","Oferta não encontrada.");
  return Response.json({lead:record,team:await teamDirectory(session.organizationId,session.userId)}, {headers:{"Cache-Control":"no-store"}});
});
export const PUT = withAuth(async(session,request:Request,ctx:{params:Promise<{id:string}>})=>{
  const parsed=await parseBody(request,input);
  if(!parsed.ok) return parsed.response;
  const {id}=await ctx.params, org=session.organizationId;
  const {version,action,target}=parsed.data;
  const {member,lead}=schema;
  return getDb().transaction(async tx=>{
    if(action){
      const [owner]=await tx.select({id:member.id}).from(member)
        .where(scoped(member.organizationId,org,eq(member.id,action.owner))).for("key share");
      if(!owner) return apiError(422,"invalid_member","Selecione um integrante da equipe.");
    }
    const [record] = await tx.select().from(lead)
      .where(scoped(lead.organizationId, org, eq(lead.id,id), isNull(lead.removedFromFunnelAt), eq(lead.nextVersion,version))).for("update");
    const conflict = () => apiError(409,"action_changed","A negociação mudou. Confira as ações atualizadas.");
    if (!record) return conflict();

    const pending = schema.leadPendingAction;
    const scope = scoped(pending.organizationId, org, eq(pending.leadId,id));
    const queue = await tx.select().from(pending).where(scope).orderBy(pending.due,pending.id).for("update");
    const stored = new Set(queue.map(item => item.id));
    if (record.nextAction) queue.unshift({
      organizationId: org, leadId: id, id: "current", title: record.nextAction, due: record.nextDue,
      owner: record.nextOwner, reminderMinutes: record.reminderMinutes, seen: record.reminderSeenVersion === version,
    });
    const index = queue.findIndex(item => item.id === target);
    const previous = queue[index];
    if (!previous && (!action || (target !== "new" && target !== "current"))) return conflict();
    const title = action?.title ?? previous?.title;
    if (!title) return conflict();
    if (action) {
      queue[index < 0 ? queue.length : index] = {
        organizationId: org, leadId: id, id: previous?.id ?? crypto.randomUUID(),
        title: action.title, due: new Date(action.due), owner: action.owner,
        reminderMinutes: action.reminderMinutes === undefined ? 15 : action.reminderMinutes, seen: false,
      };
    } else queue.splice(index,1);

    // Existing consumers read the first deadline directly from the negotiation.
    const [first, ...rest] = queue.sort((a,b) => (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
    await tx.update(lead).set({
      nextAction:first?.title ?? null, nextDue:first?.due ?? null, nextOwner:first?.owner ?? null,
      reminderMinutes:first ? first.reminderMinutes : 15,
      reminderSeenVersion:first?.seen ? version+1 : null, nextVersion:version+1,
    }).where(scoped(lead.organizationId,org,eq(lead.id,id)));
    // Only the edited item and the earliest deadline can change slots.
    const changed = [...stored].filter(key => key === target || key === first?.id);
    if (changed.length) await tx.delete(pending).where(and(scope,inArray(pending.id,changed)));
    const toStore = rest.filter(item => !stored.has(item.id) || item.id === target);
    if (toStore.length) await tx.insert(pending).values(toStore.map(item =>
      item.id === "current" ? {...item, id:crypto.randomUUID()} : item));
    await tx.insert(schema.leadActivity).values({
      id: crypto.randomUUID(), leadId: id, actorId: session.userId,
      kind: action ? (previous ? "updated" : "scheduled") : "completed",
      body: title, due: action ? new Date(action.due) : previous?.due,
    });
    return Response.json({ok:true});
  });
});

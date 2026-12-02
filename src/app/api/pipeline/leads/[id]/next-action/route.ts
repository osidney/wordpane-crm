import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const input = z.object({ version:z.number().int().nonnegative(),
  action:z.object({reminderMinutes:z.union([z.literal(5),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]).nullable().optional(),title:z.string().trim().min(1).max(200),due:z.iso.datetime(),owner:z.string().min(1).max(128)}).nullable() });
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
    const rows=await tx.update(lead).set({nextAction:action?.title??null,nextDue:action?new Date(action.due):null,
      reminderMinutes:action ? action.reminderMinutes : 15,
      nextOwner:action?.owner??null,nextVersion:version+1})
      .where(scoped(lead.organizationId,org,eq(lead.id,id),eq(lead.nextVersion,version))).returning({id:lead.id});
    return rows.length?Response.json({ok:true}):apiError(409,"action_changed","A oferta foi alterada. Confira a próxima ação atualizada.");
  });
});

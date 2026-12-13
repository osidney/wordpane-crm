import { randomBytes, createHash } from "node:crypto";
import { isNull, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { formMappingSchema } from "@/lib/form-mapping";
import { lockFormIntake } from "@/server/forms/intake";

const input = z.object({
  entryStage: z.string().nullish(), name: z.string().trim().min(1).max(100),
  owner: z.string().min(1), minutes: z.number().int().min(1).max(10080),
  mapping: formMappingSchema.default({}),
});
const denied=()=>apiError(403,"forbidden","Apenas administradores podem configurar webhooks.");
export const POST=withAuth(async(session,req:Request)=>{
  if(!canConfigure(session.role)) return denied();
  const p=await parseBody(req,input);
  if(!p.ok) return p.response;
  const {member,formHook}=schema;
  const [owner]=await getDb().select({id:member.id}).from(member).where(scoped(member.organizationId,session.organizationId,eq(member.id,p.data.owner)));
  if(!owner) return apiError(422,"owner","Selecione um responsável da empresa.");
  if(p.data.entryStage){
    const st=schema.pipelineStage;
    const [entry]=await getDb().select({id:st.id}).from(st).where(scoped(st.organizationId,session.organizationId,eq(st.id,p.data.entryStage),eq(st.kind,"open")));
    if(!entry)return apiError(422,"stage","Selecione uma etapa aberta da empresa.");
  }
  const token=randomBytes(32).toString("hex");
  await getDb().insert(formHook).values({id:crypto.randomUUID(),organizationId:session.organizationId,
    tokenHash:createHash("sha256").update(token).digest("hex"),name:p.data.name,ownerId:owner.id,entryStage:p.data.entryStage||null,minutes:p.data.minutes,mapping:p.data.mapping});
  return Response.json({path:"/api/webhooks/forms/"+token},{status:201,headers:{"Cache-Control":"no-store"}});
});
export const DELETE=withAuth(async(session,req:Request)=>{
  if(!canConfigure(session.role)) return denied();
  const p=await parseBody(req,z.object({id:z.uuid()}));if(!p.ok)return p.response;
  const { formHook, formReceipt } = schema;
  const org = session.organizationId;
  return getDb().transaction(async tx => {
    await lockFormIntake(tx, org);
    const [pending] = await tx.select({ hook: formReceipt.hookId }).from(formReceipt).where(scoped(
      formReceipt.organizationId, org, eq(formReceipt.hookId, p.data.id), isNotNull(formReceipt.review),
    )).limit(1);
    if (pending) return apiError(409, "pending", "Revise os envios pendentes antes de desativar esta integração.");
    await tx.delete(formHook).where(scoped(formHook.organizationId, org, eq(formHook.id, p.data.id),isNull(formHook.draft)));
    return new Response(null, { status: 204 });
  });
});

export const PATCH=withAuth(async(session,req:Request)=>{
  if(!canConfigure(session.role)) return denied();
  const parsed=await parseBody(req,z.object({
    id: z.uuid(), entryStage: z.string().nullable().optional(), mapping: formMappingSchema.optional(),
  }).refine(value => value.entryStage !== undefined || value.mapping !== undefined));
  if(!parsed.ok)return parsed.response;
  const { entryStage, mapping, id } = parsed.data,{pipelineStage:st,formHook:h}=schema,org=session.organizationId;
  if(entryStage && !(await getDb().select({id:st.id}).from(st).where(scoped(st.organizationId,org,eq(st.id,entryStage),eq(st.kind,"open")))).length)
    return apiError(422,"stage","Selecione uma etapa aberta da empresa.");
  const rows=await getDb().update(h).set({ entryStage, mapping }).where(scoped(h.organizationId,org,eq(h.id,id),isNull(h.draft))).returning({id:h.id});
  return rows.length?Response.json({ok:true}):apiError(404,"missing","Webhook não encontrado.");
});

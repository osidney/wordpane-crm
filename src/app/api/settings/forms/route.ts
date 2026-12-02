import { randomBytes, createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const field=z.string().trim().max(150);
const input=z.object({name:z.string().trim().min(1).max(100),owner:z.string().min(1),minutes:z.number().int().min(1).max(10080),
  mapping:z.object({name:field,email:field,phone:field,service:field,page:field,message:field,submission:field}).partial().default({})});
const denied=()=>apiError(403,"forbidden","Apenas administradores podem configurar webhooks.");
export const POST=withAuth(async(session,req:Request)=>{
  if(!canConfigure(session.role)) return denied();
  const p=await parseBody(req,input);
  if(!p.ok) return p.response;
  const {member,formHook}=schema;
  const [owner]=await getDb().select({id:member.id}).from(member).where(scoped(member.organizationId,session.organizationId,eq(member.id,p.data.owner)));
  if(!owner) return apiError(422,"owner","Selecione um responsável da empresa.");
  const token=randomBytes(32).toString("hex");
  await getDb().insert(formHook).values({id:crypto.randomUUID(),organizationId:session.organizationId,
    tokenHash:createHash("sha256").update(token).digest("hex"),name:p.data.name,ownerId:owner.id,minutes:p.data.minutes,mapping:p.data.mapping});
  return Response.json({path:"/api/webhooks/forms/"+token},{status:201,headers:{"Cache-Control":"no-store"}});
});
export const DELETE=withAuth(async(session,req:Request)=>{
  if(!canConfigure(session.role)) return denied();
  const p=await parseBody(req,z.object({id:z.uuid()}));if(!p.ok)return p.response;
  const h=schema.formHook;
  await getDb().delete(h).where(scoped(h.organizationId,session.organizationId,eq(h.id,p.data.id)));
  return new Response(null,{status:204});
});

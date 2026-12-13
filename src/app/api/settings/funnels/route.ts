import { z } from "zod";
import { createPrivateKey,randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { setDefaultFunnel } from "@/server/funnels/settings";
import { mismoOrigen } from "@/server/oauth/puerta";
import { canConfigure } from "@/lib/auth/roles";
import { apiError,parseBody,withAuth } from "@/lib/api";
const denied=()=>apiError(403,"forbidden","Apenas administradores podem configurar os funis.");
export const POST=withAuth(async(s,req:Request)=>{
  if(!canConfigure(s.role))return denied();
  const p=await parseBody(req,z.object({name:z.string().trim().min(1).max(60)}));if(!p.ok)return p.response;
  const id=randomUUID();
  return getSql().begin(async sql=>{
    const rows=await sql`INSERT INTO sales_funnel(organization_id,id,name) VALUES(${s.organizationId},${id},${p.data.name}) ON CONFLICT DO NOTHING RETURNING id`;
    if(!rows.length)return apiError(409,"duplicate","Já existe um funil com esse nome.");
    for(const [position,[name,kind]] of [["Entrada","open"],["Qualificado","open"],["Ganho","won"],["Perdido","lost"]].entries()){
      await sql`INSERT INTO pipeline_stage(id,organization_id,funnel_id,name,kind,position) VALUES(${randomUUID()},${s.organizationId},${id},${name!},${kind!},${position})`;
    }
    return Response.json({id},{status:201});
  });
});
const optionalId=z.string().regex(/^\d{1,30}$|^$/);
const settings=z.object({id:z.string(),qualified:z.string(),trigger:z.enum(["paid","won"]),google:z.boolean(),meta:z.boolean(),
  customer:optionalId,qualification:optionalId,purchase:optionalId,dataset:optionalId,waba:optionalId,
  googleKey:z.string().max(10000),metaToken:z.string().max(4096)});
export const PUT=withAuth(async(s,req:Request)=>{
  if(!canConfigure(s.role))return denied();
  const p=await parseBody(req,settings);if(!p.ok)return p.response;
  const d=p.data,sql=getSql(),org=s.organizationId;
  const [f]=await sql`SELECT google_secret IS NOT NULL AS g, meta_secret IS NOT NULL AS m FROM sales_funnel WHERE organization_id=${org} AND id=${d.id}`;
  if(!f)return apiError(404,"missing","Funil não encontrado.");
  if(d.qualified && !(await sql`SELECT id FROM pipeline_stage WHERE organization_id=${org} AND funnel_id=${d.id} AND id=${d.qualified} AND kind='open'`).length)
    return apiError(422,"stage","Escolha uma etapa aberta deste funil.");
  if(d.google && (!d.customer || !d.purchase || (d.qualified && !d.qualification) || !(d.googleKey||f.g)))
    return apiError(422,"google","Informe conta, ações de conversão e chave de conta de serviço do Google.");
  if(d.meta && (!d.dataset || !(d.metaToken||f.m)))return apiError(422,"meta","Informe conjunto de dados e token da Meta.");
  let googleKey:string|null=null;
  if(d.googleKey){
    try {
      const k=JSON.parse(d.googleKey);
      if(k.type!=="service_account" || !z.email().safeParse(k.client_email).success || createPrivateKey(k.private_key).asymmetricKeyType!=="rsa")throw new Error();
      googleKey=JSON.stringify(encryptSecret(JSON.stringify({client_email:k.client_email,private_key:k.private_key})));
    }catch{return apiError(422,"key","Chave JSON de conta de serviço inválida.");}
  }
  await sql`UPDATE sales_funnel SET qualified_stage=${d.qualified||null},purchase_trigger=${d.trigger},
    google_enabled=${d.google},meta_enabled=${d.meta},customer_id=${d.customer},qualification_action=${d.qualification},purchase_action=${d.purchase},
    dataset_id=${d.dataset},waba_id=${d.waba},google_secret=coalesce(${googleKey}::text::jsonb,google_secret),
    meta_secret=coalesce(${d.metaToken?JSON.stringify(encryptSecret(d.metaToken)):null}::text::jsonb,meta_secret)
    WHERE organization_id=${org} AND id=${d.id}`;
  return Response.json({ok:true});
});

export const PATCH = withAuth(async (session, request: Request) => {
  if (!canConfigure(session.role)) return denied();
  if (!mismoOrigen(request)) return apiError(403,"origin","Origem não autorizada.");
  const form = await parseBody(request,z.strictObject({id:z.string().min(1).max(100),name:z.string().trim().min(1).max(60).optional()}));
  if (!form.ok) return form.response;
  if (form.data.name !== undefined) {
    const { id, name } = form.data;
    try {
      const [updated] = await getSql()`UPDATE sales_funnel SET name=${name}
        WHERE organization_id=${session.organizationId} AND id=${id} RETURNING name`;
      if (!updated) return apiError(404, "missing", "Funil não encontrado.");
      return Response.json({ ok: true, name: updated.name });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "23505")
        return apiError(409, "duplicate", "Já existe um funil com esse nome.");
      throw error;
    }
  }
  const selected = await setDefaultFunnel(session.organizationId,form.data.id);
  if (!selected) return apiError(422,"default_funnel","Escolha um funil com uma etapa aberta.");
  return Response.json({ok:true});
});

import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { decryptSecret,encryptSecret,type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { audit,caseRow,downloadLegal,LegalError } from "./service";

const DATAJUD = "https://api-publica.datajud.cnj.jus.br";
const AUTENTIQUE = "https://api.autentique.com.br/v2/graphql";
type Attachment = {name:string;data:Buffer};
type Integration = {datajud:string|null;signature:string|null;sandbox:boolean};

async function integration(org:string) {
  const [row]=await getSql()<Integration[]>`select datajud_key::text as datajud,signature_token::text as signature,signature_sandbox as sandbox
    from legal_integration where organization_id=${org}`;
  return row ?? {datajud:null,signature:null,sandbox:true};
}
export async function integrationStatus(org:string) {
  const row=await integration(org);
  return {datajud:Boolean(row.datajud),signature:Boolean(row.signature),sandbox:row.sandbox};
}

function encrypted(value:string) {return value?JSON.stringify(encryptSecret(value)):null;}
function secret(value:string) {return decryptSecret(JSON.parse(value) as EncryptedValue);}

export async function saveLegalIntegration(actor:SessionContext,values:{datajud:string;signature:string;sandbox:boolean;clearDatajud:boolean;clearSignature:boolean}) {
  if(!canConfigure(actor.role)||!canUseModule(actor,"settings",true)) throw new LegalError("Sem acesso à configuração das integrações.");
  if(!values.sandbox && values.clearSignature) throw new LegalError("Ative o modo de teste antes de remover a chave de assinatura.");
  await getSql()`insert into legal_integration(organization_id,datajud_key,signature_token,signature_sandbox)
    values(${actor.organizationId},${encrypted(values.datajud)}::text::jsonb,${encrypted(values.signature)}::text::jsonb,${values.sandbox})
    on conflict(organization_id) do update set
      datajud_key=case when ${values.clearDatajud} then null else coalesce(excluded.datajud_key,legal_integration.datajud_key) end,
      signature_token=case when ${values.clearSignature} then null else coalesce(excluded.signature_token,legal_integration.signature_token) end,
      signature_sandbox=excluded.signature_sandbox`;
}

const courts = new Set([
  "stj","tst","tse","stm","tjac","tjal","tjam","tjap","tjba","tjce","tjdft","tjes","tjgo","tjma","tjmg","tjms",
  "tjmt","tjpa","tjpb","tjpe","tjpi","tjpr","tjrj","tjrn","tjro","tjrr","tjrs","tjsc","tjse","tjsp","tjto",
  ...Array.from({length:6},(_,i)=>"trf"+(i+1)),
  ...Array.from({length:24},(_,i)=>"trt"+(i+1)),
]);
export function datajudCourt(value:string) {
  const alias=value.toLowerCase().trim().replace(/[\s-]/g,"");
  return courts.has(alias)?alias:null;
}
const datajudSchema=z.object({hits:z.object({hits:z.array(z.object({_source:z.object({
  numeroProcesso:z.string(), nivelSigilo:z.number().optional(),
  movimentos:z.array(z.object({nome:z.string().min(1).max(300),dataHora:z.iso.datetime({offset:true}),codigo:z.number().int().optional()})).optional(),
})})).max(5)})});
export async function queryDatajud(actor:SessionContext,id:string,processId:string, transport:typeof fetch=fetch) {
  const pg=getSql(),org=actor.organizationId;
  if (!await caseRow(pg,actor,id)) throw new LegalError("Caso indisponível.");
  const [process]=await pg<{number:string;court:string}[]>`select number,court from legal_process where organization_id=${org} and case_id=${id}
    and id=${processId} and kind='judicial'`;
  const alias=process&&datajudCourt(process.court);
  if(!process||!alias||!/^\d{20}$/.test(process.number)) throw new LegalError("Vincule um processo judicial com número CNJ e sigla de tribunal, como TJRS ou TRF4.");
  const connection=await integration(org);
  if(!connection.datajud) throw new LegalError("Configure a chave pública do DataJud nas integrações de Advocacia.");
  const response=await transport(DATAJUD+"/api_publica_"+alias+"/_search",{method:"POST",redirect:"error",cache:"no-store",
    signal:AbortSignal.timeout(12000),headers:{Authorization:"APIKey "+secret(connection.datajud),"Content-Type":"application/json"},
    body:JSON.stringify({size:5,_source:["numeroProcesso","nivelSigilo","movimentos.nome","movimentos.dataHora","movimentos.codigo"],
      query:{match:{numeroProcesso:process.number}}})});
  if(!response.ok) throw new LegalError("A consulta ao DataJud falhou. Confira a chave e o tribunal.");
  const result=datajudSchema.safeParse(await response.json());
  if(!result.success) throw new LegalError("O DataJud retornou dados em um formato inesperado.");
  const movements=result.data.hits.hits.flatMap(({_source:hit})=>
    hit.numeroProcesso===process.number&&(hit.nivelSigilo??0)===0?hit.movimentos??[]:[]);
  const unique=new Map(movements.slice(0,300).map(item=>[createHash("sha256").update(
    JSON.stringify([item.codigo,item.nome,item.dataHora])).digest("hex"),item]));
  await pg.begin(async tx=>{
    if(!await caseRow(tx,actor,id,true)) throw new LegalError("Caso indisponível.");
    if(unique.size) {
      const rows=[...unique].map(([key,item])=>[org,id,processId,key,item.nome,item.dataHora]);
      await tx`insert into legal_process_movement(organization_id,case_id,process_id,source_key,title,occurred_at)
        values ${tx(rows)} on conflict do nothing`;
    }
    await audit(tx,org,id,actor.userId,"datajud",processId);
  });
  return unique.size;
}

export async function legalMovements(actor:SessionContext,id:string) {
  const pg=getSql();
  if(!await caseRow(pg,actor,id)) return [];
  return pg<{id:string;process:string;title:string;at:Date;source:"DJEN"|"DataJud";url:string|null}[]>`select m.process_id::text||m.source_key as id,p.label as process,m.title,m.occurred_at as at,
    case when m.source_key like 'djen:%' then 'DJEN' else 'DataJud' end as source,m.source_url as url
    from legal_process_movement m join legal_process p on p.organization_id=m.organization_id and p.case_id=m.case_id and p.id=m.process_id
    where m.organization_id=${actor.organizationId} and m.case_id=${id} order by m.occurred_at desc limit 100`;
}

const docResult=z.object({id:z.string().min(1).max(180)});
const DOC_FIELDS="id signatures { public_id action { name } signed { created_at } rejected { created_at } }";
const signatureResult=docResult.extend({signatures:z.array(z.object({
  public_id:z.string(),
  action:z.object({name:z.string()}).nullish(),
  signed:z.object({created_at:z.string()}).nullish(),
  rejected:z.object({created_at:z.string()}).nullish(),
})).max(20)});
async function providerApi(token:string,body:FormData|string,transport:typeof fetch=fetch) {
  const response=await transport(AUTENTIQUE,{method:"POST",body,redirect:"error",signal:AbortSignal.timeout(20000),cache:"no-store",
    headers:{Authorization:"Bearer "+token,...(typeof body==="string"?{"Content-Type":"application/json"}:{})}});
  if(!response.ok) throw new LegalError("A Autentique não confirmou a operação. Confira a conta antes de repetir.");
  const result=z.object({data:z.record(z.string(),z.unknown())}).safeParse(await response.json());
  if(!result.success) throw new LegalError("A Autentique não confirmou a operação. Confira a conta antes de repetir.");
  return result.data.data;
}

export async function requestLegalSignature(actor:SessionContext,id:string,documentId:string,emails:string[],transport:typeof fetch=fetch) {
  const pg=getSql(),org=actor.organizationId;
  if(!await caseRow(pg,actor,id)) throw new LegalError("Caso indisponível.");
  const integrationRow=await integration(org);
  if(!integrationRow.signature) throw new LegalError("Configure a Autentique nas integrações de Advocacia.");
  const rawToken=secret(integrationRow.signature);
  const [selected]=await pg`select id from legal_document where organization_id=${org} and case_id=${id} and id=${documentId}`;
  const file=selected&&await downloadLegal({staff:actor},documentId);
  if(!file||file.data.subarray(0,5).toString()!=="%PDF-") throw new LegalError("Selecione um PDF do próprio caso.");
  const [job]=await pg`insert into legal_signature(organization_id,case_id,document_id,state,sandbox)
    values(${org},${id},${documentId},'sending',${integrationRow.sandbox}) on conflict(organization_id,document_id) do nothing returning id`;
  if(!job) throw new LegalError("Este PDF já tem um envio registrado. Consulte a situação na ficha do caso.");
  try {
    const body=new FormData();
    body.set("operations",JSON.stringify({query:`mutation Create($document:DocumentInput!,$signers:[SignerInput!]!,$file:Upload!,$sandbox:Boolean) {
      createDocument(document:$document,signers:$signers,file:$file,sandbox:$sandbox) { id }
    }`,variables:{document:{name:file.name},signers:emails.map(email=>({email,action:"SIGN"})),file:null,sandbox:integrationRow.sandbox}}));
    body.set("map",JSON.stringify({"0":["variables.file"]}));
    body.set("0",new Blob([new Uint8Array(file.data)],{type:"application/pdf"}),file.name);
    const result=docResult.safeParse((await providerApi(rawToken,body,transport)).createDocument);
    if(!result.success) throw new LegalError("A Autentique não retornou o documento.");
    await pg.begin(async tx=>{
      await tx`update legal_signature set provider_id=${result.data.id},state='pending',updated_at=now() where id=${job.id} and organization_id=${org}`;
      await audit(tx,org,id,actor.userId,"signatureRequested",String(job.id));
    });
  } catch(error) {
    await pg`update legal_signature set state='uncertain',updated_at=now() where id=${job.id} and organization_id=${org} and state='sending'`;
    throw error;
  }
}

export async function refreshLegalSignature(actor:SessionContext,id:string,signatureId:string,transport:typeof fetch=fetch) {
  const pg=getSql(),org=actor.organizationId;
  if(!await caseRow(pg,actor,id)) throw new LegalError("Caso indisponível.");
  const [job]=await pg`select provider_id,state from legal_signature where organization_id=${org} and case_id=${id} and id=${signatureId}`;
  const token=(await integration(org)).signature;
  if(!token||!job?.provider_id||job.state==="archived") throw new LegalError("Assinatura indisponível para consulta.");
  const result=signatureResult.safeParse((await providerApi(secret(token),JSON.stringify({query:`query Status($id: UUID!) {
    document(id:$id) { ${DOC_FIELDS} }
  }`,variables:{id:job.provider_id}}),transport)).document);
  if(!result.success||result.data.id!==job.provider_id) throw new LegalError("Não foi possível ler a situação da assinatura.");
  const signers=result.data.signatures.filter(row=>row.action?.name==="SIGN");
  const state=signers.some(row=>row.rejected)?"rejected":signers.length&&signers.every(row=>row.signed)?"signed":"pending";
  await pg.begin(async tx=>{
    if(!await caseRow(tx,actor,id,true)) throw new LegalError("Caso indisponível.");
    await tx`update legal_signature set state=${state},evidence=${JSON.stringify({checkedAt:new Date().toISOString(),signers})}::text::jsonb,updated_at=now()
      where organization_id=${org} and case_id=${id} and id=${signatureId} and state<>'archived'`;
    await audit(tx,org,id,actor.userId,"signatureChecked",signatureId);
  });
}

export async function legalSignatures(actor:SessionContext,id:string) {
  const pg=getSql();
  if(!await caseRow(pg,actor,id)) return [];
  return pg<{id:string;name:string;state:string;sandbox:boolean;documentId:string;signedId:string|null;providerId:string|null}[]>`
    select s.id,s.document_id as "documentId",d.filename as name,s.state,s.sandbox,s.signed_document_id as "signedId",s.provider_id as "providerId"
    from legal_signature s join legal_document d on d.organization_id=s.organization_id and d.case_id=s.case_id and d.id=s.document_id
    where s.organization_id=${actor.organizationId} and s.case_id=${id} order by s.created_at desc`;
}

export async function archiveLegalSignature(actor:SessionContext,id:string,signatureId:string,file:Attachment) {
  const org=actor.organizationId;
  await getSql().begin(async tx=>{
    if(!await caseRow(tx,actor,id,true)) throw new LegalError("Caso indisponível.");
    if(!file.name.toLowerCase().endsWith(".pdf")||file.data.subarray(0,5).toString()!=="%PDF-") throw new LegalError("Selecione o PDF assinado.");
    const [signature]=await tx`select id from legal_signature where organization_id=${org} and case_id=${id}
      and id=${signatureId} and state='signed' and not sandbox for update`;
    if(!signature) throw new LegalError("A assinatura de produção precisa estar confirmada.");
    const [document]=await tx`insert into legal_document(organization_id,case_id,filename,content,uploaded_by)
      values(${org},${id},${file.name},${encrypted(file.data.toString("base64"))}::text::jsonb,'staff') returning id`;
    await tx`update legal_signature set state='archived',signed_document_id=${document!.id},updated_at=now() where id=${signatureId}`;
    await audit(tx,org,id,actor.userId,"signatureArchived",signatureId);
  });
}

export async function saveLegalDraft(actor:SessionContext,id:string,kind:"contrato"|"procuracao",body:string) {
  const title=kind==="contrato"?"Contrato de honorários":"Procuração";
  const doc=await PDFDocument.create();
  const regular=await doc.embedFont(StandardFonts.Helvetica);
  const heading=await doc.embedFont(StandardFonts.HelveticaBold);
  const clean=(value:string)=>value.normalize("NFC").replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g,"?");
  let page=doc.addPage([595,842]);
  page.drawText(title,{x:48,y:785,font:heading,size:20});
  let y=750;
  for(const paragraph of clean(body).split("\n")) {
    const lines=paragraph.match(/.{1,76}(?:\s|$)|.{1,76}/g)??[""];
    for(const line of lines) {
      if(y<50) {page=doc.addPage([595,842]);y=785;}
      page.drawText(line.trim(),{x:48,y,font:regular,size:10});
      y-=16;
    }
  }
  const file=Buffer.from(await doc.save());
  await getSql().begin(async tx=>{
    if(!await caseRow(tx,actor,id,true)) throw new LegalError("Caso indisponível.");
    const [saved]=await tx`insert into legal_document(organization_id,case_id,filename,content,uploaded_by)
      values(${actor.organizationId},${id},${kind+"-minuta.pdf"},${encrypted(file.toString("base64"))}::text::jsonb,'staff') returning id`;
    await audit(tx,actor.organizationId,id,actor.userId,"documentDraft",String(saved!.id));
  });
}

import Link from "next/link";
import { ActionForm } from "@/components/automation/action-form";
import { buttonVariants } from "@/components/ui/button";
import { ScheduleBlock,ScheduleLabel,scheduleInputClass as field } from "@/components/vertical-scheduling/workspace";
import type { integrationStatus, legalMovements, legalSignatures } from "@/server/legal/integrations";
import type { LegalProcess } from "@/server/legal/workspace";
import { operateLegalIntegration,saveLegalIntegrations } from "./actions";

const muted="text-sm text-text-2";
const statuses:Record<string,string>={sending:"Enviando",pending:"Aguardando assinatura",signed:"Assinado no provedor",
  rejected:"Recusado",uncertain:"Envio a confirmar",archived:"PDF assinado arquivado"};

export function LegalIntegrationsForm({status}:{status:Awaited<ReturnType<typeof integrationStatus>>}) {
  return <ScheduleBlock title="Integrações do escritório">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-subtle p-4">
      <div><strong>CNJ · DJEN</strong><p className={muted}>A consulta pública funciona sem chave de API.</p></div>
      <Link href="/advocacia?guia=djen" className={buttonVariants({variant:"outline",size:"sm"})}>Consultar publicações</Link>
    </div>
    <ActionForm action={saveLegalIntegrations} label="Salvar integrações">
      <fieldset className="grid gap-3 rounded-xl border bg-subtle p-4">
        <legend className="px-2 font-semibold">CNJ · DataJud</legend>
        <p className={muted}>Atualize movimentações públicas por número do processo.</p>
        <ScheduleLabel title="Chave pública do DataJud"><input type="password" name="datajud" autoComplete="new-password" maxLength={3000}
          placeholder={status.datajud?"Chave cadastrada":"Cole a chave pública"} className={field}/></ScheduleLabel>
        {status.datajud&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" name="clearDatajud"/>Remover chave cadastrada</label>}
        <Link className="text-sm font-medium text-brand-text" href="https://datajud-wiki.cnj.jus.br/api-publica/acesso/" target="_blank" rel="noreferrer">Consultar a chave no CNJ</Link>
      </fieldset>
      <fieldset className="grid gap-3 rounded-xl border bg-subtle p-4">
        <legend className="px-2 font-semibold">Autentique · Assinaturas</legend>
        <ScheduleLabel title="Token da Autentique"><input type="password" name="signature" autoComplete="new-password" maxLength={3000}
          placeholder={status.signature?"Token cadastrado":"Cole o token da API"} className={field}/></ScheduleLabel>
        {status.signature&&<label className="flex gap-2 text-sm"><input type="checkbox" name="clearSignature"/>Remover token cadastrado</label>}
        <ScheduleLabel title="Ambiente da assinatura"><select name="mode" defaultValue={status.sandbox?"test":"live"} className={field}>
          <option value="test">Teste</option><option value="live">Produção</option>
        </select></ScheduleLabel>
      </fieldset>
    </ActionForm>
  </ScheduleBlock>;
}

export function JudicialMovements({id,processes,movements,date,write,configured}:{
  id:string;processes:LegalProcess[];movements:Awaited<ReturnType<typeof legalMovements>>;
  date:Intl.DateTimeFormat;write:boolean;configured:boolean;
}) {
  const judicial=processes.filter(process=>process.kind==="judicial"&&process.court);
  return <ScheduleBlock title="Movimentações públicas · DataJud">
    <p className={muted}>A consulta usa a sigla do tribunal e o número CNJ. A conferência de publicações e prazos é feita na Central de prazos.</p>
    {write&&configured&&judicial.length>0&&<ActionForm action={operateLegalIntegration.bind(null,id,"datajud")} label="Consultar movimentações" secondary>
      <ScheduleLabel title="Processo para consulta"><select name="process" className={field} required>
        {judicial.map(process=><option key={process.id} value={process.id}>{process.label} · {process.court}</option>)}
      </select></ScheduleLabel>
    </ActionForm>}
    {!configured&&<p className={muted}>DataJud aguarda a configuração da chave pública em Integrações.</p>}
    {configured&&!judicial.length&&<p className={muted}>Vincule um processo judicial com a sigla do tribunal.</p>}
    {movements.some(item=>item.source==="DataJud")&&<ul className="divide-y">{movements.filter(item=>item.source==="DataJud").map(item=><li key={item.id} className="py-2 text-sm">
      <strong className="break-words">{item.title}</strong><p className={muted}>{item.process} · {date.format(new Date(item.at))}</p>
    </li>)}</ul>}
  </ScheduleBlock>;
}

export function SignaturePanel({id,documents,signatures,write,config}:{
  id:string;documents:{id:string;filename:string}[];signatures:Awaited<ReturnType<typeof legalSignatures>>;
  write:boolean;config:Awaited<ReturnType<typeof integrationStatus>>;
}) {
  const action=(op:string)=>operateLegalIntegration.bind(null,id,op);
  const pdfs=documents.filter(document=>document.filename.toLowerCase().endsWith(".pdf")&&!signatures.some(signature=>signature.documentId===document.id));
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <ScheduleBlock title="Minutas e documentos">
      {write&&<ActionForm action={action("draft")} label="Gerar PDF da minuta">
        <ScheduleLabel title="Tipo de minuta"><select className={field} name="kind"><option value="contrato">Contrato de honorários</option><option value="procuracao">Procuração</option></select></ScheduleLabel>
        <ScheduleLabel title="Texto revisado pelo escritório"><textarea name="body" minLength={1} maxLength={12000} rows={7} required className={field}
          placeholder="Preencha o texto com a identificação das partes, o objeto e as condições do documento."/></ScheduleLabel>
      </ActionForm>}
      {documents.length>0&&<ul className="divide-y">{documents.map(document=><li key={document.id} className="py-2 text-sm">
        <a className="break-all text-brand-text underline" href={"/api/advocacia/documentos/"+document.id}>{document.filename}</a>
      </li>)}</ul>}
    </ScheduleBlock>
    <ScheduleBlock title="Assinaturas · Autentique">
      {config.signature?<p className={muted}>Ambiente de {config.sandbox?"teste":"produção"}. O provedor envia a solicitação por e-mail aos signatários indicados.</p>:
        <p className={muted}>Cadastre o token do escritório em Integrações para enviar documentos.</p>}
      {write&&config.signature&&pdfs.length>0&&<ActionForm action={action("signature")} label="Enviar para assinatura">
        <ScheduleLabel title="Documento em PDF"><select name="document" className={field} required>{pdfs.map(pdf=><option key={pdf.id} value={pdf.id}>{pdf.filename}</option>)}</select></ScheduleLabel>
        <ScheduleLabel title="E-mails dos signatários"><input name="recipients" className={field} placeholder="Separe os e-mails por vírgulas" maxLength={1000} required/></ScheduleLabel>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reviewed" required/>Revisei o PDF e autorizo o envio aos signatários.</label>
      </ActionForm>}
      <ul className="grid gap-2">{signatures.map(item=><li key={item.id} className="space-y-2 rounded-xl border bg-subtle p-3 text-sm">
        <strong className="break-words">{item.name}</strong><p className={muted}>{item.sandbox?"Teste · ":""}{statuses[item.state]}</p>
        {write&&config.signature&&item.providerId&&item.state!=="archived"&&<ActionForm action={action("signatureCheck")} secondary label="Verificar situação">
          <input type="hidden" name="signature" value={item.id}/>
        </ActionForm>}
        {write&&!item.sandbox&&item.state==="signed"&&<ActionForm action={action("signatureArchive")} label="Arquivar PDF assinado" secondary>
          <input type="hidden" name="signature" value={item.id}/>
          <ScheduleLabel title="PDF assinado baixado da Autentique"><input type="file" accept=".pdf" name="attachment" className={field} required/></ScheduleLabel>
        </ActionForm>}
        {item.signedId&&<a href={"/api/advocacia/documentos/"+item.signedId} className={buttonVariants({variant:"outline",size:"sm"})}>Baixar PDF assinado</a>}
      </li>)}</ul>
    </ScheduleBlock>
  </div>;
}

import { z } from "zod";
import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { sources } from "@/lib/prospect-source-options";
import { checkRateLimit } from "@/lib/rate-limit";
import { CompanyError } from "./company-model";
import { csvTable, xlsxTable } from "./export-table";

const limit = 5000;
const format = z.enum(["csv","xlsx"]);
export const exportInput = z.union([
  z.object({ids:z.array(z.uuid()).min(1).max(100),format}).strict(),
  z.object({listId:z.uuid(),format}).strict(),
]);
type Input = z.infer<typeof exportInput>;
const status = {new:"Nova",qualified:"Qualificada",discarded:"Descartada"};
const fields = ["name","unit","cnpj","category","size","city","state","address","phone","whatsapp","email","website","profile"] as const;
type Row = Record<typeof fields[number],string|null> & {
  status:keyof typeof status;
  services:string;
  labels:string;
  origins:Array<keyof typeof sources>;
};
const header = ["Nome","Unidade","CNPJ","Categoria","Porte","Cidade","UF","Endereço","Telefone","WhatsApp","E-mail","Site",
  "Perfil principal","Situação","Serviços","Etiquetas","Fontes"];

export async function exportProspects(session:SessionContext, input:Input):Promise<Response> {
  if (!canUseModule(session,"prospecting") || !canUseModule(session,"contacts") || !hasPermission(session,"exportContacts"))
    throw new CompanyError(403,"Seu perfil não permite exportar empresas.");
  const org=session.organizationId;
  if (!checkRateLimit("prospect-export:"+org+":"+session.userId,{windowMs:60000,max:10}).allowed)
    throw new CompanyError(429,"Aguarde um minuto para exportar novamente.");
  const sql = getSql();
  const ids = "ids" in input ? [...new Set(input.ids.map(id=>id.toLowerCase()))] : [];
  // Apenas dados empresariais. A exportação não inclui permissões, notas, pessoas nem histórico de contato.
  const rows = await sql<Row[]>`
    with selected as (
      select c.id,c.organization_id,c.name,c.unit,c.cnpj,c.category,c.size,c.city,c.state,c.address,c.phone,
        c.whatsapp,c.email,c.website,c.profiles->0->>'url' as profile,c.status
      from prospect_company c
      where c.organization_id=${org}
        ${"listId" in input ? sql`and exists (
          select 1 from prospect_list_item i join prospect_list l on l.organization_id=i.organization_id and l.id=i.list_id
          where i.organization_id=c.organization_id and i.company_id=c.id and i.list_id=${input.listId} and not l.archived
        )` : sql`and c.id in ${sql(ids)}`}
      order by c.name,c.id limit ${limit+1}
    )
    select c.*,
      (select string_agg(distinct d.service,', ' order by d.service) from prospect_discovery d
        where d.organization_id=c.organization_id and d.company_id=c.id and d.removed_at is null) as services,
      (select string_agg(distinct l.name,', ' order by l.name) from crm_record_label r
        join crm_label l on l.organization_id=r.organization_id and l.id=r.label_id
        where r.organization_id=c.organization_id and r.record_kind='prospect' and r.record_id=c.id::text and not l.archived) as labels,
      array(select distinct source from prospect_discovery d cross join lateral unnest(d.sources) as source
        where d.organization_id=c.organization_id and d.company_id=c.id and d.removed_at is null order by source) as origins
    from selected c order by c.name,c.id`;
  if (rows.length>limit)
    throw new CompanyError(422,"Exporte até 5.000 empresas por vez. Divida a lista em listas menores.");
  if (!rows.length || (ids.length && rows.length!==ids.length))
    throw new CompanyError(404,"A lista está vazia ou alguma empresa não está disponível. Atualize a seleção.");
  const table = [header,...rows.map(row=>[
    ...fields.map(key=>row[key]??""),status[row.status],row.services??"",row.labels??"",
    row.origins.map(key=>Object.hasOwn(sources,key) ? sources[key] : key).join(", "),
  ])];
  if (table.some(row=>row.some(value=>value.length>32767)))
    throw new CompanyError(422,"Uma coluna excede o limite da planilha. Revise os dados das empresas selecionadas.");
  const excel = input.format==="xlsx";
  return new Response(excel ? new Uint8Array(xlsxTable(table)) : csvTable(table),{
    headers:{
      "Content-Type":excel ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8",
      "Content-Disposition":'attachment; filename="prospeccao.'+input.format+'"',
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff",
    },
  });
}

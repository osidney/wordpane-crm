import { getSql } from "@/lib/db";
import { z } from "zod";
import { portalPermissions, type PortalMember } from "./access";
import { publicServiceScope, requestServiceName } from "./service-scope";

export const requestStates = z.enum(["open", "progress", "waiting", "resolved"]);
export type RequestState = z.infer<typeof requestStates>;
type RequestRow = { id: string; serviceId?: string | null; serviceName: string | null; title: string; status: RequestState; updatedAt: Date; contactId: string; name: string; taskId: string | null };
type MessageRow = { id: string; author: "customer" | "team"; body: string; attachmentName: string | null; date: Date };

export async function portalRequests(org: string, contactId?: string, budgetsOnly=false, serviceId?: string) {
  const sql = getSql();
  return sql<RequestRow[]>`
    select r.id,r.title,r.status,${requestServiceName(sql)},r.contact_id as "contactId",r.updated_at as "updatedAt",c.name,r.task_id as "taskId"
    from customer_portal_request r join contact c on c.organization_id=r.organization_id and c.id=r.contact_id
    where r.organization_id=${org} ${contactId ? sql`and r.contact_id=${contactId}` : sql``}
    ${serviceId && contactId ? sql`and r.lead_id=${serviceId}` : sql``}
    ${budgetsOnly ? sql`and r.title like 'Orçamento · %'` : sql``}
    order by r.updated_at desc,r.id limit 100`;
}

export async function portalThread(org: string, id: string, contactId?: string, includeServiceId = false) {
  const sql = getSql();
  const [request] = await sql<RequestRow[]>`
    select ${includeServiceId && !contactId ? sql`r.lead_id as "serviceId",` : sql``} r.id,r.title,r.status,${requestServiceName(sql)},r.contact_id as "contactId",r.updated_at as "updatedAt",c.name,r.task_id as "taskId"
    from customer_portal_request r join contact c on c.organization_id=r.organization_id and c.id=r.contact_id
    where r.organization_id=${org} and r.id=${id} ${contactId ? sql`and r.contact_id=${contactId}` : sql``}`;
  if (!request) return null;
  const messages = await sql<MessageRow[]>`
    select id,author,body,attachment_name as "attachmentName",created_at as date
    from customer_portal_message where organization_id=${org} and request_id=${id} order by created_at,id`;
  return { request, messages };
}

export async function portalAttachment(org: string, requestId: string, id: string, contactId?: string) {
  const sql = getSql();
  const [file] = await sql<{ name: string; data: Buffer }[]>`
    select m.attachment_name as name,m.attachment as data
    from customer_portal_message m
    join customer_portal_request r on r.organization_id=m.organization_id and r.id=m.request_id
    where m.organization_id=${org} and m.request_id=${requestId} and m.id=${id}
      and m.attachment is not null ${contactId ? sql`and r.contact_id=${contactId}` : sql``}`;
  return file;
}

export const messageBody = z.string().trim().min(1, "Escreva uma mensagem.").max(6000);
export async function readAttachment(form: FormData) {
  const file = form.get("attachment");
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > 750 * 1024 || !/\.(pdf|png|jpe?g|webp|txt)$/i.test(file.name)) {
    throw new Error("Use PDF, PNG, JPG, WebP ou TXT de até 750 KB.");
  }
  const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_");
  if (name.length > 180) throw new Error("O nome do arquivo é muito longo.");
  return { name, data: Buffer.from(await file.arrayBuffer()) };
}
type Attachment = Awaited<ReturnType<typeof readAttachment>>;

export class UnavailablePortalService extends Error {
  constructor() {
    super("O serviço não está disponível. Atualize a página e selecione outra opção.");
  }
}

export async function createRequest(member: PortalMember, title: string, body: string, file: Attachment, leadId?: string) {
  return getSql().begin(async tx => {
    if (leadId) {
      if (!portalPermissions(member.role).support) throw new UnavailablePortalService();
      const [service] = await tx`
        select l.id from lead l
        join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
        join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null
        where l.organization_id=${member.org} and l.contact_id=${member.contactId} and l.id=${leadId}
          and ${publicServiceScope(tx)} and l.service_state in ('active','paused')
        for share of l,s,c`;
      if (!service) throw new UnavailablePortalService();
    }
    const [row] = await tx<{ id: string }[]>`
      insert into customer_portal_request (organization_id,contact_id,title,lead_id)
      values (${member.org},${member.contactId},${title},${leadId || null}) returning id`;
    if (!row) throw new Error("Não foi possível abrir a solicitação.");
    await tx`insert into customer_portal_message (organization_id,request_id,author,body,attachment_name,attachment)
      values (${member.org},${row.id},'customer',${body},${file?.name ?? null},${file?.data ?? null})`;
    return row.id;
  });
}

export async function replyRequest(org: string, id: string, body: string, file: Attachment, actor:
  { contactId: string; kind: "customer" } | { status: RequestState; kind: "team"; expected?:string }) {
  return getSql().begin(async tx => {
    if(actor.kind==="team"&&actor.expected){
      await tx`select id from customer_portal_request where organization_id=${org} and id=${id} for update`;
      const [last]=await tx`select id from customer_portal_message where organization_id=${org} and request_id=${id} order by created_at desc,id desc limit 1`;
      if(last?.id!==actor.expected)return null;
    }
    const scope = actor.kind === "customer" ? tx`and contact_id=${actor.contactId}` : tx``;
    const status = actor.kind === "customer" ? tx`case when status in ('waiting','resolved') then 'open' else status end` : tx`${actor.status}`;
    const [row] = await tx<{ contactId: string }[]>`
      update customer_portal_request set updated_at=now(),status=${status}
      where organization_id=${org} and id=${id} ${scope} returning contact_id as "contactId"`;
    if (!row) return null;
    if (body || file) {
      await tx`insert into customer_portal_message (organization_id,request_id,author,body,attachment_name,attachment)
        values (${org},${id},${actor.kind},${body},${file?.name ?? null},${file?.data ?? null})`;
    }
    return row.contactId;
  });
}

export function attachmentResponse(file: Awaited<ReturnType<typeof portalAttachment>>) {
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.data), { headers: {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16))}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}

import { dealDescription, taskDealNames } from "@/server/tasks/task-deals";
import {unifiedEvents} from "./unified";
import type {Metadata,ExtraKind} from "./unified-types";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, type CrmModule } from "@/lib/auth/crm-access";
import { bookingScope, contactScope, scheduledChatScope, taskVisibility } from "@/server/access/scope";
import { and, eq, gte, isNull, lt, lte, sql } from "drizzle-orm";
import { CHANNEL_LABEL, isChannel } from "@/lib/channels";
import { getDb, getSql, schema } from "@/lib/db";
import { personalListJoin } from "@/server/tasks/lists";
import { scoped } from "@/lib/db/tenant";
import { addDaysISO, dayIsoInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";

import { moduleEntries, type agendaModuleKinds } from "./module-events";

export type AgendaEntry = Metadata & {id:string;kind:ExtraKind|"google"|"meet"|"message"|"charge"|"action"|"task"|"proposal"|"campaign"|"email"|"prospect"|"gym"|"barber"|"clinic"|"petshop"|"legal"|"project";recordHref?:string;recordLabel?:string;listId?:string|null;listName?:string|null;leadId?:string;isTest?:boolean;day:string;time:string;endTime?:string;allDay?:boolean;privateEvent?:boolean;name:string;description:string;status:string;link?:string|null;conversation?:string|null;canCancel?:boolean;readOnly?:boolean;confirmed?:boolean;endsAt?:number};
const sentStatus:Record<string,string>={pending:"Agendada",sending:"Enviando",sent:"Enviada",failed:"Falha no envio",uncertain:"Verificar envio",cancelled:"Cancelada"};
const paidStatus:Record<string,string>={PENDING:"Pendente",RECEIVED:"Recebida",CONFIRMED:"Confirmada",OVERDUE:"Vencida",REFUNDED:"Estornada",RECEIVED_IN_CASH:"Recebida em dinheiro",DELETED:"Excluída"};
const bookingStatus={agendada:"Agendada",realizada:"Realizada",no_show:"Ausência",cancelada:"Cancelada"};
export async function agendaEntries(org:string,from:string,to:string,tz:string,filter:string,userId?:string,viewer?:SessionContext, kinds?: Awaited<ReturnType<typeof agendaModuleKinds>>, meetingCreator?: string):Promise<AgendaEntry[]> {
  const allows = (module: CrmModule) => !viewer || canUseModule(viewer, module);
  const modulesOnly=filter==="business";
  if (modulesOnly && (!viewer || viewer.organizationId!==org || !allows("calendar"))) return [];
  const pg=getSql();
  const db=getDb(), {scheduledChat:j,booking:b,asaasCharge:c,contact,conversation}=schema;
  const start=zonedWallClockToUtc(from,"00:00",tz)!, end=zonedWallClockToUtc(addDaysISO(to,1),"00:00",tz)!;
  const [messages,meetings,charges,actions,tasks,unified,extras]=await Promise.all([
    (filter==="all" || filter==="message") && allows("inbox") ? db.select().from(j).where(scoped(j.organizationId,org,gte(j.due,start),lt(j.due,end),scheduledChatScope(viewer))) : [],
    (filter==="all" || filter==="meet" || (modulesOnly && allows("aesthetics"))) && allows("calendar") ? db.select({booking:b,name:contact.name,
      appointment:viewer && allows("aesthetics") ? sql<string | null>`(select a.id from aesthetics_appointment a
        where a.organization_id=${org} and a.booking_id=${b.id} and not ${b.isTest}
          and exists(select 1 from settings_module sm where sm.organization_id=a.organization_id and sm.module='aesthetics') limit 1)` : sql<null>`null`}).from(b).leftJoin(contact,and(eq(contact.id,b.contactId),eq(contact.organizationId,b.organizationId)))
      .where(scoped(b.organizationId,org,eq(b.kind,"session"),sql`${b.status} <> 'cancelada'`,gte(b.scheduledAt,start),lt(b.scheduledAt,end),meetingCreator === undefined ? undefined :
        sql`(${b.creatorUserId}=${meetingCreator} or exists (
          select 1 from member host where host.organization_id=${b.organizationId} and host.user_id=${meetingCreator}
            and host.id=${b.noticeContext}->'limits'->>'hostMemberId'
        ) or (
          ${allows("inbox")} and ${b.creatorUserId} is null and ${b.source}='ai' and exists (
            select 1 from conversation c join member m on m.id=c.assignee_id and m.organization_id=c.organization_id
            where c.organization_id=${b.organizationId} and c.id=${b.conversationId} and m.user_id=${meetingCreator}
          )
        ))`,bookingScope(viewer))) : [],
    (filter==="all" || filter==="charge") && allows("finance") && process.env.ASAAS==="on" ? db.select({id:c.id,due:c.dueDate,amount:c.amountCents,description:c.description,status:c.paymentStatus,delivery:c.delivery,link:c.invoiceUrl,conversation:c.conversationId,name:contact.name})
      .from(c).leftJoin(conversation,and(eq(conversation.id,c.conversationId),eq(conversation.organizationId,c.organizationId)))
      .leftJoin(contact,and(eq(contact.id,conversation.contactId),eq(contact.organizationId,c.organizationId)))
      .where(scoped(c.organizationId,org,eq(c.createState,"ready"),sql`${c.paymentStatus} is distinct from 'DELETED'`,gte(c.dueDate,from),lte(c.dueDate,to))) : [],
    (filter==="all" || filter==="action") && allows("pipeline") ? db.select({id:schema.leadOpenAction.id,leadId:schema.leadOpenAction.leadId,title:schema.leadOpenAction.nextAction,due:schema.leadOpenAction.nextDue,name:contact.name,owner:schema.user.name,deal:schema.lead.dealTitle,service:schema.lead.serviceName})
      .from(schema.leadOpenAction)
      .innerJoin(schema.lead,and(eq(schema.lead.id,schema.leadOpenAction.leadId),eq(schema.lead.organizationId,schema.leadOpenAction.organizationId)))
      .innerJoin(contact,and(eq(contact.id,schema.leadOpenAction.contactId),eq(contact.organizationId,schema.leadOpenAction.organizationId),isNull(contact.archivedAt)))
      .leftJoin(schema.member,and(eq(schema.member.id,schema.leadOpenAction.nextOwner),eq(schema.member.organizationId,schema.leadOpenAction.organizationId))).leftJoin(schema.user,eq(schema.user.id,schema.member.userId))
      .where(scoped(schema.leadOpenAction.organizationId,org,gte(schema.leadOpenAction.nextDue,start),lt(schema.leadOpenAction.nextDue,end),contactScope(viewer))) : [],
    userId && allows("tasks") && (filter==="all" || filter==="task") ? pg<{
      id:string;title:string;dealNames:string|null;description:string;due:Date|string;status:string;listId:string|null;listName:string|null;owner:string
    }[]>`select t.id,t.title,${taskDealNames(pg,viewer)} as "dealNames",(select u.name from member a join "user" u on u.id=a.user_id where a.id=t.assignee_id and a.organization_id=t.organization_id) as owner,left(t.description,500) description,t.due_at due,t.status,personal_list.id as "listId",personal_list.name as "listName"
      from crm_task t join member m on m.organization_id=t.organization_id
        and (m.id=t.assignee_id or t.coassignee_ids @> array[m.id])
      ${personalListJoin(pg,pg`m.id`)}
      join settings_module s on s.organization_id=t.organization_id and s.module='tasks'
      where t.organization_id=${org} and m.user_id=${userId}
      and t.due_at>=${start.toISOString()} and t.due_at<${end.toISOString()} ${taskVisibility(pg, viewer)}` : [],
    viewer&&viewer.organizationId===org&&(filter==="all"||modulesOnly)?unifiedEvents(viewer,start,end,tz,true,undefined,modulesOnly):[],
    moduleEntries({org,from,to,start,end,timezone:tz,filter,viewer,kinds}),
  ]);
  const when=(d:Date)=>({day:dayIsoInTz(d,tz),time:timeInTz(d.toISOString(),tz)});
  const result:AgendaEntry[]=[
    ...extras,...unified,
    ...tasks.map(t=>{
      const due = new Date(t.due);
      return {id:t.id,kind:"task" as const,...when(due),instant:due.getTime(),owner:t.owner,name:[t.title,t.dealNames].filter(Boolean).join(" · "),description:t.description,listId:t.listId,listName:t.listName,
        status:t.status==="done"?"Concluída":due.getTime()<Date.now()?"Atrasada":"Pendente"};
    }),
    ...actions.map(a=>({id:a.id,leadId:a.leadId,kind:"action" as const,...when(a.due!),owner:a.owner??undefined,customer:a.name,instant:a.due!.getTime(),name:[a.name,dealDescription({title:a.deal,service:a.service})].filter(Boolean).join(" · "),description:a.title+" · "+(a.owner??"Sem responsável"),status:a.due!.getTime()<Date.now()?"Atrasada":"Pendente"})),
    ...messages.map(m=>({id:m.id,kind:"message" as const,...when(m.due),automatic:true,instant:m.due.getTime(),channel:isChannel(m.channel)?CHANNEL_LABEL[m.channel]:m.channel,customer:m.recipient,name:m.recipient,description:[m.channel==="email"?"E-mail":isChannel(m.channel)?CHANNEL_LABEL[m.channel]:m.channel,m.interactive?.type==="buttons"?"Botões":m.interactive?.type==="carousel"?"Carrossel":null,m.body,m.detail].filter(Boolean).join(" · "),status:sentStatus[m.status]??m.status,conversation:m.conversationId,canCancel:m.status==="pending"})),
    ...meetings.filter(m=>!modulesOnly||!!m.appointment).map(({booking:m,name,appointment})=>({id:m.id,
      ...(appointment ? { recordHref:"/esteticas?guia=appointments&atendimento="+appointment,recordLabel:"Abrir atendimento" } : {}),isTest:m.isTest,kind:"meet" as const,canCancel:m.status==="agendada",
      confirmed:m.attendance==="confirmed", readOnly:!!viewer && !canUseModule(viewer,"calendar",true),
      endsAt:m.scheduledAt.getTime()+m.durationMinutes*60_000,...when(m.scheduledAt),instant:m.scheduledAt.getTime(),owner:m.hostName||undefined,customer:name||undefined,channel:m.connector==="google"?"Google Meet":undefined,name:m.title || name || m.notes || "Reunião",description:[m.title && (name || m.notes),m.hostName && `Com: ${m.hostName}`,m.connector==="google"?"Google Meet":"Reunião",m.durationMinutes+" min",m.linkPending?"Link pendente":null,m.isTest?"Teste":null].filter(Boolean).join(" · "),status:m.attendance==="confirmed" && m.status==="agendada"?"Presença confirmada":bookingStatus[m.status],link:m.meetingLink,conversation:allows("inbox") ? m.conversationId : null})),
    ...charges.map(c=>({id:c.id,kind:"charge" as const,day:c.due,customer:c.name??undefined,time:"",name:c.name || "Cobrança",description:[(c.amount/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}),c.description,c.delivery==="sent"?"Link enviado":"Envio pendente"].join(" · "),status:paidStatus[c.status??"PENDING"]??"Consultar cobrança",link:c.link,conversation:c.conversation})),
  ];
  return result.sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||a.name.localeCompare(b.name));
}

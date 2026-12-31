import { properties } from "@/server/agro/service";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { conversationBusinesses, type BusinessConversationGroup, type BusinessConversationRecord, type ConversationBusiness } from "@/lib/business-conversation";
import { getSql } from "@/lib/db";
import type { InterChargeState } from "@/lib/inter";
import { interEnabled, interLocal } from "@/server/inter/flag";
import { legalEvents, legalHref, legalStages, legalStageTones } from "@/lib/legal";
import { foodKinds, foodStates } from "@/lib/food";
import { nativeVisibility } from "@/server/access/scope";
import { agencyProjectStates } from "@/server/agency/service";
import { appointmentStatuses } from "@/server/aesthetics/service";
import { membershipStates } from "@/server/gym/service";
import { staffScope } from "@/server/legal/service";
import { petStatuses } from "@/server/petshop/model";
import { appointmentLabels } from "@/server/vertical-scheduling/service";

type Reader = (actor:SessionContext,contact:string)=>Promise<BusinessConversationRecord[]>;

export async function availableBusinessModules(actor:SessionContext) {
  const rows=await getSql()<{module:ConversationBusiness}[]>`select module from settings_module where organization_id=${actor.organizationId} order by (module='legal') desc,module`;
  return rows.flatMap(({module})=>Object.hasOwn(conversationBusinesses,module) && canUseModule(actor,module) ? [module] : []);
}

export async function conversationBusinessModules(actor:SessionContext) {
  return (await availableBusinessModules(actor)).filter(module=>
    !["agro","barber","clinic","food"].includes(module) || canUseModule(actor,"contacts"));
}

function interAccess(actor: SessionContext) {
  return canUseModule(actor, "inbox") && canUseModule(actor, "contacts") && canUseModule(actor, "finance");
}

export async function hasConversationRecords(actor: SessionContext) {
  if (!canUseModule(actor, "inbox")) return false;
  if ((await conversationBusinessModules(actor)).length) return true;
  return interAccess(actor) && interEnabled(actor.organizationId);
}

const chargeStatuses: Record<InterChargeState, string> = {
  issuing: "Em emissão", open: "Em aberto", paid: "Recebida", expired: "Expirada",
  cancelled: "Cancelada", review: "Em análise", failed: "Falhou",
};

// O endpoint resolve o contato autorizado pela conversa. Repita o vínculo na leitura
// para não retornar uma cobrança se o atendimento mudou de contato durante a consulta.
export async function conversationInterRecords(
  actor: SessionContext, conversation: string, contact: string,
): Promise<BusinessConversationRecord[]> {
  if (!interAccess(actor) || !(await interEnabled(actor.organizationId))) return [];
  const local = interLocal();
  const rows = await getSql()<{id:string;reference:string;state:InterChargeState;due:string}[]>`
    select b.id, b.reference, b.state, b.due_date::text as due
    from inter_charge b
    join conversation c on c.organization_id=b.organization_id and c.contact_id=b.contact_id
    join contact t on t.organization_id=b.organization_id and t.id=b.contact_id
    where b.organization_id=${actor.organizationId} and b.contact_id=${contact}
      and c.id=${conversation} and not c.is_test and t.archived_at is null
      and b.simulated=${local} and b.environment=${local ? "sandbox" : "production"}
    order by b.created_at desc,b.id limit 5`;
  return rows.map(row => ({
    id: row.id,
    title: "Cobrança " + row.reference,
    detail: local ? "Demonstração" : "",
    status: chargeStatuses[row.state],
    tone: row.state === "paid" ? "active" : ["review","failed","expired"].includes(row.state) ? "attention" : "neutral",
    date: { label: "Vencimento", value: row.due, dayOnly: true },
    href: "/banco-inter?cobranca=" + encodeURIComponent(row.id),
  }));
}

function destination(module:ConversationBusiness, query:Record<string,string>) {
  return conversationBusinesses[module].path+"?"+new URLSearchParams(query);
}

const legal:Reader=async(actor,contact)=>{
  const sql=getSql();
  const rows=await sql<{
    id:string;title:string;practice:string;stage:keyof typeof legalStages;
    kind:keyof typeof legalEvents|null;due:string|null;internal:boolean|null;
  }[]>`select c.id,c.title,c.practice,c.stage,e.kind,e.due::text,e.internal
    from legal_case c
    left join lateral (
      select v.kind,coalesce(v.internal_due_at,v.occurs_at) as due,v.internal_due_at is not null as internal
      from legal_event v
      where v.organization_id=c.organization_id and v.case_id=c.id
        and v.state in ('pending','confirmed') and (v.kind='deadline' or v.occurs_at>=now())
      order by coalesce(v.internal_due_at,v.occurs_at),v.id limit 1
    ) e on true
    where c.organization_id=${actor.organizationId} and c.contact_id=${contact} and ${staffScope(sql,actor)}
      and (c.conversation_id is null or exists(select 1 from conversation t
        where t.organization_id=c.organization_id and t.id=c.conversation_id and not t.is_test ${nativeVisibility(sql,actor,"t")}))
    order by (c.stage in ('closed','declined')),c.updated_at desc,c.id limit 5`;
  return rows.map(row=>({
    id:row.id,title:row.title,detail:row.practice,status:legalStages[row.stage],tone:legalStageTones[row.stage],href:legalHref(row.id),
    ...(row.due && row.kind ? {date:{label:row.internal?"Prazo interno":legalEvents[row.kind],value:row.due}} : {}),
  }));
};

const agency:Reader=async(actor,contact)=>{
  const rows=await getSql()<{id:string;account:string;name:string;title:string|null;state:keyof typeof agencyProjectStates|null;due:string|null}[]>`
    select coalesce(p.id,a.id) as id,a.id as account,a.name,p.title,p.state,p.due_date::text as due
    from agency_contact ac join agency_account a on a.organization_id=ac.organization_id and a.id=ac.account_id
    left join agency_project p on p.organization_id=a.organization_id and p.account_id=a.id
    where ac.organization_id=${actor.organizationId} and ac.contact_id=${contact}
    order by (p.state='done') nulls last,p.created_at desc nulls last,a.name limit 5`;
  return rows.map(row=>({
    id:row.id,title:row.title??row.name,detail:row.title?row.name:"Conta da agência",status:row.state?agencyProjectStates[row.state]:undefined,
    tone:row.state==="active"?"active":"neutral",href:destination("agency",{conta:row.account})+(row.title?"#projeto-"+row.id:""),
    ...(row.due?{date:{label:"Entrega prevista",value:row.due,dayOnly:true}}:{}),
  }));
};

const aesthetics:Reader=async(actor,contact)=>{
  const rows=await getSql()<{id:string;name:string;professional:string;starts:string;status:keyof typeof appointmentStatuses}[]>`
    select a.id,a.procedure_name as name,a.professional_name as professional,(b.scheduled_at at time zone 'UTC')::text as starts,b.status
    from aesthetics_appointment a join booking b on b.organization_id=a.organization_id and b.id=a.booking_id and not b.is_test
    where a.organization_id=${actor.organizationId} and a.contact_id=${contact}
    order by (b.status='agendada' and b.scheduled_at>=now() at time zone 'UTC') desc,
      case when b.status='agendada' and b.scheduled_at>=now() at time zone 'UTC' then b.scheduled_at end,
      b.scheduled_at desc,a.id limit 5`;
  if (rows.length) return rows.map(row=>({
    id:row.id,title:row.name,detail:row.professional,status:appointmentStatuses[row.status],tone:row.status==="agendada"?"active":"neutral",
    date:{label:"Atendimento",value:row.starts},href:destination("aesthetics",{guia:"appointments",atendimento:row.id}),
  }));
  const packages=await getSql()<{id:string;name:string;procedure:string;expires:string;cancelled:boolean}[]>`
    select id,name,procedure_name as procedure,expires_on::text as expires,cancelled_at is not null as cancelled
    from aesthetics_package where organization_id=${actor.organizationId} and contact_id=${contact}
    order by expires_on desc,id limit 5`;
  return packages.map(row=>({
    id:row.id,title:row.name,detail:row.procedure,...(row.cancelled?{status:"Cancelado"}:{}),
    href:destination("aesthetics",{guia:"packages",pacote:row.id}),date:{label:"Validade",value:row.expires,dayOnly:true},
  }));
};

function schedule(module:"clinic"|"barber"):Reader {
  return async(actor,contact)=>{
    const rows=await getSql()<{id:string;name:string;professional:string;starts:string;status:keyof typeof appointmentLabels}[]>`
      select a.id,s.name,p.name as professional,a.starts_at::text as starts,a.status
      from vertical_appointment a
      join vertical_service s on s.organization_id=a.organization_id and s.module=a.module and s.id=a.service_id
      join vertical_professional p on p.organization_id=a.organization_id and p.module=a.module and p.id=a.professional_id
      where a.organization_id=${actor.organizationId} and a.module=${module} and a.contact_id=${contact}
      order by (a.status in ('booked','confirmed','arrived') and a.starts_at>=now()) desc,
        case when a.status in ('booked','confirmed','arrived') and a.starts_at>=now() then a.starts_at end,
        a.starts_at desc,a.id limit 5`;
    if (!rows.length) {
      const sql=getSql();
      const [profile]=module==="clinic"
        ? await sql<{detail:string;next:string|null}[]>`select preferred_unit as detail,return_on::text as next
            from clinic_patient where organization_id=${actor.organizationId} and contact_id=${contact}`
        : await sql<{detail:string;next:string|null}[]>`select p.name as detail,null::text as next from barber_customer b
            left join vertical_professional p on p.organization_id=b.organization_id and p.module=b.module and p.id=b.preferred_professional_id
            where b.organization_id=${actor.organizationId} and b.contact_id=${contact}`;
      return profile?[{
        id:contact,title:module==="clinic"?"Ficha do paciente":"Acompanhamento do cliente",detail:profile.detail??"",
        href:destination(module,module==="clinic"?{guia:"recepcao",paciente:contact}:{guia:"acompanhamento",contato:contact}),
        ...(profile.next?{date:{label:"Retorno previsto",value:profile.next,dayOnly:true}}:{}),
      }]:[];
    }
    return rows.map(row=>({
      id:row.id,title:row.name,detail:row.professional,status:appointmentLabels[row.status],
      tone:["booked","confirmed","arrived"].includes(row.status)?"active":"neutral",
      date:{label:"Atendimento",value:row.starts},href:destination(module,{guia:"agenda",contato:contact,atendimento:row.id}),
    }));
  };
}

const petshop:Reader=async(actor,contact)=>{
  const rows=await getSql()<{id:string;pet:string;name:string;service:string|null;status:keyof typeof petStatuses|null;starts:string|null}[]>`
    select coalesce(b.id,p.id) id,p.id as pet,p.name,b.service_name as service,b.status,b.starts_at::text as starts
    from petshop_pet p
    left join petshop_booking b on b.organization_id=p.organization_id and b.pet_id=p.id
    where p.organization_id=${actor.organizationId} and p.contact_id=${contact} and not p.archived
    order by (b.status in ('booked','received','in_progress','ready')) desc nulls last,b.starts_at desc nulls last,p.name limit 5`;
  return rows.map(row=>({
    id:row.id,title:row.service??row.name,detail:row.service?row.name:"Ficha do pet",status:row.status?petStatuses[row.status]:undefined,
    tone:row.status&&["received","in_progress","ready"].includes(row.status)?"active":"neutral",
    ...(row.starts?{date:{label:"Reserva",value:row.starts}}:{}),
    href:destination("petshop",row.service?{guia:"reservas",tutor:contact,reserva:row.id}:{guia:"pets",tutor:contact,pet:row.pet}),
  }));
};

const gym:Reader=async(actor,contact)=>{
  const sql=getSql();
  const [members,reservations]=await Promise.all([
    sql<{id:string;plan:string;unit:string;status:keyof typeof membershipStates;ends:string|null}[]>`
      select m.id,p.name as plan,u.name as unit,m.status,m.end_date::text as ends from gym_membership m
      join gym_plan p on p.organization_id=m.organization_id and p.unit_id=m.unit_id and p.id=m.plan_id
      join gym_unit u on u.organization_id=m.organization_id and u.id=m.unit_id
      where m.organization_id=${actor.organizationId} and m.contact_id=${contact}
      order by (m.status='active') desc,m.created_at desc limit 4`,
    sql<{id:string;title:string;unit:string;starts:string}[]>`
      select c.id,c.title,u.name as unit,c.starts_at::text as starts from gym_reservation r
      join gym_class c on c.organization_id=r.organization_id and c.id=r.class_id
      join gym_unit u on u.organization_id=c.organization_id and u.id=c.unit_id
      where r.organization_id=${actor.organizationId} and r.contact_id=${contact}
        and r.status='booked' and not c.cancelled and c.starts_at>=now() order by c.starts_at limit 1`,
  ]);
  return [
    ...members.map((row):BusinessConversationRecord=>({
      id:row.id,title:row.plan,detail:row.unit,status:membershipStates[row.status],tone:row.status==="active"?"active":"neutral",
      href:destination("gym",{guia:"members",matricula:row.id,contato:contact}),
      ...(row.ends?{date:{label:"Fim da matrícula",value:row.ends,dayOnly:true}}:{}),
    })),
    ...reservations.map((row):BusinessConversationRecord=>({
      id:row.id,title:row.title,detail:row.unit,status:"Reservada",tone:"active",
      date:{label:"Aula",value:row.starts},href:destination("gym",{guia:"classes",turma:row.id}),
    })),
  ];
};

const food:Reader=async(actor,contact)=>{
  const rows=await getSql()<{id:string;shop:string;store:string;number:string;state:keyof typeof foodStates;kind:keyof typeof foodKinds;created:string}[]>`
    select o.id,s.id as shop,s.name as store,o.number::text,o.state,o.fulfillment as kind,o.created_at::text as created
    from food_order o join food_shop s on s.organization_id=o.organization_id and s.id=o.shop_id
    where o.organization_id=${actor.organizationId} and o.contact_id=${contact}
    order by (o.state in ('awaiting','new','preparing','ready','dispatched')) desc,o.created_at desc limit 5`;
  return rows.map(row=>({
    id:row.id,title:"Pedido #"+row.number,detail:row.store+" · "+foodKinds[row.kind],status:foodStates[row.state],
    tone:["completed","cancelled"].includes(row.state)?"neutral":"active",date:{label:"Pedido em",value:row.created},
    href:destination("food",{guia:"pedidos",loja:row.shop,pedido:row.id,contato:contact}),
  }));
};

const projects:Reader=async(actor,contact)=>{
  const rows=await agency(actor,contact);
  return rows.filter(row=>row.status).map(row=>({...row,href:destination("projects",{projeto:row.id})}));
};

const agro: Reader = async (actor,contact) =>
  (await properties(actor.organizationId,"",contact)).slice(0,5).map(row => ({
    id:row.id,title:row.name,detail:[row.municipality,row.crops,row.season].filter(Boolean).join(" · "),
    href:destination("agro",{propriedade:row.id,contato:contact}),
  }));

const readers:Record<ConversationBusiness,Reader> = {agro,projects,legal,agency,aesthetics,barber:schedule("barber"),clinic:schedule("clinic"),petshop,gym,food};

export async function conversationBusinessRecords(actor:SessionContext,contact:string,requested?:readonly ConversationBusiness[]):Promise<BusinessConversationGroup[]> {
  const modules=(await conversationBusinessModules(actor)).filter(m=>!requested||requested.includes(m));
  const groups=await Promise.all(modules.map(async module=>({module,records:await readers[module](actor,contact)})));
  // Com dois módulos consultados, preserve a conta da agência sem repetir os projetos.
  if(modules.includes("agency") && modules.includes("projects")){
    const agencyGroup=groups.find(group=>group.module==="agency");
    if(agencyGroup){
      const accounts=new Map<string,BusinessConversationRecord>();
      for(const row of agencyGroup.records){
        const account=new URL(row.href,"https://crm.invalid").searchParams.get("conta");
        if(account) accounts.set(account,{id:account,title:row.status ? row.detail : row.title,detail:"Conta da agência",href:destination("agency",{conta:account})});
      }
      agencyGroup.records=[...accounts.values()];
    }
  }
  return groups.filter(group=>group.records.length);
}

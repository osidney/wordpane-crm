import { proposalDealName } from "@/server/tasks/task-deals";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { dayIsoInTz, timeInTz } from "@/lib/time/slots";
import { todayInBrazil } from "@/server/asaas/types";
import { mailboxScope } from "@/server/mailbox/access";
import { petshopAgendaRows } from "@/server/petshop/service";
import { scheduleAgendaRows } from "@/server/vertical-scheduling/service";
import { legalAgendaRows } from "@/server/legal/service";
import type { AgendaEntry } from "./events";

const modules = {
  project: "projects",
  proposal: "proposals",
  campaign: "campaigns",
  email: "mailbox",
  prospect: "prospecting",
  gym: "gym",
  barber: "barber", clinic: "clinic", petshop: "petshop", legal: "legal",
} as const;
type Kind = keyof typeof modules;

export async function agendaModuleKinds(org: string, viewer?: SessionContext) {
  const rows = await getSql()<{ module: string }[]>`select module from settings_module
    where organization_id=${org} and module in ('proposals','campaigns','mailbox','prospecting','gym','barber','clinic','petshop','legal','projects')`;
  const active = new Set(rows.map(row => row.module));
  return new Set((Object.keys(modules) as Kind[]).filter(kind =>
    active.has(modules[kind]) && (!viewer || canUseModule(viewer, modules[kind])),
  ));
}

export async function moduleEntries(input: {
  org: string;
  from: string;
  to: string;
  start: Date;
  end: Date;
  timezone: string;
  filter: string;
  viewer?: SessionContext;
  kinds?: Set<Kind>;
  myDay?: { team: boolean; memberId: string; proposalsThrough: string };
}): Promise<AgendaEntry[]> {
  const { org, from, to, start, end, timezone, filter, viewer, myDay } = input;
  const modulesOnly=filter==="business";
  if (filter !== "all" && !modulesOnly && !Object.hasOwn(modules, filter)) return [];
  const pg = getSql();
  const kinds = input.kinds ?? await agendaModuleKinds(org, viewer);
  const wants = (kind: Kind) => kinds.has(kind) && (filter === "all" || filter === kind || (modulesOnly && !["campaign","email","prospect"].includes(kind)));
  const startIso = start.toISOString(), endIso = end.toISOString();
  const [proposals, campaigns, emails, prospects, classes, barber, legal, clinic, pets, projects] = await Promise.all([
    wants("proposal") ? pg<{ id: string; title: string; name: string; day: string; follow: boolean; agro: boolean }[]>`
      select p.id,p.title,concat_ws(' · ',c.name,${proposalDealName(pg,viewer)}) as name,d.day::text as day,d.follow,
        (p.agro_property_id is not null and ${!!viewer && canUseModule(viewer,"agro") && canUseModule(viewer,"contacts")}
          and exists(select 1 from settings_module sm where sm.organization_id=p.organization_id and sm.module='agro')) as agro
      from crm_proposal p
      join crm_proposal_fulfillment f on f.proposal_id=p.id and f.organization_id=p.organization_id
      join contact c on c.id=p.contact_id and c.organization_id=p.organization_id
      left join crm_proposal_return r on r.id=p.id and r.organization_id=p.organization_id
      cross join lateral (values (p.valid_until,false),(r.return_on,true)) as d(day,follow)
      where p.organization_id=${org} and p.status='published' and f.proposal_sent_at is not null
        ${modulesOnly?pg`and p.agro_property_id is not null`:pg``}
        and (not d.follow or p.valid_until>=(now() at time zone 'America/Sao_Paulo')::date)
        and d.day between ${from}::date and ${myDay?.proposalsThrough ?? to}::date
        ${myDay && !myDay.team ? pg`and p.created_by=${viewer?.userId ?? ""}` : pg``}` : [],
    wants("campaign") ? pg<{ id: string; name: string; state: string; eventAt: Date | string; started: boolean; hasWindow: boolean }[]>`
      select c.id,c.name,c.state,e.at as "eventAt",delivery.first_sent is not null as started,
        c.spec->'deliveryRules'->'window' is not null as "hasWindow"
      from wa_campaign c
      left join lateral (
        select min(j.sent) as first_sent
        from wa_campaign_job j
        where j.campaign_id=c.id and j.organization_id=c.organization_id and j.sent is not null
      ) delivery on true
      cross join lateral (
        select coalesce(delivery.first_sent, greatest(c.due,c.cadence_resume_at)) as at
      ) e
      where c.organization_id=${org} and c.state in ('scheduled','paused','completed','cancelled')
        and (delivery.first_sent is not null or (c.state='scheduled' and c.due is not null))
        and e.at >= ${startIso}::timestamptz and e.at < ${endIso}::timestamptz
        and not exists (select 1 from prospect_outreach o
          where o.organization_id=c.organization_id and o.campaign_id=c.id)` : [],
    viewer && wants("email") ? pg<{ id: string; thread: string; subject: string; account: string; at: Date | string; state: string }[]>`
      select m.id,m.thread_id as thread,m.subject,b.name as account,m.due_at as at,m.state
      from crm_mail_message m join crm_mailbox b on b.id=m.mailbox_id and b.active
      where b.organization_id=${org} ${mailboxScope(viewer)}
        ${myDay?.team ? pg`` : pg`and m.creator_id=${viewer.userId}`}
        and m.outgoing and m.trashed_at is null and m.state in ('queued','sending') and m.due_at > m.created_at
        and m.due_at >= ${startIso}::timestamptz and m.due_at < ${endIso}::timestamptz` : [],
    wants("prospect") ? pg<{ id: string; name: string; action: string; owner: string | null; at: Date | string }[]>`
      select p.id,p.name,p.next_action as action,u.name as owner,p.next_due as at
      from prospect_company p
      left join member m on m.id=p.owner_id and m.organization_id=p.organization_id
      left join "user" u on u.id=m.user_id
      where p.organization_id=${org} and p.status<>'discarded' and p.lead_id is null
        and nullif(btrim(p.next_action),'') is not null
        and p.next_due < ${endIso}::timestamptz
        ${myDay ? pg`` : pg`and p.next_due >= ${startIso}::timestamptz`}
        ${myDay && !myDay.team ? pg`and p.owner_id=${myDay.memberId}` : pg``}` : [],
    wants("gym") && (!myDay || myDay.team) ? pg<{id:string;title:string;unit:string;instructor:string;at:Date;capacity:number}[]>`
      select g.id,g.title,u.name as unit,g.instructor,g.starts_at as at,g.capacity
      from gym_class g join gym_unit u on u.organization_id=g.organization_id and u.id=g.unit_id
      where g.organization_id=${org} and not g.cancelled and g.starts_at>=${startIso}::timestamptz and g.starts_at<${endIso}::timestamptz` : [],
    wants("barber") ? scheduleAgendaRows(org,"barber",start,end,timezone,myDay&&!myDay.team?viewer?.userId??"":undefined) : [],
    viewer && wants("legal") ? legalAgendaRows(viewer,start,end,timezone,!!myDay&&!myDay.team) : [],
    wants("clinic") ? scheduleAgendaRows(org,"clinic",start,end,timezone,myDay&&!myDay.team?viewer?.userId??"":undefined) : [],
    wants("petshop") && (!myDay || myDay.team) ? petshopAgendaRows(org,start,end,timezone) : [],
    viewer && wants("project") ? pg<{id:string;project:string;title:string;name:string;day:string;milestone:boolean}[]>`
      select p.id,p.id project,p.title,a.name,p.due_date::text as "day",false milestone from agency_project p
      join agency_account a on a.organization_id=p.organization_id and a.id=p.account_id
      where p.organization_id=${org} and p.state<>'done' and p.due_date between ${from}::date and ${to}::date
        ${myDay && !myDay.team ? pg`and p.owner_id=${myDay.memberId}` : pg``}
      union all
      select m.id,p.id,m.title,p.title,m.due_date::text,true from project_milestone m
      join agency_project p on p.organization_id=m.organization_id and p.id=m.project_id
      where p.organization_id=${org} and p.state<>'done' and not m.done and m.due_date between ${from}::date and ${to}::date
        ${myDay && !myDay.team ? pg`and p.owner_id=${myDay.memberId}` : pg``}` : [],
  ]);
  const when = (value: Date | string) => {
    const at = new Date(value);
    return { day: dayIsoInTz(at, timezone), time: timeInTz(at.toISOString(), timezone) };
  };
  const today = todayInBrazil();
  return [
    ...barber, ...clinic, ...pets, ...legal,
    ...projects.map(p=>({id:p.id,kind:"project" as const,day:p.day,time:"",name:p.title,
      description:(p.milestone?"Prazo da etapa · ":"Prazo do projeto · ")+p.name,
      status:p.day<today?"Vencida":"Programada",
      recordHref:"/projetos?"+new URLSearchParams({projeto:p.project,...(p.milestone?{guia:"etapas"}:{})})+(p.milestone?"#etapa-"+p.id:""),
      recordLabel:"Abrir projeto"})),
    ...classes.map(c=>({id:c.id,kind:"gym" as const,...when(c.at),name:c.title,
      description:[c.unit,c.instructor,`${c.capacity} vagas`].filter(Boolean).join(" · "),
      status:new Date(c.at)>new Date()?"Programada":"Realizada",
      recordHref:"/academias?guia=classes&turma="+encodeURIComponent(c.id),recordLabel:"Abrir turma"})),
    ...proposals.filter(p=>!modulesOnly||p.agro).map(p => ({
      id: p.follow ? p.id+"-retorno" : p.id, kind: "proposal" as const,customer:p.name, day: p.day, time: "", name: p.follow ? "Retorno · " + p.title : p.title,
      description: (p.follow ? "Acompanhar proposta com " : "Validade da proposta enviada · ") + p.name,
      status: p.follow ? p.day < today ? "Retorno em atraso" : "Retorno programado" : p.day < today ? "Vencida" : "Aguardando aceite",
      ...(p.agro ? { businessModule:"agro" as const } : {}),
      recordHref: "/propostas?id=" + encodeURIComponent(p.id), recordLabel: "Abrir proposta",
    })),
    ...campaigns.map(c => ({
      id: c.id, kind: "campaign" as const,automatic:true,channel:"WhatsApp", ...when(c.eventAt), name: c.name,
      description: c.started ? "Primeiro disparo registrado" : c.hasWindow ? "Início programado · sujeito à janela de envio" : "Início programado",
      status: c.state === "completed" ? "Concluída" : c.state === "paused" ? "Pausada" :
        c.state === "cancelled" ? "Cancelada" : c.started ? "Em envio" : "Programada",
      recordHref: "/campanhas?campanha=" + encodeURIComponent(c.id), recordLabel: "Abrir campanha",
    })),
    ...emails.map(m => ({
      id: m.id, kind: "email" as const,automatic:true,channel:"E-mail", ...when(m.at), name: m.subject,
      description: m.account, status: m.state === "sending" ? "Enviando" : "Agendado",
      recordHref: "/emails?" + new URLSearchParams({ thread: m.thread, message: m.id }), recordLabel: "Abrir e-mail",
    })),
    ...prospects.map(p => ({
      id: p.id, kind: "prospect" as const,customer:p.name,owner:p.owner??undefined, ...when(p.at), name: p.name,
      description: p.action + (p.owner ? " · " + p.owner : ""),
      status: new Date(p.at).getTime() < Date.now() ? "Atrasada" : "Pendente",
      recordHref: "/prospeccao?empresa=" + encodeURIComponent(p.id), recordLabel: "Abrir empresa",
    })),
  ];
}

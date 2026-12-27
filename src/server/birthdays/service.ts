import { whatsappNumbers } from "@/server/inbox/whatsapp-number";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { observedBirthdays } from "@/lib/birthday";
import { dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { personalize, type Content } from "@/lib/wa-campaign";
import { uazKey } from "@/lib/uaz-account";
import { getBranding } from "@/server/branding";
import { validateContent, senderRef } from "@/server/campaigns/service";
import { deliver } from "@/server/campaigns/worker";
import { getOrCreateConversation } from "@/server/inbox/ingest";
import { getSettings } from "@/server/agenda/settings";
import { nativeLinkFilter } from "@/server/access/scope";
import type { SessionContext } from "@/lib/auth/session";

export const birthdaySettings = z.object({
  mode: z.enum(["off", "dashboard", "task", "send"]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  audience: z.enum(["all", "students", "unit"]),
  unit: z.union([z.literal(""), z.uuid()]),
  assignee: z.string().max(200),
  sender: z.string().max(160),
  template: z.string().max(160),
  body: z.string().trim().max(850),
  variables: z.array(z.string().trim().min(1).max(220)).max(10),
});
export type Settings = z.infer<typeof birthdaySettings>;
export const defaultBirthdaySettings: Settings = {
  mode: "off", time: "09:00", audience: "all", unit: "", assignee: "", sender: "", template: "",
  body: "Feliz aniversário, {{primeiro_nome}}! A equipe da {{empresa}} deseja um ótimo dia para você.", variables: [],
};

export async function birthdayPolicy(org: string) {
  const [row] = await getSql()`select spec from birthday_settings where organization_id=${org}`;
  const parsed = birthdaySettings.safeParse(row?.spec);
  return parsed.success ? parsed.data : defaultBirthdaySettings;
}

type Recipient = { id: string; name: string; phone: string | null; identity: string; allowed: boolean | null; channel: string; state?: string | null };
function people(org: string, spec: Settings, day: string, session?: SessionContext, pending = false) {
  const sql = getSql();
  return sql<Recipient[]>`
    select c.id,c.name,c.phone,c.wa_identity as identity,c.channel,a.allowed,e.state
    from contact c
    left join wa_marketing_permission a on a.organization_id=c.organization_id and a.phone=regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')
    left join birthday_event e on e.organization_id=c.organization_id and e.contact_id=c.id and e.event_year=${Number(day.slice(0,4))}
    where c.organization_id=${org} and c.archived_at is null and c.birthday_key=any(${observedBirthdays(day)}::smallint[])
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      ${pending ? sql`and e.contact_id is null` : sql``}
      ${pending && spec.mode==="send" ? sql`and a.allowed and c.channel='whatsapp' and c.wa_identity not like 'wame:%' and regexp_replace(c.phone,'[^0-9]','','g') ~ '^[1-9][0-9]{7,14}$'
        and coalesce(substring(c.wa_identity from '^uazacct:([^:]+):'),'principal')=${spec.sender==="meta"?"principal":spec.sender.slice(4)}` : sql``}
      ${spec.audience === "all" ? sql`` : sql`and exists (
        select 1 from gym_membership m join settings_module sm on sm.organization_id=m.organization_id and sm.module='gym'
        where m.organization_id=c.organization_id and m.contact_id=c.id and m.status='active'
          and m.start_date<=${day}::date and (m.end_date is null or m.end_date>=${day}::date)
          and (${spec.audience === "students"} or m.unit_id::text=${spec.unit}))`}
      ${nativeLinkFilter(sql,session,"contact","c")} order by c.name,c.id limit 100`;
}

export async function birthdaysToday(session: SessionContext, timezone: string) {
  const spec = await birthdayPolicy(session.organizationId);
  if (spec.mode === "off") return [];
  return people(session.organizationId, spec, dayIsoInTz(new Date(), timezone), session);
}

function messageFor(spec: Settings, company: string): Content {
  const brand = (str: string) => str.replaceAll("{{empresa}}", () => company);
  return spec.sender === "meta" ?
    { kind: "meta", model: spec.template, variables: spec.variables.map(brand) } :
    { kind: "text", body: brand(spec.body), actions: false, booking: false };
}

export async function verifyBirthdayMessage(org: string, spec: Settings) {
  const { name } = await getBranding(org);
  await senderRef(org,spec.sender);
  await validateContent(org,spec.sender,messageFor(spec,name));
}

export async function runBirthdays(now = new Date()) {
  const db = getSql();
  await db`update birthday_event set state='uncertain',detail='Confira a conversa antes de reenviar.',updated_at=now()
    where state='processing' and updated_at<now()-interval '15 minutes'`;
  const configs = await db<{ org: string; spec: unknown }[]>`select organization_id as org,spec from birthday_settings where spec->>'mode' in ('task','send')`;
  for (const record of configs) {
    const parsed = birthdaySettings.safeParse(record.spec);
    if (!parsed.success) continue;
    const { org } = record, spec = parsed.data;
    const { timezone } = await getSettings(org);
    const day = dayIsoInTz(now,timezone);
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone,hour: "2-digit",minute: "2-digit",hourCycle: "h23" }).format(now);
    if (time < spec.time) continue;
    const recipients = await people(org,spec,day,undefined,true);
    // Uma mensagem por rodada e organização, com reserva única antes do transporte.
    for (const recipient of recipients) {
      const eventYear = Number(day.slice(0,4));
      if (spec.mode === "task") {
        await db.begin(async tx => {
          const [assignee] = await tx`select m.id from member m join settings_module sm on sm.organization_id=m.organization_id and sm.module='tasks'
            where m.organization_id=${org} and m.id=${spec.assignee} and not m.team_invitation_pending
              and exists(select 1 from birthday_settings s where s.organization_id=${org} and s.spec=${JSON.stringify(spec)}::jsonb)`;
          if (!assignee) return;
          const [claim] = await tx`insert into birthday_event(organization_id,contact_id,event_year,local_day,state)
            values(${org},${recipient.id},${eventYear},${day},'task') on conflict do nothing returning contact_id`;
          if (!claim) return;
          const [task] = await tx`insert into crm_task (organization_id,creator_id,assignee_id,title,description,due_at,links,request_id,request_hash)
            values(${org},${assignee.id},${assignee.id},${"Aniversário de "+recipient.name},'Confira a autorização de contato antes de enviar uma felicitação.',
              ${zonedWallClockToUtc(day,spec.time,timezone)?.toISOString() ?? now.toISOString()}::timestamptz,${JSON.stringify([{kind:"contact",id:recipient.id}])}::jsonb,${randomUUID()},'birthday')
            returning id`;
          await tx`update birthday_event set task_id=${task?.id ?? null} where organization_id=${org} and contact_id=${recipient.id} and event_year=${eventYear}`;
        });
        continue;
      }
      const account = spec.sender === "meta" ? "principal" : spec.sender.slice(4);
      const phone = recipient.phone?.replace(/\D/g,"") ?? "";
      if (recipient.channel !== "whatsapp" || !recipient.allowed || !/^[1-9]\d{7,14}$/.test(phone) || uazKey(recipient.identity) !== account) continue;
      const [claim] = await db`insert into birthday_event(organization_id,contact_id,event_year,local_day,state)
        select ${org},${recipient.id},${eventYear},${day},'processing'
        where exists(select 1 from birthday_settings s where s.organization_id=${org} and s.spec=${JSON.stringify(spec)}::jsonb)
        on conflict do nothing returning contact_id`;
      if (!claim) continue;
      let attempted = false;
      try {
        const ref = await senderRef(org,spec.sender);
        const content = messageFor(spec,(await getBranding(org)).name);
        await validateContent(org,spec.sender,content);
        const [allowed] = await db`select 1 from wa_marketing_permission a join contact c on c.organization_id=a.organization_id
          and regexp_replace(c.phone,'[^0-9]','','g')=a.phone
          where a.organization_id=${org} and a.phone=${phone} and a.allowed
            and not exists(select 1 from wa_marketing_permission veto where veto.organization_id=a.organization_id
              and veto.phone=any(${whatsappNumbers(phone)}::text[]) and not veto.allowed)
            and c.id=${recipient.id}
            and c.archived_at is null and c.wa_identity=${recipient.identity}`;
        if (!allowed) {
          await db`update birthday_event set state='skipped',detail='Autorização alterada.',updated_at=now() where organization_id=${org} and contact_id=${recipient.id} and event_year=${eventYear}`;
          continue;
        }
        const { id: conv } = await getOrCreateConversation(org,recipient.id);
        const [valid] = await db`select 1 from conversation where organization_id=${org} and id=${conv} and channel='whatsapp' and not is_test`;
        if (!valid) throw new Error("Conversa indisponível.");
        attempted = true;
        const { messageId } = await deliver({ org,conv,name:recipient.name,sender:spec.sender,ref,lead:null,job:recipient.id },content);
        await db`update birthday_event set state='sent',message_id=${messageId},updated_at=now()
          where organization_id=${org} and contact_id=${recipient.id} and event_year=${eventYear}`;
      } catch {
        const state = attempted ? "uncertain" : "failed";
        const detail = attempted ? "Confira a conversa antes de reenviar." : "Confira a configuração e a conexão de WhatsApp.";
        await db`update birthday_event set state=${state},detail=${detail},updated_at=now()
          where organization_id=${org} and contact_id=${recipient.id} and event_year=${eventYear}`;
      }
      break;
    }
  }
}

export function previewBirthday(body: string, company: string) {
  return personalize(body.replaceAll("{{empresa}}",() => company),"Marina");
}

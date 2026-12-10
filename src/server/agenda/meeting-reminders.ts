import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { meetingInvitation } from "@/lib/meeting-invite";
import { sendText,sendUazInteractive,SendError } from "@/server/inbox/send";
import { accountAccess,extraInboxEnabled } from "@/server/zernio/inbox-extra";
import { replyToEmail } from "@/server/zernio/mail";
import { attendanceUrl } from "./attendance";
import { bindConnector } from "./connectors";
import { getSettings } from "./settings";

export async function dispatchMeetingReminders() {
  const sql=getSql();
  // Pick the most recent due reminder per meeting after downtime. The unique
  // claim prevents a second worker from sending the same reminder.
  const rows=await sql`with due as (
    select b.id,b.scheduled_at,rule.minutes from booking b
    join calendar_settings s using (organization_id)
    cross join lateral (select min(n) minutes from unnest(s.reminder_minutes) n where
      b.scheduled_at - n * interval '1 minute' between b.created_at and now()) rule
    where b.kind='session' and b.status='agendada' and b.customer_reminders and not b.is_test and b.scheduled_at>now()
      and b.scheduled_at<=now()+interval '7 days' and rule.minutes is not null
      and (b.conversation_id is not null or b.reminder_email is not null)
      and not exists(select 1 from meeting_reminder_delivery d where d.booking_id=b.id and d.scheduled_at=b.scheduled_at and d.minutes=rule.minutes)
    order by b.scheduled_at limit 25
  ) insert into meeting_reminder_delivery(booking_id,scheduled_at,minutes) select * from due
    on conflict do nothing returning booking_id,scheduled_at,minutes`;
  for(const job of rows) {
    let status="uncertain";
    try {
      const [b]=await sql`select b.*,extract(epoch from b.scheduled_at)*1000 as start_ms,s.timezone from booking b join calendar_settings s using(organization_id)
        where b.id=${job.booking_id} and b.status='agendada' and b.customer_reminders and b.scheduled_at=${job.scheduled_at} and b.scheduled_at>now()
        and ${job.minutes} = any(s.reminder_minutes)`;
      if (!b) status="skipped";
      else {
        const startsAt=new Date(Number(b.start_ms));
        const confirm=attendanceUrl(b.id,startsAt,"confirmar"),cancel=attendanceUrl(b.id,startsAt,"cancelar");
        const info=meetingInvitation(b.title || "Reunião",b.host_name || "Equipe de atendimento",startsAt,b.timezone,b.duration_minutes);
        const body="Lembrete de reunião\n"+info+(b.meeting_link?"\nEntrar na reunião: "+b.meeting_link:"");
        const text=body+"\nConfirmar presença: "+confirm+"\nCancelar reunião: "+cancel;
        if(b.conversation_id) {
          try {
            await sendUazInteractive(b.organization_id,b.conversation_id,{type:"buttons",text:body,buttons:[
              {type:"URL",text:"Confirmar presença",id:confirm},{type:"URL",text:"Cancelar reunião",id:cancel}]});
          } catch(error) {
            if(!(error instanceof SendError) || !(error.buttonRejected || error.code==="not_connected"))throw error;
            await sendText({organizationId:b.organization_id,conversationId:b.conversation_id,text});
          }
        } else {
          const {accountId,thread,parent}=b.reminder_email;
          const access=(await extraInboxEnabled(b.organization_id)) && await accountAccess(b.organization_id,accountId);
          if(!access || !isEmailPlatform(access.platform))throw Error("Caixa indisponível.");
          await replyToEmail({...access,accountId},thread,access.token,text,randomUUID(),parent);
        }
        status="sent";
      }
    } catch(error) {
      if(error instanceof SendError && error.code!=="meta_unavailable")status="failed";
      console.warn("[agenda] Lembrete sem confirmação de entrega",job.booking_id);
    }
    await sql`update meeting_reminder_delivery set status=${status} where booking_id=${job.booking_id} and scheduled_at=${job.scheduled_at} and minutes=${job.minutes}`;
  }
}

export async function syncCancelledMeetings() {
  const sql=getSql();
  const rows=await sql`update booking set calendar_delete_due=now()+interval '2 minutes'
    where id in (select id from booking where status='cancelada' and calendar_delete_due<=now()
      order by calendar_delete_due limit 10 for update skip locked) returning id,organization_id,connector,external_ref`;
  for(const b of rows) {
    try {
      const settings=await getSettings(b.organization_id);
      const provider=await bindConnector(b.organization_id,b.connector ?? settings.connector,settings);
      await provider.deleteMeeting(b.external_ref);
      await sql`update booking set calendar_delete_due=null where id=${b.id} and status='cancelada'`;
    } catch { console.warn("[agenda] Cancelamento pendente no provedor",b.id); }
  }
}

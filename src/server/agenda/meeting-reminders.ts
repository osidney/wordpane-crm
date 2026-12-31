import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { meetingInvitation } from "@/lib/meeting-invite";
import { dispatchMeetingNotices } from "./meeting-dispatch";
import { agendaEnabled } from "./flag";
import { accountAccess, extraInboxEnabled } from "@/server/zernio/inbox-extra";
import { replyToEmail } from "@/server/zernio/mail";
import { attendanceUrl } from "./attendance";
import { bindConnector } from "./connectors";
import { getSettings } from "./settings";

export async function dispatchMeetingReminders() {
  if (!agendaEnabled()) return;
  const sql = getSql();
  // Use only the nearest due time after downtime. Never re-send legacy receipts.
  await sql`with due as (
    select b.organization_id,b.id,b.notice_sequence,b.scheduled_at,rule.minutes,ch.channel
    from booking b join calendar_settings s using(organization_id)
    cross join lateral (select min(n) minutes from unnest(s.reminder_minutes) n where
      b.scheduled_at - n * interval '1 minute' between coalesce(b.rescheduled_at,b.created_at) and now()) rule
    cross join lateral (values ('chat'),('email')) ch(channel)
    where b.kind='session' and b.status='agendada' and b.customer_reminders and not b.is_test
      and b.contact_id is not null and b.scheduled_at>now() and b.scheduled_at<=now()+interval '7 days'
      and rule.minutes is not null and (b.notice_context is null or b.notice_ready)
      and case when ch.channel='chat' then b.conversation_id is not null
          and coalesce(s.meeting_notices->>'reminderChat','true')='true'
        else coalesce(s.meeting_notices->>'reminderEmail','false')='true' end
      and not exists(select 1 from meeting_reminder_delivery d where d.booking_id=b.id and d.scheduled_at=b.scheduled_at and d.minutes=rule.minutes)
      and not exists(select 1 from meeting_notice n where n.organization_id=b.organization_id and n.booking_id=b.id
        and n.channel=ch.channel and n.kind='reminder' and n.minutes=rule.minutes and n.scheduled_at=b.scheduled_at
        and (n.sequence=b.notice_sequence or n.status in ('sent','uncertain','sending')))
    order by b.scheduled_at limit 50
  ) insert into meeting_notice(organization_id,booking_id,sequence,scheduled_at,minutes,channel,kind)
      select *, 'reminder' from due on conflict do nothing`;
  await Promise.all([dispatchMeetingNotices(), dispatchMailboxReminders()]);
}

// An existing mailbox thread has its own permission and identity checks. It is
// never a second SMTP invitation and never uses a contact address as fallback.
async function dispatchMailboxReminders() {
  const sql = getSql();
  const rows = await sql`with due as (
    select b.id,b.scheduled_at,rule.minutes from booking b
    join calendar_settings s using (organization_id)
    cross join lateral (select min(n) minutes from unnest(s.reminder_minutes) n where
      b.scheduled_at - n * interval '1 minute' between coalesce(b.rescheduled_at,b.created_at) and now()) rule
    where b.kind='session' and b.status='agendada' and b.customer_reminders and not b.is_test and b.scheduled_at>now()
      and b.scheduled_at<=now()+interval '7 days' and rule.minutes is not null
      and b.conversation_id is null and b.reminder_email is not null
      and not exists(select 1 from meeting_reminder_delivery d where d.booking_id=b.id and d.scheduled_at=b.scheduled_at and d.minutes=rule.minutes)
    order by b.scheduled_at limit 25
  ) insert into meeting_reminder_delivery(booking_id,scheduled_at,minutes) select * from due
    on conflict do nothing returning booking_id,scheduled_at,minutes`;
  for (const job of rows) {
    let status = "uncertain";
    try {
      const [b] =
        await sql`select b.*,extract(epoch from b.scheduled_at)*1000 as start_ms,s.timezone from booking b join calendar_settings s using(organization_id)
        where b.id=${job.booking_id} and b.status='agendada' and b.customer_reminders and b.scheduled_at=${job.scheduled_at} and b.scheduled_at>now()
        and ${job.minutes} = any(s.reminder_minutes)`;
      if (!b) status = "skipped";
      else {
        const startsAt = new Date(Number(b.start_ms));
        const confirm = attendanceUrl(b.id, startsAt, "confirmar"),
          cancel = attendanceUrl(b.id, startsAt, "cancelar");
        const info = meetingInvitation(
          b.title || "Reunião",
          b.host_name || "Equipe de atendimento",
          startsAt,
          b.timezone,
          b.duration_minutes,
        );
        const body =
          "Lembrete de reunião\n" + info + (b.meeting_link ? "\nEntrar na reunião: " + b.meeting_link : "");
        const text = body + "\nConfirmar presença: " + confirm + "\nCancelar reunião: " + cancel;
        const { accountId, thread, parent } = b.reminder_email;
        const access =
          (await extraInboxEnabled(b.organization_id)) && (await accountAccess(b.organization_id, accountId));
        if (!access || !isEmailPlatform(access.platform)) throw Error("Caixa indisponível.");
        await replyToEmail({ ...access, accountId }, thread, access.token, text, randomUUID(), parent);
        status = "sent";
      }
    } catch {
      console.warn("[agenda] Lembrete sem confirmação de entrega", job.booking_id);
    }
    await sql`update meeting_reminder_delivery set status=${status} where booking_id=${job.booking_id} and scheduled_at=${job.scheduled_at} and minutes=${job.minutes}`;
  }
}

export async function syncCancelledMeetings() {
  const sql = getSql();
  const rows = await sql`update booking set calendar_delete_due=now()+interval '2 minutes'
    where id in (select id from booking where status='cancelada' and calendar_delete_due<=now()
      order by calendar_delete_due limit 10 for update skip locked) returning id,organization_id,connector,external_ref`;
  for (const b of rows) {
    try {
      const settings = await getSettings(b.organization_id);
      const provider = await bindConnector(b.organization_id, b.connector ?? settings.connector, settings);
      await provider.deleteMeeting(b.external_ref);
      await sql`update booking set calendar_delete_due=null where id=${b.id} and status='cancelada'`;
    } catch {
      console.warn("[agenda] Cancelamento pendente no provedor", b.id);
    }
  }
}

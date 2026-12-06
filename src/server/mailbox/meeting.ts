import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { meetingInvitation } from "@/lib/meeting-invite";
import { emailAddress } from "@/lib/mailbox";
import { isIsoDate } from "@/lib/time/calendar";
import { partsInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { BookingError, createSessionBooking } from "@/server/agenda/service";
import { bookingErrorStatus } from "@/server/agenda/http";
import { canReadContact } from "@/server/access/scope";
import { requireMentionRecipients, writePgMentions } from "@/server/mentions";
import { mailboxScope } from "./access";
import { MailboxError } from "./transport";

export async function meetingFromEmail(session: SessionContext,input:{id:string; message:string; title:string; day:string; time:string}) {
  if (!agendaEnabled() || !canUseModule(session,"calendar",true)) throw new MailboxError("Agenda indisponível.",404);
  const pg = getSql(),org = session.organizationId;
  const [reference] = await pg`select m.sender,m.thread_id,t.contact_id,u.name from crm_mail_message m
    join crm_mailbox b on b.id=m.mailbox_id and b.active join crm_mail_thread t on t.id=m.thread_id
    join "user" u on u.id=${session.userId}
    where b.organization_id=${org} and m.id=${input.message} and m.state='received' ${mailboxScope(session,true)}`;
  if (!reference || !emailAddress.safeParse(reference.sender).success) throw new MailboxError("Remetente indisponível para receber o convite.");
  const settings=await getSettings(org);
  const due=isIsoDate(input.day) && zonedWallClockToUtc(input.day,input.time,settings.timezone);
  if (!due || due <= new Date() || partsInTz(due.toISOString(),settings.timezone).time!==input.time)
    throw new MailboxError("Escolha uma data e um horário futuros no fuso da agenda.");
  const id="bk_mail_"+input.id;
  const invitation=(title:string,date:Date,minutes:number,link:string|null) =>
    [meetingInvitation(title,reference.name,date,settings.timezone,minutes),link].filter(Boolean).join("\n\n");
  const [existing]=await pg`select bk.title,bk.scheduled_at,bk.duration_minutes,bk.meeting_link from booking bk
    join crm_mail_booking link on link.booking_id=bk.id where bk.organization_id=${org} and bk.id=${id}
      and bk.creator_user_id=${session.userId} and link.thread_id=${reference.thread_id}`;
  if (existing) return { invitation:invitation(existing.title,new Date(existing.scheduled_at),existing.duration_minutes,existing.meeting_link) };
  const contactId=reference.contact_id && canUseModule(session,"contacts") && await canReadContact(session,reference.contact_id) ? reference.contact_id : undefined;
  try {
    const item=await createSessionBooking({organizationId:org,bookingId:id,creatorUserId:session.userId,startUtc:due.toISOString(),
      title:input.title,hostName:reference.name,emailRecipient:reference.sender,contactId,customerReminders:false,source:"manual",requireOffer:false});
    await pg`insert into crm_mail_booking(thread_id,booking_id) values(${reference.thread_id},${item.booking.id}) on conflict do nothing`;
    return {invitation:invitation(input.title,item.booking.scheduledAt,item.booking.durationMinutes,item.meetingLink)};
  } catch(error) {
    if(error instanceof BookingError) throw new MailboxError(error.message,bookingErrorStatus(error.code));
    throw error;
  }
}

export async function addInternalNote(session:SessionContext,thread:string,body:string,mentions?:string[]) {
  const recipients=await requireMentionRecipients(session,"mail",thread,mentions);
  const pg=getSql();
  await pg.begin(async tx=>{
    const [note]=await tx`insert into crm_mail_note(id,thread_id,author_id,body)
      select ${randomUUID()},t.id,${session.userId},${body} from crm_mail_thread t join crm_mailbox b on b.id=t.mailbox_id and b.active
      where t.id=${thread} and b.organization_id=${session.organizationId} ${mailboxScope(session,true)}
        and exists(select 1 from crm_mail_message m where m.thread_id=t.id and m.state in ('received','sent'))
      returning id`;
    if (!note) throw new MailboxError("Conversa indisponível para notas.",404);
    await writePgMentions(tx,session,{kind:"mail",record:thread,note:note.id},recipients);
  });
}

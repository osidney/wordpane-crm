import { z } from "zod";
import { encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { normalizeMeetingNotices } from "@/lib/meeting-notices";
import { isUazGroup } from "@/lib/uaz-account";
import { contactProfileDetail } from "@/server/contact-profile";
import { agendaEnabled } from "./flag";

type Capture = {
  org: string;
  thread: string;
  contact: string;
  previous: string;
  inbound: string;
  email: string;
  booking: string;
  sequence: number;
};
type Contact = Parameters<typeof contactProfileDetail>[0] & { waIdentity: string };

// Uma resposta solicitada autoriza apenas o preenchimento de um campo vazio e o convite desta reunião.
export async function captureMeetingEmail(input: Capture): Promise<boolean> {
  const { org, thread, contact, previous, inbound, booking, sequence } = input;
  const address = z.email().max(254).safeParse(input.email.trim());
  if (!address.success || !agendaEnabled() || !Number.isSafeInteger(sequence) || sequence < 0) return false;
  const request = JSON.stringify({ id: booking, sequence });
  return getSql().begin(async tx => {
    // Mesma ordem de bloqueio da edição do diretório. Não copiar campos de cobrança para o perfil.
    const [person] = await tx<Contact[]>`
      select id, name, phone, notes, ai_paused as "aiPaused", directory_profile as "directoryProfile",
        ficha, wa_identity as "waIdentity"
      from contact where id=${contact} and organization_id=${org} and archived_at is null and not ai_paused
      for update`;
    if (!person || isUazGroup(person.waIdentity)) return false;
    const [payer] = await tx<{ details: EncryptedValue | null }[]>`
      select details from billing_profile where organization_id=${org} and contact_id=${contact} for update`;
    const profile = contactProfileDetail(person).profile;
    if (profile.email || (payer?.details && contactProfileDetail(person, payer.details).profile.email)) return false;

    const [eligible] = await tx<{ meeting_notices: unknown }[]>`
      select s.meeting_notices from booking b
      join calendar_settings s on s.organization_id=b.organization_id
      join smtp_settings smtp on smtp.organization_id=b.organization_id and smtp.enabled
      join conversation c on c.organization_id=b.organization_id and c.id=b.conversation_id and c.contact_id=b.contact_id
      join agent_turn t on t.organization_id=c.organization_id and t.conversation_id=c.id
      join message m on m.organization_id=c.organization_id and m.conversation_id=c.id
      join meeting_notice n on n.organization_id=b.organization_id and n.booking_id=b.id
        and n.scheduled_at=b.scheduled_at and n.sequence=b.notice_sequence
      where b.organization_id=${org} and b.id=${booking} and b.conversation_id=${thread} and b.contact_id=${contact}
        and b.notice_sequence=${sequence} and b.kind='session' and b.status='agendada' and b.scheduled_at>now()
        and not b.is_test and not b.link_pending and not c.is_test and not c.archived and c.ai_enabled
        and c.handoff_at is null and not crm_labels_human(c.organization_id,c.id)
        and not exists(select 1 from agent_incident i where i.organization_id=c.organization_id and i.conversation_id=c.id and i.paused and i.resolved_at is null)
        and n.kind='confirmed' and n.channel='email' and n.minutes=0 and n.status='skipped' and n.detail='missing_email'
        and not exists (
          select 1 from meeting_notice sent where sent.organization_id=b.organization_id and sent.booking_id=b.id
            and sent.channel='email' and sent.status in ('sent','sending','uncertain'))
        and t.id=${previous} and t.state='sent' and t.sent_at>now()-interval '15 minutes'
        and t.result->'meetingEmailRequest'=${request}::text::jsonb
        and m.id=${inbound} and m.direction='in' and m.type='text' and m.created_at>t.sent_at
        and lower(trim(m.text))=lower(${address.data}::text)
        and not exists (
          select 1 from message other where other.organization_id=c.organization_id and other.conversation_id=c.id
            and other.created_at>t.sent_at and other.id<>m.id and other.direction in ('in','out'))
      for update of b, n, t for share of s, smtp, c, m`;
    if (!eligible) return false;
    const prefs = normalizeMeetingNotices(eligible.meeting_notices);
    if (!prefs.email || !prefs.askEmail) return false;

    const [queued] = await tx`
      insert into meeting_notice(organization_id,booking_id,sequence,scheduled_at,kind,channel,due)
      select organization_id,id,notice_sequence,scheduled_at,'invitation','email',now()+interval '8 seconds'
      from booking where organization_id=${org} and id=${booking} and notice_sequence=${sequence}
      on conflict do nothing returning booking_id`;
    if (!queued) return false;
    const encrypted = encryptSecret(JSON.stringify({ ...profile, email: address.data }));
    await tx`update contact set directory_profile=${JSON.stringify(encrypted)}::text::jsonb, updated_at=now()
      where organization_id=${org} and id=${contact}`;
    await tx`update agent_turn set result=result-'meetingEmailRequest'
      where organization_id=${org} and conversation_id=${thread} and id=${previous}`;
    return true;
  });
}

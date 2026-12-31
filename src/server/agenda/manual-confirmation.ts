import { z } from "zod";
import { normalizeMeetingNotices, type MeetingNotices } from "@/lib/meeting-notices";
import { readMeetingAddress } from "@/server/agenda/meeting-address";
import { smtpEnabled } from "@/server/mail/smtp";

/** A reserva manual continua disponível mesmo se o cliente não puder receber avisos. */
export async function canConfirmManually(
  org: string,
  notices: MeetingNotices | undefined,
  contactId: string,
  hasConversation: boolean,
) {
  const prefs = normalizeMeetingNotices(notices);
  if (hasConversation && prefs.chat) return true;
  if (!prefs.email || !await smtpEnabled(org)) return false;
  const address = await readMeetingAddress(org, contactId);
  return z.email().max(254).safeParse(address?.trim()).success;
}

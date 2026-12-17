import { getSql } from "@/lib/db";

// Rebuild the same inbound batch without retaining another copy of customer text.
export async function graphInput(
  org: string,
  conversation: string,
  messageId: string,
  ids?: string[],
) {
  const pg = getSql();
  const batch = ids?.length ? ids : [messageId];
  const rows = await pg`select m.text,n.transcript from message m
 left join audio_note n on n.show_transcript and n.message_id=m.id and n.organization_id=m.organization_id
 where m.organization_id=${org} and m.conversation_id=${conversation}
 and m.direction='in' and m.id=any(${pg.array(batch)}::text[])
 order by array_position(${pg.array(batch)}::text[],m.id)`;
  return [...rows.map((r) => r.text), ...rows.map((r) => r.transcript)]
    .filter(Boolean)
    .join("\n")
    .slice(-4000);
}

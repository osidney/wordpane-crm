import { createHash, randomUUID } from "node:crypto";
import PostalMime from "postal-mime";
import { convert } from "html-to-text";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { attachmentLimit, emailAddress, type MailAttachment } from "@/lib/mailbox";
import { imapClient, type Credentials } from "./transport";

type Cursor = { validity: string; uid: number };
type Account = {
  id: string; credentials: EncryptedValue; history_days: number; cursors: Record<string,Cursor>;
};
const unavailableBody = "Conteúdo indisponível no CRM. Consulte a mensagem no provedor de e-mail.";
const maxSource = 8 * 1024 * 1024;
export const messageIds = (value: string | undefined) => (value?.match(/<[^<>\s]{1,300}>/g) ?? []).slice(-40);

async function importMessage(box: string, lease: string, key: string, raw: Buffer | undefined, fallback: {
  outgoing: boolean; subject?: string; id?: string; sender?: string; date?: Date;
}) {
  const msg = raw ? await PostalMime.parse(raw, { attachmentEncoding: "base64", maxNestingDepth: 25 }).catch(() => null) : null;
  const internetId = messageIds(msg?.messageId ?? fallback.id)[0] ?? "<crm-" + createHash("sha256").update(raw ?? key).digest("hex") + "@import>";
  const direct = messageIds(msg?.inReplyTo);
  const refs = [...new Set([...messageIds(msg?.references).filter(ref => !direct.includes(ref)), ...direct])].slice(-40);
  const subject = (msg?.subject || fallback.subject || "(Sem assunto)").slice(0,250);
  const sender = (msg?.from?.address || fallback.sender || "").slice(0,254);
  const recipients = { to: (msg?.to ?? []).flatMap(item => item.address ? [item.address] : []).slice(0,60), cc: [], bcc: [] };
  const receivedAt = new Date(msg?.date || fallback.date || Date.now());
  const created = (isNaN(+receivedAt) ? new Date() : receivedAt).toISOString();
  const html = msg?.html && msg.html.length <= 512 * 1024 ? msg.html : null;
  const plain = msg?.text || (html ? convert(html,{wordwrap:false,selectors:[{selector:"img",format:"skip"}]}).trim() : "");
  const body = (plain || unavailableBody).slice(0,50000);
  let bytes = 0;
  const files: (MailAttachment & { cid?: string; mime?: string })[] = [];
  for (const attachment of msg?.attachments ?? []) {
    const data = attachment.content;
    if (typeof data !== "string" || bytes + data.length > Math.ceil(attachmentLimit / 3) * 4 || files.length === 10) continue;
    bytes += data.length;
    files.push({ cid: attachment.contentId?.slice(0,300), mime: attachment.mimeType, name: (attachment.filename || "Anexo").replace(/[\0\r\n]/g,"").slice(0,240), data });
  }
  const pg = getSql();
  await pg.begin(async tx => {
    const [live] = await tx`select id from crm_mailbox where id=${box} and active and sync_lease=${lease} for share`;
    if (!live) return;
    const [existing] = await tx`select id from crm_mail_message where mailbox_id=${box} and internet_id=${internetId}`;
    if (existing) {
      if (html) await tx`update crm_mail_message set html_body=${html}, attachments=${JSON.stringify(files)}::text::jsonb,
        body=case when body=${unavailableBody} then ${body} else body end
        where id=${existing.id} and html_body is null and creator_id is null`;
      if (fallback.outgoing) await tx`update crm_mail_message set state='sent',error=null where id=${existing.id} and state in ('sending','uncertain')`;
      return;
    }
    const [parent] = refs.length ? await tx`select thread_id from crm_mail_message where mailbox_id=${box}
      and internet_id=any(${tx.array(refs)}::text[]) order by array_position(${tx.array(refs)}::text[],internet_id) desc limit 1` : [];
    const thread = parent?.thread_id ?? randomUUID();
    if (!parent) await tx`insert into crm_mail_thread(id,mailbox_id,subject,updated_at,unread)
      values(${thread},${box},${subject},${created}::timestamptz,${!fallback.outgoing})`;
    const [stored] = await tx`insert into crm_mail_message(id,thread_id,mailbox_id,internet_id,sender,subject,body,html_body,recipients,attachments,refs,created_at,outgoing,state,unread)
      values(${randomUUID()},${thread},${box},${internetId},${emailAddress.safeParse(sender).success ? sender : ""},${subject},
        ${body},
        ${html},${JSON.stringify(recipients)}::text::jsonb,${JSON.stringify(files)}::text::jsonb,${tx.array(refs)}::text[],
        ${created}::timestamptz,${fallback.outgoing},${fallback.outgoing ? 'sent' : 'received'},${!fallback.outgoing})
      on conflict(mailbox_id,internet_id) do nothing returning id`;
    if (!stored && !parent) await tx`delete from crm_mail_thread where id=${thread}`;
    if (stored && parent) await tx`update crm_mail_thread set
      updated_at=greatest(updated_at,${created}::timestamptz), unread=unread or ${!fallback.outgoing},
      archived=archived and ${fallback.outgoing} where id=${thread}`;
  });
}

export async function syncNextMailbox() {
  const pg = getSql(), lease = randomUUID();
  const [box] = await pg<Account[]>`update crm_mailbox set sync_lease=${lease},next_sync=now()+interval '5 minutes'
    where id=(select b.id from crm_mailbox b join settings_module s on s.organization_id=b.organization_id and s.module='mailbox'
      where b.active and b.next_sync <= now() order by b.next_sync limit 1 for update of b skip locked)
    returning id,credentials,history_days,cursors`;
  if (!box) return;
  const credentials = JSON.parse(decryptSecret(box.credentials)) as Credentials;
  let client: Awaited<ReturnType<typeof imapClient>> | undefined;
  const cursors = { ...box.cursors };
  let backlog = false;
  try {
    client = await imapClient(credentials.imap);
    await client.connect();
    const sent = (await client.list()).find(folder => folder.specialUse === "\\Sent");
    for (const path of [...new Set(["INBOX", ...(sent ? [sent.path] : [])])]) {
      const lock = await client.getMailboxLock(path,{ readOnly: true });
      try {
        const mailbox = client.mailbox;
        if (!mailbox) continue;
        const validity = String(mailbox.uidValidity);
        const existing = cursors[path];
        const since = new Date(Date.now() - box.history_days * 86400000);
        const last = existing?.validity === validity ? existing.uid : 0;
        const high = mailbox.uidNext - 1;
        if (high <= last) continue;
        const found = await client.search(last ? { uid: (last + 1) + ":" + high } : { since }, { uid: true });
        const uids = (found || []).filter(uid => uid > last && uid <= high).sort((a,b) => a-b);
        backlog ||= uids.length > 30;
        for (const uid of uids.slice(0,30)) {
          const info = await client.fetchOne(uid, { size: true, envelope: true, internalDate: true }, { uid: true });
          if (!info) continue;
          const envelope = info.envelope;
          const mail = info.size && info.size <= maxSource ? await client.fetchOne(uid,{ source: true },{uid:true}) : null;
          await importMessage(box.id, lease, path + ":" + validity + ":" + uid, mail ? mail.source : undefined, {
            outgoing: path !== "INBOX", subject: envelope?.subject, id: envelope?.messageId,
            sender: envelope?.from?.[0]?.address, date: info.internalDate instanceof Date ? info.internalDate : undefined,
          });
        }
        cursors[path] = { validity, uid: uids.length > 30 ? uids[29]! : high };
        await pg`update crm_mailbox set cursors=${JSON.stringify(cursors)}::text::jsonb where id=${box.id} and sync_lease=${lease}`;
      } finally { lock.release(); }
    }
    await pg`update crm_mailbox set next_sync=now()+${backlog ? 5 : 60}*interval '1 second',synced_at=now(),sync_lease=null,sync_error=null
      where id=${box.id} and sync_lease=${lease}`;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && typeof error.code === "string" && /^[A-Z0-9_]{1,30}$/.test(error.code)) {
      console.warn("[mailbox] falha de sincronização", error.code);
    }
    await pg`update crm_mailbox set next_sync=now()+interval '2 minutes',sync_lease=null,
      sync_error='Falha na sincronização IMAP. Confira a credencial e a conexão.' where id=${box.id} and sync_lease=${lease}`;
  } finally { client?.close(); }
}

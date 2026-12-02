import { z } from "zod";
import { MetaApiError } from "@/lib/meta/client";
import type { InboxAccount, ZernioMessage } from "@/lib/zernio-inbox";
import { zernioFetch } from "./index";

const address = z.object({ email: z.string(), name: z.string().nullish() });
const threadSchema = z.object({
  id: z.string(), accountId: z.string(), participants: z.array(address).default([]),
  subject: z.string().nullish(), snippet: z.string().nullish(), unread: z.boolean().optional(),
  latestMessageReceivedAt: z.string().nullish(), latestMessageSentAt: z.string().nullish(),
});
const messageSchema = z.object({
  id: z.string(), accountId: z.string(), threadId: z.string(), date: z.string(),
  folders: z.array(z.string()).default([]), labels: z.array(z.string()).default([]),
  from: address.nullish(), to: z.array(address).nullish(), replyTo: z.array(address).nullish(), text: z.string().nullish(), snippet: z.string().nullish(),
  clean: z.object({text: z.string().nullish()}).nullish(),
  attachments: z.array(z.object({filename: z.string().nullish()})).default([]),
});
const pageSchema = z.object({data:z.array(threadSchema), pagination:z.object({nextCursor:z.string().nullish(),hasMore:z.boolean().optional()}).optional()});
type ConnectedMailbox = InboxAccount & { connectedAt: Date };

export async function listEmailThreads(account: ConnectedMailbox, token: string, cursor?: string) {
  const query = new URLSearchParams({
    accountId: account.accountId, folder: "inbox", limit: "30", sortOrder: "desc",
    after: account.connectedAt.toISOString(),
  });
  if (cursor) query.set("cursor", cursor);
  const page = pageSchema.parse(await zernioFetch("/email/threads?" + query, {token, timeoutMs: 30000}));
  const threads = page.data.filter(t => t.accountId === account.accountId &&
    Date.parse(t.latestMessageReceivedAt ?? "") >= account.connectedAt.getTime());
  const activity = (t: z.infer<typeof threadSchema>) => [t.latestMessageReceivedAt, t.latestMessageSentAt].filter(Boolean).sort().pop() ?? "";
  const own = account.name.replace(/^@/, "").toLowerCase();
  return {
    items:threads.sort((a,b)=>activity(b).localeCompare(activity(a))).map(t=>{
      const person = t.participants.find(p=>p.email.toLowerCase() !== own);
      return {id:t.id, receivedAt:t.latestMessageReceivedAt ?? undefined, name:person?.name || person?.email || t.subject || "E-mail",subject:t.subject || "(sem assunto)",
        preview:t.snippet ?? "", unread:t.unread,time:[t.latestMessageReceivedAt,t.latestMessageSentAt].filter(Boolean).sort().pop() ?? undefined};
    }),
    next:page.pagination?.hasMore === false ? null : page.pagination?.nextCursor ?? null,
  };
}

export async function emailHistory(account: ConnectedMailbox, thread: string, token: string) {
  const query = new URLSearchParams({accountId:account.accountId,clean:"true"});
  const result = z.object({data:threadSchema.extend({messages:z.array(messageSchema)})}).parse(
    await zernioFetch("/email/threads/"+encodeURIComponent(thread)+"?"+query,{token,timeoutMs:30000}));
  if(result.data.id !== thread || result.data.accountId !== account.accountId)
    throw new MetaApiError("Conversa de outra conta.",{status:403});
  const own = account.name.replace(/^@/, "").toLowerCase();
  const items: ZernioMessage[] = result.data.messages.filter(m => m.accountId===account.accountId && m.threadId===thread && Date.parse(m.date) >= account.connectedAt.getTime() &&
    ![...m.labels,...m.folders].some(f=>/^(drafts?|rascunhos|spam|junk|trash|lixeira)$/i.test(f))).map(m=>{
      const outgoing = m.from?.email.toLowerCase() === own || [...m.folders,...m.labels].some(f=>/(?:^|[./\\ ])(?:sent(?: items| mail| messages)?|enviad[oa]s)$/i.test(f));
      const recipients = (m.to ?? []).filter(a=>a.email.toLowerCase() !== own && a.email.toLowerCase() !== m.from?.email.toLowerCase());
      const replyAddress = outgoing ? (recipients.length===1 ? recipients[0]?.email : undefined) : (m.replyTo?.[0]?.email || m.from?.email);
      const content=m.clean?.text || m.text || m.snippet;
      return {id:m.id, text:[content,...m.attachments.map(a=>"Anexo: "+(a.filename || "arquivo"))].filter(Boolean).join("\n") || "(sem texto)",
        time:m.date,sender:m.from?.email,replyAddress, outgoing, canReply:Boolean(replyAddress)};
    }).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
  return {items: items.some(m => !m.outgoing) ? items : [], next:null};
}

export async function replyToEmail(account: ConnectedMailbox, thread:string, token:string, text:string, requestId:string, parentId:string) {
  // Resolve the parent within the signed thread again before using its provider ID.
  const history=await emailHistory(account,thread,token);
  const parent=history.items.find(m=>m.id===parentId && m.canReply);
  if(!parent) throw new MetaApiError("E-mail original indisponível.",{status:404});
  await zernioFetch("/email/messages/"+encodeURIComponent(parent.id)+"/reply",{token,method:"POST",timeoutMs:30000,
    headers:{"Idempotency-Key":requestId},body:{accountId:account.accountId,mode:"reply",text,...(parent.outgoing ? {to:[{email:parent.replyAddress}]} : {})}});
}

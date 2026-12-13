import { mentionIds } from "@/lib/mentions";
import { MentionError } from "@/server/mentions";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { composeMail } from "@/lib/mailbox";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { mailboxEnabled, mailboxScope, mailboxes } from "@/server/mailbox/access";
import { saveMessage } from "@/server/mailbox/delivery";
import { emptyTrash, folderCounts, createContactFromEmail, downloadAttachment, linkContact, markMessagesRead, moveToTrash, readMessageHtml, readThread, threadList, trashInboxThreads, updateThread } from "@/server/mailbox/threads";
import { mismoOrigen } from "@/server/oauth/puerta";
import { addInternalNote, meetingFromEmail } from "@/server/mailbox/meeting";
import { MailboxError } from "@/server/mailbox/transport";

export const GET = withAuth(async (session,request:Request) => {
  if (!canUseModule(session,"mailbox") || !await mailboxEnabled(session.organizationId)) return apiError(404,"mailbox","Caixa indisponível.");
  const params = new URL(request.url).searchParams;
  const thread = params.get("thread"), attachment = params.get("file");
  try {
    if (params.has("html")) {
      const id = z.uuid().safeParse(params.get("html"));
      if (!id.success) return apiError(422,"mailbox","Mensagem inválida.");
      return Response.json(await readMessageHtml(session,id.data,params.get("images") === "1"),
        {headers:{"Cache-Control":"private, no-store"}});
    }
    if (attachment) {
      const index = z.coerce.number().int().min(0).max(9).safeParse(params.get("index"));
      if (!index.success) return apiError(422,"mailbox","Anexo inválido.");
      return downloadAttachment(session,attachment,index.data).catch(error => {
        if (error instanceof MailboxError) return apiError(error.status,"mailbox",error.message);
        throw error;
      });
    }
    const view = params.get("view") ?? "inbox";
    const page = Math.min(10000,Math.max(1, Number.parseInt(params.get("page") ?? "",10) || 1));
    const box = params.get("box") ?? "";
    const prospect = canUseModule(session,"prospecting") ? (z.uuid().safeParse(params.get("prospect")).data ?? "") : "";
    const data = thread ? await readThread(session,thread,view === "trash",params.get("nota") ?? "") : {
      boxes: await mailboxes(session),
      counts: await folderCounts(session,box,prospect),
      threads: await threadList(session,{box,q:(params.get("q") ?? "").slice(0,160),view,page,prospect}),
    };
    return Response.json(data,{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    if (error instanceof MailboxError) return apiError(error.status,"mailbox",error.message);
    throw error;
  }
});

const intent = z.discriminatedUnion("action",[
  z.object({ action:z.literal("compose"),message:composeMail }),
  z.object({ action:z.literal("thread"),thread:z.uuid(),archived:z.boolean().optional(),unread:z.boolean().optional(),assignee:z.string().max(100).nullable().optional() }),
  z.object({ action:z.literal("read_messages"), thread:z.uuid(), ids:z.array(z.uuid()).min(1).max(100) }),
  z.object({ action:z.literal("new_contact"), thread:z.uuid(), name:z.string().trim().min(1).max(120) }),
  z.object({ action:z.literal("contact"),thread:z.uuid(),contact:z.string().min(1).max(100),stage:z.string().min(1).max(100).optional() }),
  z.object({ action:z.literal("trash_inbox"), box:z.uuid().or(z.literal("")), q:z.string().max(160),
    prospect:z.uuid().optional(), selection:z.union([z.literal("all"), z.array(z.uuid()).min(1).max(30)]) }),
  z.object({ action:z.literal("empty_trash"), box:z.uuid().or(z.literal("")), version:z.string().regex(/^\d{1,18}$/), expected:z.number().int().positive() }),
  z.object({ action:z.literal("trash"), id:z.uuid(), trash:z.boolean() }),
  z.object({ action:z.literal("cancel"), id:z.uuid() }),
  z.object({ action:z.literal("sync") }),
  z.object({ action:z.literal("note"), thread:z.uuid(), body:z.string().trim().min(1).max(10000), mentions:mentionIds }),
  z.object({ action:z.literal("meeting"), id:z.uuid(), message:z.uuid(), title:z.string().trim().min(1).max(150),
    day:z.iso.date(), time:z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/) }),
]);

export const POST = withAuth(async (session,request:Request) => {
  if (!mismoOrigen(request)) return apiError(403,"origin","Origem não autorizada.");
  if (!canUseModule(session,"mailbox",true) || !await mailboxEnabled(session.organizationId)) return apiError(404,"mailbox","Caixa indisponível.");
  if (Number(request.headers.get("content-length") || "0") > 5800000) return apiError(413,"mailbox","Os anexos somados podem ter até 4 MB.");
  const form = await parseBody(request,intent);
  if (!form.ok) return form.response;
  const input = form.data;
  const pg = getSql();
  try {
    switch (input.action) {
      case "compose": return Response.json(await saveMessage(session,input.message));
      case "meeting": return Response.json(await meetingFromEmail(session,input));
      case "note": await addInternalNote(session,input.thread,input.body,input.mentions); break;
      case "read_messages": await markMessagesRead(session,input.thread,input.ids); break;
      case "thread": await updateThread(session,input.thread,input); break;
      case "new_contact": return Response.json(await createContactFromEmail(session,input.thread,input.name));
      case "contact": return Response.json(await linkContact(session,input.thread,input.contact,input.stage));
      case "trash_inbox": {
        if (input.prospect && !canUseModule(session,"prospecting")) return apiError(403,"mailbox","Filtro indisponível.");
        return Response.json(await trashInboxThreads(session,{...input,prospect:input.prospect ?? ""},
          input.selection === "all" ? undefined : input.selection));
      }
      case "empty_trash": await emptyTrash(session,input.box,input.version,input.expected); break;
      case "trash": await moveToTrash(session,input.id,input.trash); break;
      case "cancel": {
        const [cancelled] = await pg`update crm_mail_message m set state='cancelled' from crm_mailbox b
          where b.id=m.mailbox_id and b.active and b.organization_id=${session.organizationId}
            and m.id=${input.id} and m.creator_id=${session.userId} and m.state in ('draft','queued') ${mailboxScope(session)}
          returning m.id`;
        if (!cancelled) return apiError(409,"mailbox","Esta mensagem já saiu da fila.");
        break;
      }
      case "sync": {
        await pg`update crm_mailbox b set next_sync=now() where b.organization_id=${session.organizationId} and b.active
          and b.sync_lease is null and (b.synced_at is null or b.synced_at<now()-interval '30 seconds') ${mailboxScope(session)}`;
        break;
      }
    }
    return Response.json({ok:true});
  } catch (error) {
    if (error instanceof MailboxError || error instanceof MentionError) return apiError(error.status,"mailbox",error.message);
    throw error;
  }
});
